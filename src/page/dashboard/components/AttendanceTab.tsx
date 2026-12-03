import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  academicService,
  type AttendanceSession,
  type ScheduleAttendanceStudent,
  type StudentAttendanceStatsResponse,
} from '../../../services/academic.service';
import { studentService } from '../../../services/student.service';
import { teacherService, type TeachingLogData } from '../../../services/teacher.service';
import { examinationService } from '../../../services/examination.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { toLocalDateInputValue } from '../../../utils/date';
import {
  CheckCircle,
  AlertCircle,
  Search,
  X,
  NotebookPen,
  Users,
  Calendar,
  Save,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';

interface AttendanceTabProps {
  user?: any;
  onNavigateTab?: (tabId: string) => void;
}

interface StudentAttendanceRow {
  studentId: string;
  studentCode: string;
  fullName: string;
  email: string;
  homeroom: string;
  status: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE' | null;
  notes: string;
  totalAbsencesInClass?: number;
  absenceRate?: number;
  isExamBanned?: boolean;
}

export default function AttendanceTab({ user: propUser }: AttendanceTabProps = {}) {
  const user =
    propUser ||
    (() => {
      try {
        const u = localStorage.getItem('user');
        return u ? JSON.parse(u) : null;
      } catch {
        return null;
      }
    })();

  const [searchParams] = useSearchParams();
  const urlScheduleId = searchParams.get('scheduleId') || '';

  const isAdmin = user?.role === 'ADMIN';
  const isStudent = user?.role === 'STUDENT';

  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [rosterLoading, setRosterLoading] = useState(false);

  // Active sub-tab for Teacher/Admin
  const [activeMode, setActiveMode] = useState<'attendance' | 'teaching_log' | 'student_lookup'>(
    'attendance'
  );

  // Selected schedule session
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>('');
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(false);

  // Class student checklist
  const [studentList, setStudentList] = useState<StudentAttendanceRow[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Teaching Log states
  const [teachingLog, setTeachingLog] = useState<TeachingLogData>({
    classId: '',
    date: toLocalDateInputValue(),
    lessonContent: '',
    studentAttendanceCount: 0,
    note: '',
  });
  const [logLoading, setLogLoading] = useState(false);

  // Lookup & Student self-stats
  const [allStudentsLookup, setAllStudentsLookup] = useState<any[]>([]);
  const [searchStudentId, setSearchStudentId] = useState('');
  const [stats, setStats] = useState<StudentAttendanceStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [completedClassIds, setCompletedClassIds] = useState<Set<string>>(new Set());
  const [classTermMap, setClassTermMap] = useState<
    Record<string, { academicYear: string; semester: number; label: string }>
  >({});
  const [onlyActiveClasses, setOnlyActiveClasses] = useState<boolean>(true);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('ALL');

  const loadRosterForSession = useCallback(async (scheduleId: string) => {
    if (!scheduleId) {
      setStudentList([]);
      setIsSessionLocked(false);
      return;
    }
    setRosterLoading(true);
    try {
      const res = await academicService.getScheduleAttendance(scheduleId);
      const data = res?.data;
      setIsSessionLocked(Boolean(data?.isLocked));
      const rows: StudentAttendanceRow[] = (data?.students || []).map(
        (st: ScheduleAttendanceStudent) => ({
          studentId: st.studentId,
          studentCode: st.studentCode || '—',
          fullName: st.fullName || 'Sinh viên',
          email: st.email || '',
          homeroom: st.homeroomCode || 'Chưa xếp lớp',
          status: st.status ?? null,
          notes: st.notes || '',
          totalAbsencesInClass: st.totalAbsencesInClass,
          absenceRate: st.absenceRate,
          isExamBanned: st.isExamBanned,
        })
      );
      setStudentList(rows);
      setTeachingLog((prev) => ({
        ...prev,
        studentAttendanceCount: rows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length,
      }));
    } catch (err: any) {
      setStudentList([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách sinh viên của buổi học.'),
      });
    } finally {
      setRosterLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setMessage(null);

    if (isStudent) {
      try {
        const [attRes, gradesRes, schedRes] = await Promise.all([
          academicService.getMyAttendanceStats(),
          examinationService.getMyGrades().catch(() => null),
          academicService.getStudentMySchedule().catch(() => null),
        ]);
        setStats(attRes?.data || null);

        const doneIds = new Set<string>();
        const termLookup: Record<string, { academicYear: string; semester: number; label: string }> = {};

        const gradesRaw = gradesRes?.data?.data ?? gradesRes?.data;
        const gradeItems: any[] = Array.isArray(gradesRaw)
          ? gradesRaw
          : Array.isArray(gradesRaw?.grades)
          ? gradesRaw.grades
          : Array.isArray(gradesRaw?.items)
          ? gradesRaw.items
          : Array.isArray(gradesRaw?.classes)
          ? gradesRaw.classes
          : [];

        gradeItems.forEach((g: any) => {
          const cid = g.classId || g.class?.id;
          if (!cid) return;
          const hasFinal =
            g.totalScore !== undefined && g.totalScore !== null ||
            Boolean(g.letterGrade) ||
            g.isPassed !== undefined;
          if (hasFinal) doneIds.add(String(cid));
          const yr = String(g.academicYear || g.class?.academicYear || '');
          const sem = Number(g.semester || g.class?.semester || 0);
          if (yr && sem) {
            termLookup[String(cid)] = {
              academicYear: yr,
              semester: sem,
              label: `HK${sem} (${yr})`,
            };
          }
        });

        const schedList = Array.isArray(schedRes?.data) ? schedRes.data : [];
        schedList.forEach((s: any) => {
          const cid = s.classId || s.classInfo?.id || s.class?.id;
          const yr = String(s.classInfo?.academicYear || s.class?.academicYear || '');
          const sem = Number(s.classInfo?.semester || s.class?.semester || 0);
          if (cid && yr && sem && !termLookup[String(cid)]) {
            termLookup[String(cid)] = {
              academicYear: yr,
              semester: sem,
              label: `HK${sem} (${yr})`,
            };
          }
        });

        setCompletedClassIds(doneIds);
        setClassTermMap(termLookup);
      } catch (err: any) {
        setStats(null);
        setMessage({
          type: 'error',
          text: getApiErrorMessage(err, 'Không thể tải thống kê chuyên cần cá nhân.'),
        });
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const [sessionsRes, studentsRes] = await Promise.all([
        academicService.getAttendanceSessions(),
        studentService.getStudents({ limit: 500 }).catch(() => null),
      ]);

      const sessionsList = Array.isArray(sessionsRes?.data) ? sessionsRes.data : [];
      setSessions(sessionsList);

      const stPayload =
        studentsRes?.data?.data?.students ??
        studentsRes?.data?.students ??
        studentsRes?.data?.data ??
        studentsRes?.data;
      setAllStudentsLookup(Array.isArray(stPayload) ? stPayload : []);

      if (sessionsList.length > 0) {
        const nextId =
          urlScheduleId && sessionsList.some((s) => s.id === urlScheduleId)
            ? urlScheduleId
            : selectedScheduleId && sessionsList.some((s) => s.id === selectedScheduleId)
            ? selectedScheduleId
            : sessionsList[0].id;
        setSelectedScheduleId(nextId);
        await loadRosterForSession(nextId);
      } else {
        setSelectedScheduleId('');
        setStudentList([]);
      }
    } catch (err: any) {
      setSessions([]);
      setStudentList([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách buổi học điểm danh.'),
      });
    } finally {
      setLoading(false);
    }
  }, [isStudent, selectedScheduleId, urlScheduleId, loadRosterForSession]);

  useEffect(() => {
    if (urlScheduleId && sessions.some((s) => s.id === urlScheduleId) && selectedScheduleId !== urlScheduleId) {
      setSelectedScheduleId(urlScheduleId);
      void loadRosterForSession(urlScheduleId);
    }
  }, [urlScheduleId, sessions, selectedScheduleId, loadRosterForSession]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent]);

  const selectedSchedule = useMemo(() => {
    return sessions.find((s) => s.id === selectedScheduleId) || null;
  }, [sessions, selectedScheduleId]);

  const handleScheduleChange = (scheduleId: string) => {
    setSelectedScheduleId(scheduleId);
    setMessage(null);
    const session = sessions.find((s) => s.id === scheduleId);
    if (session) {
      const sessionDate = session.date ? new Date(session.date) : null;
      setTeachingLog((prev) => ({
        ...prev,
        classId: session.classId || prev.classId,
        date:
          sessionDate && !Number.isNaN(sessionDate.getTime())
            ? toLocalDateInputValue(sessionDate)
            : prev.date,
      }));
    }
    loadRosterForSession(scheduleId);
  };

  const setStudentStatus = (index: number, status: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE') => {
    if (isSessionLocked && !isAdmin) return;
    setStudentList((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], status };
      return copy;
    });
  };

  const setStudentNote = (index: number, note: string) => {
    if (isSessionLocked && !isAdmin) return;
    setStudentList((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], notes: note };
      return copy;
    });
  };

  const markAllPresent = () => {
    if (isSessionLocked && !isAdmin) return;
    setStudentList((prev) =>
      prev.map((s) => ({
        ...s,
        status: 'PRESENT',
      }))
    );
    setMessage({ type: 'success', text: 'Đã chọn Có mặt cho toàn bộ danh sách. Hãy bấm Lưu để đồng bộ lên máy chủ.' });
  };

  const handleSaveAllAttendance = async () => {
    if (!selectedSchedule) return;
    if (studentList.length === 0) {
      setMessage({ type: 'error', text: 'Lớp học chưa có sinh viên để điểm danh.' });
      return;
    }

    const unmarkedCount = studentList.filter((s) => !s.status).length;
    if (unmarkedCount > 0) {
      setMessage({
        type: 'error',
        text: `Còn ${unmarkedCount} sinh viên chưa chọn trạng thái điểm danh. Vui lòng chọn đầy đủ hoặc bấm "Tất Cả Có Mặt" trước khi lưu.`,
      });
      return;
    }

    setSubmitLoading(true);
    setMessage(null);

    try {
      const res = await academicService.saveBatchAttendance({
        scheduleId: selectedSchedule.id,
        records: studentList.map((st) => ({
          studentId: st.studentId,
          status: st.status as 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE',
          notes: st.notes.trim() || undefined,
        })),
      });

      const savedCount = res?.data?.savedCount ?? studentList.length;
      setMessage({
        type: 'success',
        text:
          res?.message ||
          `Đã lưu thành công kết quả điểm danh cho ${savedCount} sinh viên lớp ${selectedSchedule.classInfo?.code || ''}!`,
      });
      setSessions((prev) =>
        prev.map((s) => (s.id === selectedSchedule.id ? { ...s, attendanceMarked: true } : s))
      );
      await loadRosterForSession(selectedSchedule.id);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu kết quả điểm danh lên máy chủ.'),
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleToggleLockSession = async () => {
    if (!selectedSchedule) return;
    setMessage(null);
    try {
      if (isSessionLocked) {
        await academicService.unlockScheduleAttendance(selectedSchedule.id);
        setMessage({ type: 'success', text: 'Đã mở khóa buổi điểm danh.' });
      } else {
        await academicService.lockScheduleAttendance(selectedSchedule.id);
        setMessage({ type: 'success', text: 'Đã khóa buổi điểm danh.' });
      }
      await loadRosterForSession(selectedSchedule.id);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể thay đổi trạng thái khóa buổi điểm danh.'),
      });
    }
  };

  const handleSaveTeachingLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchedule) {
      setMessage({ type: 'error', text: 'Vui lòng chọn ca học trước khi ghi sổ đầu bài!' });
      return;
    }
    setLogLoading(true);
    setMessage(null);
    try {
      await teacherService.saveTeachingLog({
        ...teachingLog,
        classId: selectedSchedule.classId,
      });
      setMessage({ type: 'success', text: 'Đã lưu sổ đầu bài giảng dạy thành công!' });
      setTeachingLog((prev) => ({ ...prev, lessonContent: '', note: '' }));
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu sổ đầu bài giảng dạy.'),
      });
    } finally {
      setLogLoading(false);
    }
  };

  const handleSearchStats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchStudentId.trim()) return;

    setStatsLoading(true);
    setStats(null);
    setMessage(null);
    try {
      const res = await academicService.getStudentAttendanceStats(searchStudentId.trim());
      setStats(res.data || null);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không tìm thấy dữ liệu chuyên cần cho sinh viên này.'),
      });
    } finally {
      setStatsLoading(false);
    }
  };

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleDateString('vi-VN', {
      weekday: 'short',
      month: 'numeric',
      day: 'numeric',
    });
  };

  const presentCount = studentList.filter((s) => s.status === 'PRESENT').length;
  const absentCount = studentList.filter((s) => s.status === 'ABSENT').length;
  const lateCount = studentList.filter((s) => s.status === 'LATE').length;
  const excusedCount = studentList.filter((s) => s.status === 'EXCUSED').length;
  // Tỷ lệ chuyên cần tính cả sinh viên đi muộn (present + late), khớp công thức BE.
  const attendancePercentage =
    studentList.length > 0
      ? Math.round(((presentCount + lateCount) / studentList.length) * 100)
      : 0;

  const filteredStudents = studentList.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.homeroom.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const studentTermOptions = useMemo(() => {
    const map = new Map<string, string>();
    Object.values(classTermMap).forEach((t) => {
      map.set(`${t.academicYear}__${t.semester}`, t.label);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, label]) => ({ value, label }));
  }, [classTermMap]);

  const studentFilteredClasses = useMemo(() => {
    const all = stats?.byClass || [];
    return all.filter((cls) => {
      if (onlyActiveClasses && completedClassIds.has(cls.classId)) return false;
      if (selectedTermKey !== 'ALL') {
        const term = classTermMap[cls.classId];
        if (!term || `${term.academicYear}__${term.semester}` !== selectedTermKey) return false;
      }
      return true;
    });
  }, [stats?.byClass, onlyActiveClasses, completedClassIds, selectedTermKey, classTermMap]);

  const studentHiddenCompletedCount = useMemo(() => {
    const all = stats?.byClass || [];
    return all.filter((cls) => completedClassIds.has(cls.classId)).length;
  }, [stats?.byClass, completedClassIds]);

  // =========================================================================
  // STUDENT VIEW: Chuyên cần & cảnh báo cấm thi cá nhân
  // =========================================================================
  if (isStudent) {
    const overall = stats?.overall;
    const allByClass = stats?.byClass || [];
    const byClass = studentFilteredClasses;

    const useFilteredKpi =
      (onlyActiveClasses && studentHiddenCompletedCount > 0) || selectedTermKey !== 'ALL';
    const visibleSessions = useFilteredKpi
      ? byClass.reduce((sum, c) => sum + Number(c.totalSessions || 0), 0)
      : overall?.totalSessions ?? 0;
    const visibleAbsent = useFilteredKpi
      ? byClass.reduce((sum, c) => sum + Number((c as any).unexcusedAbsentCount ?? c.absentCount ?? 0), 0)
      : overall?.absent ?? 0;
    const visiblePresent = useFilteredKpi
      ? byClass.reduce((sum, c) => {
          const p = (c as any).presentCount;
          return p !== undefined ? sum + Number(p) : sum + Math.max(0, Number(c.totalSessions || 0) - Number(c.absentCount || 0));
        }, 0)
      : overall?.present ?? 0;
    const visibleLate = useFilteredKpi
      ? byClass.reduce((sum, c) => sum + Number((c as any).lateCount || 0), 0)
      : overall?.late ?? 0;
    const visibleAttendanceRate = useFilteredKpi
      ? visibleSessions > 0
        ? Math.max(0, Math.round(((visibleSessions - visibleAbsent) / visibleSessions) * 100))
        : 100
      : overall?.attendanceRate ?? 0;
    const visibleBannedCount = byClass.filter((c) => c.isExamBanned).length;

    return (
      <div className="space-y-6">
        <PageHeader
          title="Chuyên Cần & Điều Kiện Dự Thi"
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Academic' },
            { label: 'Attendance' },
          ]}
          onRefresh={fetchData}
        />

        {message && (
          <div className="p-4 rounded-xl flex items-center gap-3 border bg-rose-50 border-rose-200 text-rose-800">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p className="text-xs font-medium">{message.text}</p>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-sm text-gray-500">
            Đang tải dữ liệu chuyên cần của bạn...
          </div>
        ) : !stats ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center text-sm text-gray-400">
            Chưa có dữ liệu điểm danh nào được ghi nhận.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs text-center">
                <span className="text-xs text-gray-500 font-medium">Tổng số buổi</span>
                <div className="text-2xl font-bold text-gray-900 mt-1">{visibleSessions}</div>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-center">
                <span className="text-xs text-emerald-700 font-semibold">Có mặt</span>
                <div className="text-2xl font-bold text-emerald-800 mt-1">{visiblePresent}</div>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4 text-center">
                <span className="text-xs text-amber-700 font-semibold">Đi muộn</span>
                <div className="text-2xl font-bold text-amber-800 mt-1">{visibleLate}</div>
              </div>
              <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-4 text-center">
                <span className="text-xs text-rose-700 font-semibold">Vắng không phép</span>
                <div className="text-2xl font-bold text-rose-800 mt-1">{visibleAbsent}</div>
              </div>
              <div className="rounded-xl border border-purple-100 bg-purple-50/70 p-4 text-center">
                <span className="text-xs text-purple-700 font-semibold">Tỷ lệ chuyên cần</span>
                <div className="text-2xl font-bold text-purple-800 mt-1">{visibleAttendanceRate}%</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
                <span className="text-xs text-slate-700 font-semibold">Môn cảnh báo cấm thi</span>
                <div
                  className={`text-2xl font-bold mt-1 ${
                    visibleBannedCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {visibleBannedCount}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-gray-900">
                    Chi Tiết Chuyên Cần Theo Lớp Học Phần
                  </div>
                  {studentHiddenCompletedCount > 0 && onlyActiveClasses && (
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Đang ẩn {studentHiddenCompletedCount} lớp đã hoàn thành (đã công bố điểm tổng kết).
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {studentTermOptions.length > 0 && (
                    <select
                      value={selectedTermKey}
                      onChange={(e) => setSelectedTermKey(e.target.value)}
                      className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-800"
                    >
                      <option value="ALL">Tất cả học kỳ</option>
                      {studentTermOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onlyActiveClasses}
                      onChange={(e) => setOnlyActiveClasses(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    Chỉ hiện môn đang học (chưa kết thúc)
                  </label>
                </div>
              </div>
              {byClass.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-400">
                  {allByClass.length > 0 && onlyActiveClasses
                    ? 'Tất cả các môn đã ghi nhận điểm danh đều đã hoàn thành. Bỏ tích "Chỉ hiện môn đang học" để xem lại lịch sử.'
                    : 'Chưa có buổi điểm danh nào theo từng lớp.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-gray-50 text-gray-600 uppercase text-[10px] tracking-wider border-b border-gray-200">
                      <tr>
                        <th className="py-3 px-4">Mã Lớp HP</th>
                        <th className="py-3 px-4">Môn Học</th>
                        <th className="py-3 px-4 text-center">Số Buổi Đã Học</th>
                        <th className="py-3 px-4 text-center">Có Mặt / Muộn</th>
                        <th className="py-3 px-4 text-center">Vắng Có Phép / KP</th>
                        <th className="py-3 px-4 text-center">Tỷ Lệ Vắng</th>
                        <th className="py-3 px-4 text-right">Điều Kiện Dự Thi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {byClass.map((cls) => {
                        const isFinished = completedClassIds.has(cls.classId);
                        const term = classTermMap[cls.classId];
                        const pCnt = (cls as any).presentCount ?? Math.max(0, Number(cls.totalSessions || 0) - Number(cls.absentCount || 0));
                        const lCnt = (cls as any).lateCount ?? 0;
                        const eCnt = (cls as any).excusedCount ?? 0;
                        const uCnt = (cls as any).unexcusedAbsentCount ?? cls.absentCount;
                        return (
                          <tr key={cls.classId} className="hover:bg-gray-50/60">
                            <td className="py-3 px-4 font-mono font-bold text-blue-600">{cls.classCode}</td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-gray-900">{cls.courseName}</span>
                                {isFinished && (
                                  <span className="text-[11px] font-medium text-gray-500">(Đã kết thúc)</span>
                                )}
                                {term && (
                                  <span className="text-[11px] text-gray-400">{term.label}</span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center font-medium">{cls.totalSessions}</td>
                            <td className="py-3 px-4 text-center text-emerald-700 font-semibold">
                              {pCnt} / <span className="text-amber-600">{lCnt}</span>
                            </td>
                            <td className="py-3 px-4 text-center font-bold">
                              <span className="text-blue-600">{eCnt}</span> /{' '}
                              <span className="text-rose-600">{uCnt}</span>
                            </td>
                            <td className="py-3 px-4 text-center font-semibold">
                              {cls.absenceRate}%
                              {cls.maxAllowedAbsenceRate !== undefined && (
                                <span className="text-gray-400 font-normal"> / tối đa {cls.maxAllowedAbsenceRate}%</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {cls.isExamBanned ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 border border-rose-200">
                                  <AlertTriangle className="w-3 h-3" /> Cấm thi
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                  Đủ điều kiện
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // =========================================================================
  // TEACHER / ADMIN VIEW
  // =========================================================================
  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Điểm Danh & Sổ Đầu Bài Giảng Dạy"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Attendance' },
        ]}
        onRefresh={fetchData}
        extraActions={
          <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white p-1 shadow-xs">
            <button
              onClick={() => setActiveMode('attendance')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeMode === 'attendance'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Điểm Danh Theo Lớp</span>
            </button>
            <button
              onClick={() => setActiveMode('teaching_log')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeMode === 'teaching_log'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <NotebookPen className="h-4 w-4" />
              <span>Sổ Đầu Bài</span>
            </button>
            <button
              onClick={() => setActiveMode('student_lookup')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                activeMode === 'student_lookup'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Search className="h-4 w-4" />
              <span>Tra Cứu Chuyên Cần SV</span>
            </button>
          </div>
        }
      />

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 border shadow-xs animate-in fade-in ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? <CheckCircle className="h-5 w-5 shrink-0" /> : <AlertCircle className="h-5 w-5 shrink-0" />}
          <p className="text-xs font-medium">{message.text}</p>
          <button onClick={() => setMessage(null)} className="ml-auto text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* MODE 1: Điểm danh theo danh sách lớp */}
      {activeMode === 'attendance' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 w-full lg:w-md">
              <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-blue-600" />
                <span>Chọn Ca Học Chính Thức Cần Điểm Danh *</span>
              </label>
              {loading ? (
                <div className="h-10 w-full animate-pulse rounded-lg bg-gray-100" />
              ) : (
                <SearchableSelect
                  options={sessions.map((s) => ({
                    value: s.id,
                    label: `${s.classInfo?.code || 'Lớp HP'} - ${s.classInfo?.course?.name || 'Môn học'}`,
                    subLabel: `${formatDate(s.date)} (${s.shift}) - Phòng ${s.room}`,
                    badge: s.attendanceMarked ? 'Đã điểm danh' : 'Chưa điểm danh',
                  }))}
                  value={selectedScheduleId}
                  onChange={handleScheduleChange}
                  placeholder="-- Chọn Ca Học Cần Điểm Danh --"
                  searchPlaceholder="Gõ mã lớp, tên môn học hoặc phòng..."
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 rounded-xl border border-gray-100 bg-gray-50 px-3 py-1.5 text-xs">
                <span className="text-gray-500">Sĩ số:</span>
                <strong className="text-gray-900 font-bold">{studentList.length} SV</strong>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                <span className="font-semibold">Có mặt:</span>
                <strong className="font-bold">{presentCount}</strong>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
                <span className="font-semibold">Vắng:</span>
                <strong className="font-bold">{absentCount}</strong>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                <span className="font-semibold">Muộn:</span>
                <strong className="font-bold">{lateCount}</strong>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
                <span className="font-semibold">Có phép:</span>
                <strong className="font-bold">{excusedCount}</strong>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs text-purple-800 font-bold">
                <span>Tỷ lệ: {attendancePercentage}%</span>
              </div>
            </div>
          </div>

          {!loading && sessions.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white p-12 text-center space-y-2">
              <Calendar className="h-10 w-10 text-gray-300 mx-auto" />
              <h4 className="text-sm font-bold text-gray-700">Chưa có buổi học chính thức nào để điểm danh</h4>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                Chỉ những buổi học đang hoạt động thuộc lớp học phần đã được Khoa duyệt và xếp lịch chính thức mới hiển thị tại đây.
              </p>
            </div>
          ) : (
            <>
              {isSessionLocked && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
                  <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    Buổi học này đã hết hạn chỉnh sửa điểm danh
                    {isAdmin ? ' (Bạn đang dùng quyền Quản trị viên vẫn có thể cập nhật).' : '.'}
                  </span>
                </div>
              )}

              <div className="rounded-xl border border-gray-100 bg-white p-3.5 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Tìm sinh viên trong danh sách..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-gray-50/60 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
                  {selectedSchedule && (!isSessionLocked || isAdmin) && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Lock className="h-3.5 w-3.5 text-amber-600" />}
                      onClick={handleToggleLockSession}
                    >
                      {isSessionLocked ? 'Mở Khóa Buổi' : 'Khóa Buổi'}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(isSessionLocked && !isAdmin) || studentList.length === 0}
                    leftIcon={<CheckCircle className="h-4 w-4 text-emerald-600" />}
                    onClick={markAllPresent}
                  >
                    Tất Cả Có Mặt
                  </Button>
                  <Button
                    size="sm"
                    disabled={(isSessionLocked && !isAdmin) || studentList.length === 0}
                    leftIcon={<Save className="h-4 w-4" />}
                    onClick={handleSaveAllAttendance}
                    isLoading={submitLoading}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    Lưu Kết Quả Điểm Danh
                  </Button>
                </div>
              </div>

              <div className="rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
                {rosterLoading ? (
                  <div className="p-10 text-center text-xs text-gray-500">Đang tải danh sách sinh viên của buổi học...</div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-10 text-center text-xs text-gray-400">
                    {studentList.length === 0
                      ? 'Lớp học phần này chưa có sinh viên ghi danh.'
                      : 'Không tìm thấy sinh viên khớp từ khóa.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-gray-50 text-gray-600 uppercase text-[10px] tracking-wider font-semibold border-b border-gray-200">
                        <tr>
                          <th className="py-3 px-3 w-12 text-center">STT</th>
                          <th className="py-3 px-3">Mã SV (MSSV)</th>
                          <th className="py-3 px-3">Họ và Tên</th>
                          <th className="py-3 px-3">Lớp Hành Chính</th>
                          <th className="py-3 px-3 text-center">Chuyên Cần Lớp</th>
                          <th className="py-3 px-3 text-center">Trạng Thái Điểm Danh</th>
                          <th className="py-3 px-3">Ghi Chú</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredStudents.map((st, idx) => {
                          const realIndex = studentList.findIndex((s) => s.studentId === st.studentId);
                          const rowLocked = isSessionLocked && !isAdmin;
                          return (
                            <tr key={st.studentId || idx} className="hover:bg-gray-50/60 transition">
                              <td className="py-3 px-3 text-center text-gray-400 font-medium">{idx + 1}</td>
                              <td className="py-3 px-3 font-mono font-bold text-blue-600">{st.studentCode}</td>
                              <td className="py-3 px-3">
                                <div className="font-semibold text-gray-900">{st.fullName}</div>
                                <div className="text-[11px] text-gray-400 font-mono">{st.email}</div>
                              </td>
                              <td className="py-3 px-3">
                                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                  {st.homeroom}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-center">
                                {st.isExamBanned ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
                                    <AlertTriangle className="h-3 w-3" /> Cấm thi ({st.absenceRate ?? 0}%)
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-gray-500">
                                    Vắng {st.totalAbsencesInClass ?? 0} buổi ({st.absenceRate ?? 0}%)
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={rowLocked}
                                    onClick={() => setStudentStatus(realIndex, 'PRESENT')}
                                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer border disabled:opacity-50 ${
                                      st.status === 'PRESENT'
                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-emerald-50 hover:text-emerald-700'
                                    }`}
                                  >
                                    Có Mặt
                                  </button>
                                  <button
                                    type="button"
                                    disabled={rowLocked}
                                    onClick={() => setStudentStatus(realIndex, 'ABSENT')}
                                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer border disabled:opacity-50 ${
                                      st.status === 'ABSENT'
                                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-rose-50 hover:text-rose-700'
                                    }`}
                                  >
                                    Vắng
                                  </button>
                                  <button
                                    type="button"
                                    disabled={rowLocked}
                                    onClick={() => setStudentStatus(realIndex, 'LATE')}
                                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer border disabled:opacity-50 ${
                                      st.status === 'LATE'
                                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-amber-50 hover:text-amber-700'
                                    }`}
                                  >
                                    Muộn
                                  </button>
                                  <button
                                    type="button"
                                    disabled={rowLocked}
                                    onClick={() => setStudentStatus(realIndex, 'EXCUSED')}
                                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer border disabled:opacity-50 ${
                                      st.status === 'EXCUSED'
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-blue-50 hover:text-blue-700'
                                    }`}
                                  >
                                    Phép
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <input
                                  type="text"
                                  disabled={rowLocked}
                                  placeholder="Nhập ghi chú..."
                                  value={st.notes}
                                  onChange={(e) => setStudentNote(realIndex, e.target.value)}
                                  className="w-full rounded border border-gray-200 bg-gray-50/50 px-2.5 py-1 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                  <span className="text-xs text-gray-500">
                    Lưu điểm danh sẽ đồng bộ trực tiếp vào cơ sở dữ liệu chuyên cần và xét điều kiện dự thi.
                  </span>
                  <Button
                    disabled={(isSessionLocked && !isAdmin) || studentList.length === 0}
                    leftIcon={<Save className="h-4 w-4" />}
                    onClick={handleSaveAllAttendance}
                    isLoading={submitLoading}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    Lưu Kết Quả Điểm Danh ({presentCount}/{studentList.length} có mặt)
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 2: Sổ đầu bài giảng dạy (Teaching Log) */}
      {activeMode === 'teaching_log' && (
        <div className="max-w-3xl rounded-2xl border border-gray-100 bg-white p-6 shadow-xs animate-in fade-in">
          <div className="border-b border-gray-100 pb-4 mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <NotebookPen className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">Sổ Đầu Bài Giảng Dạy</h3>
              <p className="text-xs text-gray-500">Ghi nhận tiến độ chương trình, nội dung giảng dạy và nhận xét tiết học</p>
            </div>
          </div>

          <form onSubmit={handleSaveTeachingLog} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Lớp Học Phần</label>
                <input
                  disabled
                  value={
                    selectedSchedule?.classInfo?.code
                      ? `${selectedSchedule.classInfo.code} - ${selectedSchedule.classInfo.course?.name || ''}`
                      : 'Chưa chọn lớp'
                  }
                  className="w-full rounded-lg border border-gray-200 bg-gray-100 px-3.5 py-2 text-xs font-semibold text-gray-700"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Ngày Giảng Dạy *</label>
                <input
                  type="date"
                  required
                  value={teachingLog.date}
                  onChange={(e) => setTeachingLog({ ...teachingLog, date: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-700">Nội Dung Bài Học / Tiến Độ Đào Tạo *</label>
              <textarea
                required
                rows={3}
                placeholder="Ví dụ: Chương 3: Thiết kế cơ sở dữ liệu quan hệ, chuẩn hóa 1NF, 2NF, 3NF..."
                value={teachingLog.lessonContent}
                onChange={(e) => setTeachingLog({ ...teachingLog, lessonContent: e.target.value })}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Số Lượng Sinh Viên Có Mặt *</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={teachingLog.studentAttendanceCount}
                  onChange={(e) =>
                    setTeachingLog({ ...teachingLog, studentAttendanceCount: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Đánh Giá & Nhận Xét Lớp Học</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Lớp học sôi nổi, chuẩn bị bài tốt..."
                  value={teachingLog.note}
                  onChange={(e) => setTeachingLog({ ...teachingLog, note: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-gray-100">
              <Button type="submit" isLoading={logLoading} className="bg-indigo-600 hover:bg-indigo-700">
                Lưu Sổ Đầu Bài
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* MODE 3: Tra cứu chuyên cần cá nhân sinh viên */}
      {activeMode === 'student_lookup' && (
        <div className="space-y-4">
          <div className="max-w-2xl rounded-2xl border border-gray-100 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-gray-900">Tra Cứu Lịch Sử Chuyên Cần Sinh Viên</h3>
            <form onSubmit={handleSearchStats} className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                {allStudentsLookup.length > 0 ? (
                  <SearchableSelect
                    options={allStudentsLookup.map((st) => ({
                      value: st.id,
                      label: `${st.studentCode || st.code || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                      subLabel: st.homeroomClass?.name || st.user?.email || '',
                    }))}
                    value={searchStudentId}
                    onChange={setSearchStudentId}
                    placeholder="-- Chọn Sinh Viên Cần Tra Cứu --"
                    searchPlaceholder="Gõ MSSV hoặc họ tên..."
                  />
                ) : (
                  <input
                    type="text"
                    placeholder="Nhập ID sinh viên..."
                    value={searchStudentId}
                    onChange={(e) => setSearchStudentId(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white font-mono"
                  />
                )}
              </div>
              <Button type="submit" isLoading={statsLoading} leftIcon={<Search className="h-4 w-4" />}>
                Tra Cứu
              </Button>
            </form>
          </div>

          {stats && (
            <div className="max-w-3xl rounded-2xl border border-gray-100 bg-white p-5 shadow-xs space-y-4 animate-in fade-in">
              {stats.student && (
                <div className="text-xs font-semibold text-gray-700">
                  Sinh viên: <span className="text-blue-700 font-bold">{stats.student.fullName}</span> (
                  {stats.student.studentCode})
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3 text-center">
                  <span className="text-[11px] font-semibold text-emerald-700">Có Mặt</span>
                  <div className="text-xl font-bold text-emerald-800 mt-1">
                    {stats.overall?.present ?? stats.stats?.PRESENT ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-3 text-center">
                  <span className="text-[11px] font-semibold text-rose-700">Vắng</span>
                  <div className="text-xl font-bold text-rose-800 mt-1">
                    {stats.overall?.absent ?? stats.stats?.ABSENT ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-center">
                  <span className="text-[11px] font-semibold text-amber-700">Đi Muộn</span>
                  <div className="text-xl font-bold text-amber-800 mt-1">
                    {stats.overall?.late ?? stats.stats?.LATE ?? 0}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-center">
                  <span className="text-[11px] font-semibold text-blue-700">Có Phép</span>
                  <div className="text-xl font-bold text-blue-800 mt-1">
                    {stats.overall?.excused ?? stats.stats?.EXCUSED ?? 0}
                  </div>
                </div>
              </div>

              {Array.isArray(stats.byClass) && stats.byClass.length > 0 && (
                <div className="overflow-x-auto border border-gray-100 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-gray-50 text-gray-600 border-b border-gray-100">
                      <tr>
                        <th className="py-2.5 px-3">Lớp HP</th>
                        <th className="py-2.5 px-3">Môn Học</th>
                        <th className="py-2.5 px-3 text-center">Buổi Vắng / Tổng</th>
                        <th className="py-2.5 px-3 text-right">Trạng Thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {stats.byClass.map((c) => (
                        <tr key={c.classId}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-blue-600">{c.classCode}</td>
                          <td className="py-2.5 px-3">{c.courseName}</td>
                          <td className="py-2.5 px-3 text-center">
                            {c.absentCount} / {c.totalSessions} ({c.absenceRate}%)
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {c.isExamBanned ? (
                              <span className="text-rose-700 font-bold">Cấm thi</span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">Đủ ĐK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
