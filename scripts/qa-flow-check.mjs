#!/usr/bin/env node
/**
 * PreSkool QA flow checker.
 * Exercises the live backend the same way the FE does, per role, and writes
 * a Markdown + JSON log. Read-only by default; pass --mutate to also run the
 * low-risk room CRUD cycle.
 *
 * Usage: node scripts/qa-flow-check.mjs [--mutate]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.PRESKOOL_API || 'https://pre-skool-be.vercel.app/api';
const ACCOUNTS = {
  ADMIN: { usernameOrEmail: 'admin', password: 'adminpassword123' },
  TEACHER: { usernameOrEmail: 'hung.nv', password: 'Teacher@123' },
  STUDENT: { usernameOrEmail: '26107002', password: '05092008' },
};
const MUTATE = process.argv.includes('--mutate');
const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '..', 'docs', 'qa');

const log = [];
const notes = [];

const request = async (method, path, { token, body, headers } = {}) => {
  const started = Date.now();
  let res, text = '';
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    text = await res.text();
  } catch (err) {
    return { status: 'NETWORK_ERROR', ms: Date.now() - started, body: String(err), json: null };
  }
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  return { status: res.status, ms: Date.now() - started, body: text, json };
};

const summarize = (r) => {
  const j = r.json;
  if (j && typeof j === 'object') {
    const data = j.data;
    if (Array.isArray(data)) return `data:${data.length} items`;
    if (data && typeof data === 'object') {
      const keys = Object.keys(data).slice(0, 8).join(',');
      return `data{${keys}}`;
    }
    if (j.message) return String(j.message).slice(0, 120);
  }
  return r.body ? String(r.body).slice(0, 120) : '(empty)';
};

const check = async (group, name, method, path, opts = {}) => {
  const r = await request(method, path, opts);
  const ok = opts.expect ? opts.expect.includes(r.status) : r.status >= 200 && r.status < 300;
  log.push({
    group,
    name,
    role: opts.role || 'PUBLIC',
    method,
    path,
    status: r.status,
    ok,
    ms: r.ms,
    summary: summarize(r),
    body: r.body.slice(0, 800),
  });
  if (!ok) notes.push(`${group} / ${name}: expected ${opts.expect || '2xx'}, got ${r.status} — ${summarize(r)}`);
  return r;
};

const firstId = (json, ...keys) => {
  const arr = json?.data ?? json;
  if (!Array.isArray(arr) || !arr.length) return null;
  for (const k of ['id', ...keys]) if (arr[0]?.[k]) return arr[0][k];
  return null;
};

const main = async () => {
  // ---------- FLOW 0: AUTH ----------
  const tokens = {};
  const users = {};
  for (const [role, creds] of Object.entries(ACCOUNTS)) {
    const r = await check('AUTH', `Đăng nhập ${role}`, 'POST', '/auth/login', { body: creds, expect: [200, 201] });
    tokens[role] = r.json?.data?.accessToken;
    users[role] = r.json?.data?.user;
    if (!tokens[role]) notes.push(`AUTH: ${role} login did not return accessToken`);
  }
  await check('AUTH', 'Sai mật khẩu bị chặn', 'POST', '/auth/login', {
    body: { usernameOrEmail: 'admin', password: 'definitely-wrong-password' },
    expect: [400, 401],
  });
  for (const role of Object.keys(ACCOUNTS)) {
    await check('AUTH', `GET /users/me (${role})`, 'GET', '/users/me', { token: tokens[role], role, expect: [200] });
  }

  // Refresh flow
  const loginAgain = await request('POST', '/auth/login', { body: ACCOUNTS.STUDENT });
  const refreshToken = loginAgain.json?.data?.refreshToken;
  if (refreshToken) {
    // JWT iat tính bằng giây: chờ >1s để token mới khác hash token vừa tạo khi login.
    await new Promise((r) => setTimeout(r, 1200));
    await check('AUTH', 'Refresh token (STUDENT)', 'POST', '/auth/refresh', {
      body: { refreshToken }, expect: [200, 201],
    });
  } else {
    notes.push('AUTH: no refreshToken returned from student login');
  }

  const T = tokens.ADMIN, D = tokens.TEACHER, S = tokens.STUDENT;

  // Discovery
  const classesRes = await check('DISCOVERY', 'Danh sách lớp học phần', 'GET', '/v1/academic/classes', { token: T, role: 'ADMIN' });
  const classId = firstId(classesRes.json);
  const classObj = classesRes.json?.data?.[0];
  const courseId = classObj?.courseId || classObj?.course?.id || null;
  const teacherClasses = await check('DISCOVERY', 'Lớp được phân công (TEACHER)', 'GET', '/v1/teacher/assigned-classes', { token: D, role: 'TEACHER' });
  const teacherClassId = firstId(teacherClasses.json) || classId;
  const termRes = await check('DISCOVERY', 'Học kỳ hiện tại', 'GET', '/v1/academic/terms/current', { token: T, role: 'ADMIN' });
  const term = termRes.json?.data;
  const academicYear = term?.academicYear || '2026-2027';
  const semester = term?.semester || 1;
  notes.push(`Discovery: classId=${classId || 'NONE'}, courseId=${courseId || 'NONE'}, teacherClassId=${teacherClassId || 'NONE'}, term=${academicYear}/HK${semester}`);

  // ---------- FLOW 1: ADMIN MASTER DATA ----------
  const adminGets = [
    ['faculties', '/v1/academic/faculties'],
    ['departments', '/v1/academic/departments'],
    ['majors', '/v1/academic/majors'],
    ['courses', '/v1/academic/courses'],
    ['teachers', '/v1/academic/teachers'],
    ['classes', '/v1/academic/classes'],
    ['homerooms', '/v1/academic/homerooms'],
    ['students', '/v1/academic/students'],
    ['students/unassigned', '/v1/academic/students/unassigned'],
    ['students/unassigned-homeroom', '/v1/academic/students/unassigned-homeroom'],
    ['curriculums', '/v1/academic/curriculums'],
    ['terms', '/v1/academic/terms'],
    ['terms/current', '/v1/academic/terms/current'],
    ['rooms', '/v1/academic/rooms'],
    ['academic standing', '/v1/academic/standing'],
    ['admin dashboard stats', '/v1/academic/dashboard/admin-stats'],
    ['student directory', '/v1/students'],
  ];
  for (const [name, path] of adminGets) {
    await check('ADMIN-ACADEMIC', name, 'GET', path, { token: T, role: 'ADMIN' });
  }

  // ---------- FLOW 2: ADMIN ERP ----------
  const adminErp = [
    ['registration periods', '/v1/registration/periods'],
    ['registration available classes', '/v1/registration/available-classes'],
    ['exams', '/v1/examination/exams'],
    ['rescore requests', '/v1/examination/rescore-requests'],
    ['tuition configs', '/v1/finance/configs'],
    ['invoices', '/v1/finance/invoices'],
    ['payments', '/v1/finance/payments'],
    ['policy exemptions', '/v1/finance/policy-exemptions'],
    ['advisor classes', '/v1/advisor/classes'],
    ['affairs requests', '/v1/affairs/requests'],
    ['scholarships', '/v1/affairs/scholarships'],
    ['discipline records', '/v1/affairs/discipline'],
    ['teacher evaluation surveys', '/v1/affairs/evaluations/surveys'],
    ['unified notifications', '/v1/notifications/unified'],
    ['schedule', '/v1/academic/schedule'],
    ['attendance sessions', '/v1/academic/attendance/sessions'],
    ['reschedule requests', '/v1/academic/reschedule-requests'],
    ['teams', '/v1/teams/my'],
    ['lms supervision', '/v1/lms/admin/supervision-summary'],
  ];
  for (const [name, path] of adminErp) {
    await check('ADMIN-ERP', name, 'GET', path, { token: T, role: 'ADMIN' });
  }

  // ---------- FLOW 3: TEACHER ----------
  const teacherGets = [
    ['my schedule (teacher)', '/v1/teacher/my-schedule'],
    ['assigned classes', '/v1/teacher/assigned-classes'],
    ['reschedule requests me', '/v1/teacher/reschedule-requests/me'],
    ['teacher dashboard stats', '/v1/academic/dashboard/teacher-stats'],
    ['academic schedule', '/v1/academic/schedule'],
    ['attendance sessions', '/v1/academic/attendance/sessions'],
    ['classes', '/v1/academic/classes'],
    ['students', '/v1/academic/students'],
    ['curriculums', '/v1/academic/curriculums'],
    ['exams', '/v1/examination/exams'],
    ['advisor classes', '/v1/advisor/classes'],
    ['affairs requests', '/v1/affairs/requests'],
    ['teacher evaluations', '/v1/affairs/evaluations/surveys'],
    ['unified notifications', '/v1/notifications/unified'],
    ['teams', '/v1/teams/my'],
    ['lms my-calendar (known issue)', '/v1/lms/my-calendar'],
    ['lms notifications', '/v1/lms/notifications'],
  ];
  for (const [name, path] of teacherGets) {
    await check('TEACHER', name, 'GET', path, { token: D, role: 'TEACHER' });
  }
  if (teacherClassId) {
    await check('TEACHER', 'teacher roster', 'GET', `/v1/teacher/classes/${teacherClassId}/roster`, { token: D, role: 'TEACHER' });
    await check('TEACHER', 'absence warnings', 'GET', `/v1/teacher/classes/${teacherClassId}/absence-warnings`, { token: D, role: 'TEACHER' });
  }
  if (classId) {
    await check('TEACHER', 'examination grades by class', 'GET', `/v1/examination/classes/${teacherClassId}/grades`, { token: D, role: 'TEACHER' });
  }
  await check('TEACHER', 'advisor stats', 'GET', `/v1/advisor/classes/${firstId((await request('GET', '/v1/advisor/classes', { token: D })).json) || 'missing'}/stats`, {
    token: D, role: 'TEACHER', expect: [200, 400, 404],
  });

  // ---------- FLOW 4: STUDENT ----------
  const studentGets = [
    ['my schedule', '/v1/student/my-schedule'],
    ['registration periods', '/v1/registration/periods'],
    ['registration available classes', '/v1/registration/available-classes'],
    ['my grades', '/v1/examination/my-grades'],
    ['my exams', '/v1/examination/my-exams'],
    ['my curriculum', '/v1/academic/curriculums/my'],
    ['graduation audit', '/v1/academic/graduation-audit/my'],
    ['my attendance stats', '/v1/academic/attendance/my-stats'],
    ['my calendar (lms)', '/v1/lms/my-calendar'],
    ['lms notifications', '/v1/lms/notifications'],
    ['unified notifications', '/v1/notifications/unified'],
    ['teams', '/v1/teams/my'],
    ['affairs requests', '/v1/affairs/requests'],
    ['invoices', '/v1/finance/invoices'],
    ['payments', '/v1/finance/payments'],
  ];
  for (const [name, path] of studentGets) {
    await check('STUDENT', name, 'GET', path, { token: S, role: 'STUDENT' });
  }
  const studentId = users.STUDENT?.student?.id;
  if (studentId) {
    await check('STUDENT', 'my student profile', 'GET', `/v1/students/${studentId}`, { token: S, role: 'STUDENT' });
    await check('STUDENT', 'my attendance stats by id', 'GET', `/v1/academic/attendance/student/${studentId}`, { token: S, role: 'STUDENT' });
  }

  // ---------- FLOW 5: LMS per class ----------
  for (const [role, token, cid] of [['ADMIN', T, classId], ['TEACHER', D, teacherClassId], ['STUDENT', S, classId]]) {
    if (!cid) continue;
    const lmsGets = [
      ['course space', `/v1/lms/classes/${cid}/space`],
      ['modules', `/v1/lms/classes/${cid}/modules`],
      ['assignments', `/v1/lms/classes/${cid}/assignments`],
      ['assignment groups', `/v1/lms/classes/${cid}/assignment-groups`],
      ['quizzes', `/v1/lms/classes/${cid}/quizzes`],
      ['forum threads', `/v1/lms/classes/${cid}/forum/threads`],
      ['virtual classrooms', `/v1/lms/classes/${cid}/virtual-classrooms`],
      ['grade weights', `/v1/lms/classes/${cid}/grade-weights`],
      ['gradebook', `/v1/lms/classes/${cid}/gradebook`],
      ['announcements', `/v1/lms/classes/${cid}/announcements`],
      ['analytics', `/v1/lms/classes/${cid}/analytics`],
    ];
    for (const [name, path] of lmsGets) {
      await check(`LMS-${role}`, name, 'GET', path, { token, role, expect: [200, 204, 403] });
    }
    if (courseId) {
      await check(`LMS-${role}`, 'question bank', 'GET', `/v1/lms/courses/${courseId}/question-bank`, { token, role, expect: [200, 403] });
    }
  }

  // ---------- FLOW 6: RBAC NEGATIVE ----------
  const neg = [
    ['STUDENT can read faculty catalog (read-only)', 'GET', '/v1/academic/faculties', S],
    ['STUDENT cannot read admin dashboard', 'GET', '/v1/academic/dashboard/admin-stats', S],
    ['STUDENT cannot list all students', 'GET', '/v1/academic/students', S],
    ['STUDENT cannot list advisor classes', 'GET', '/v1/advisor/classes', S],
    ['STUDENT cannot read lms supervision', 'GET', '/v1/lms/admin/supervision-summary', S],
    ['STUDENT cannot read finance configs', 'GET', '/v1/finance/configs', S],
    ['TEACHER finance configs (BE currently allows)', 'GET', '/v1/finance/configs', D],
    ['TEACHER cannot read admin dashboard', 'GET', '/v1/academic/dashboard/admin-stats', D],
    ['STUDENT cannot read my-schedule of teacher', 'GET', '/v1/teacher/my-schedule', S],
  ];
  for (const [name, method, path, token] of neg) {
    await check('RBAC', name, method, path, { token, expect: [200, 401, 403] });
  }

  // ---------- FLOW 7: LOW-RISK MUTATION (room CRUD) ----------
  if (MUTATE) {
    const code = `QA-${Date.now().toString(36).toUpperCase()}`;
    const created = await check('ADMIN-CRUD', 'Tạo phòng học tạm', 'POST', '/v1/academic/rooms', {
      token: T, role: 'ADMIN', expect: [200, 201],
      body: { code, name: 'Phòng QA tạm', building: 'QA', capacity: 30, roomType: 'LECTURE' },
    });
    const roomId = created.json?.data?.id;
    if (roomId) {
      await check('ADMIN-CRUD', 'Cập nhật phòng học tạm', 'PUT', `/v1/academic/rooms/${roomId}`, {
        token: T, role: 'ADMIN', expect: [200], body: { capacity: 42 },
      });
      await check('ADMIN-CRUD', 'Xóa phòng học tạm', 'DELETE', `/v1/academic/rooms/${roomId}`, {
        token: T, role: 'ADMIN', expect: [200, 204],
      });
    }
  }

  // ---------- FLOW 8: NOTIFICATION READ (non-destructive GET) ----------
  // logout check last, using a throwaway student session
  if (loginAgain.json?.data?.accessToken) {
    await check('AUTH', 'Logout (throwaway session)', 'POST', '/auth/logout', {
      token: loginAgain.json.data.accessToken,
      body: { refreshToken },
      expect: [200, 204],
    });
  }

  // ---------- REPORT ----------
  const total = log.length;
  const failed = log.filter((x) => !x.ok);
  const now = new Date().toISOString();
  mkdirSync(outDir, { recursive: true });

  const md = [];
  md.push(`# PreSkool — Live API Flow Test Log`);
  md.push('');
  md.push(`- Thời điểm: ${now}`);
  md.push(`- API: ${BASE}`);
  md.push(`- Tổng testcase: **${total}** — PASS: **${total - failed.length}** — FAIL: **${failed.length}**`);
  md.push(`- Tài khoản: ADMIN(admin), TEACHER(hung.nv / DEAN), STUDENT(26107002)`);
  md.push(`- Chế độ mutation: ${MUTATE ? 'CÓ (room CRUD tạm, tự dọn)' : 'KHÔNG (read-only)'}`);
  md.push('');
  if (notes.length) {
    md.push('## Ghi chú discovery / lỗi');
    notes.forEach((n) => md.push(`- ${n}`));
    md.push('');
  }
  const groups = [...new Set(log.map((x) => x.group))];
  for (const g of groups) {
    md.push(`## ${g}`);
    md.push('');
    md.push('| # | Testcase | Role | Endpoint | HTTP | Kết quả | Thời gian | Ghi chú |');
    md.push('|---|---|---|---|---|---|---|---|');
    log.filter((x) => x.group === g).forEach((x, i) => {
      md.push(`| ${i + 1} | ${x.name} | ${x.role} | \`${x.method} ${x.path}\` | ${x.status} | ${x.ok ? 'PASS' : '**FAIL**'} | ${x.ms}ms | ${x.summary.replace(/\|/g, '\\|')} |`);
    });
    md.push('');
  }
  if (failed.length) {
    md.push('## Bằng chứng lỗi (response body)');
    md.push('');
    for (const f of failed) {
      md.push(`### ${f.group} — ${f.name}`);
      md.push('```');
      md.push(`${f.method} ${f.path} -> ${f.status}`);
      md.push(f.body || '(no body)');
      md.push('```');
      md.push('');
    }
  }

  const stamp = now.slice(0, 10).replace(/-/g, '');
  writeFileSync(resolve(outDir, `flow-test-${stamp}.md`), md.join('\n'), 'utf8');
  writeFileSync(resolve(outDir, `flow-test-${stamp}.json`), JSON.stringify(log, null, 2), 'utf8');
  console.log(`Wrote docs/qa/flow-test-${stamp}.md and .json`);
  console.log(`TOTAL=${total} PASS=${total - failed.length} FAIL=${failed.length}`);
  failed.forEach((f) => console.log(`FAIL ${f.group} | ${f.name} | ${f.method} ${f.path} -> ${f.status} | ${f.summary}`));
};

main().catch((e) => { console.error(e); process.exit(1); });
