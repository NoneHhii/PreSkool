import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Award,
  FileCheck2,
  FolderTree,
  CreditCard,
  ClipboardCheck,
  FileText,
  User,
  Bell,
  Clock,
  BookOpen,
  ChevronRight,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import Avatar from '../../../components/ui/Avatar';
import {
  academicService,
  type Schedule,
  type Curriculum,
  type MyCurriculumResponse,
} from '../../../services/academic.service';
import { examinationService } from '../../../services/examination.service';
import { affairsService } from '../../../services/affairs.service';

interface StudentOverviewProps {
  onNavigateTab: (tabId: string) => void;
  user: any;
}

export const StudentOverview: React.FC<StudentOverviewProps> = ({ onNavigateTab, user }) => {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [gradesData, setGradesData] = useState<{
    cumulativeCredits: number;
    grades: any[];
  }>({ cumulativeCredits: 0, grades: [] });
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null);
  const [myEarnedCredits, setMyEarnedCredits] = useState<number | null>(null);
  const [passedCourseIds, setPassedCourseIds] = useState<string[]>([]);
  const [apiStudent, setApiStudent] = useState<MyCurriculumResponse['student']>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number>(0);
  const [academicStandings, setAcademicStandings] = useState<any[]>([]);
  const [selectedSemesterKey, setSelectedSemesterKey] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  const student = apiStudent || user?.student;
  const studentName = user?.profile?.fullName || user?.username || 'Sinh viên';
  const studentCode = student?.studentCode || user?.username || '—';
  const genderLabel =
    user?.profile?.gender === 'MALE'
      ? 'Nam'
      : user?.profile?.gender === 'FEMALE'
      ? 'Nữ'
      : user?.profile?.gender || '—';
  const dobLabel = user?.profile?.dateOfBirth
    ? new Date(user.profile.dateOfBirth).toLocaleDateString('vi-VN')
    : '—';
  const majorName = student?.major?.name || 'Chưa cập nhật ngành';
  const homeroomName = student?.homeroomClass?.name || student?.homeroomClass?.code || 'Chưa xếp lớp';
  const cohortLabel = student?.cohort || '—';
  const studentStatusLabel =
    student?.status === 'ACTIVE'
      ? 'Đang học'
      : student?.status === 'SUSPENDED'
      ? 'Bảo lưu'
      : student?.status === 'GRADUATED'
      ? 'Đã tốt nghiệp'
      : student?.status === 'DROPPED'
      ? 'Thôi học'
      : student?.status || 'Đang học';

  useEffect(() => {
    let active = true;
    const loadOverview = async () => {
      setLoading(true);
      const [schedRes, examsRes, gradesRes, curRes, reqRes, standingRes] = await Promise.allSettled([
        academicService.getStudentMySchedule(),
        examinationService.getMyExams(),
        examinationService.getMyGrades(),
        academicService.getMyCurriculum(),
        affairsService.getRequests(),
        academicService.getAcademicStanding().catch(() => ({ data: [] })),
      ]);

      if (!active) return;

      if (schedRes.status === 'fulfilled') {
        const list = schedRes.value?.data;
        setSchedules(Array.isArray(list) ? list : []);
      }
      if (examsRes.status === 'fulfilled') {
        const raw = examsRes.value?.data?.data ?? examsRes.value?.data;
        setExams(Array.isArray(raw) ? raw : []);
      }
      if (gradesRes.status === 'fulfilled') {
        const raw = gradesRes.value?.data?.data ?? gradesRes.value?.data;
        if (Array.isArray(raw)) {
          const passedCredits = raw.reduce(
            (sum, g) => sum + (g.isPassed ? Number(g.credits ?? g.class?.course?.credits ?? 0) : 0),
            0
          );
          setGradesData({ cumulativeCredits: passedCredits, grades: raw });
        } else {
          const list = Array.isArray(raw?.grades)
            ? raw.grades
            : Array.isArray(raw?.items)
            ? raw.items
            : Array.isArray(raw?.classes)
            ? raw.classes
            : [];
          setGradesData({
            cumulativeCredits: Number(raw?.totalAccumulatedCredits ?? 0),
            grades: list,
          });
        }
      }
      if (curRes.status === 'fulfilled') {
        const payload = ((curRes.value as any)?.data ?? curRes.value) as Partial<MyCurriculumResponse>;
        setCurriculum(payload?.curriculum ?? null);
        if (payload?.earnedCredits !== undefined && payload?.earnedCredits !== null) {
          setMyEarnedCredits(Number(payload.earnedCredits));
        }
        setPassedCourseIds(Array.isArray(payload?.passedCourseIds) ? payload.passedCourseIds : []);
        if (payload?.student) {
          // Curriculum payload không có status; giữ status từ user.student đăng nhập.
          setApiStudent({ ...(user?.student || {}), ...payload.student });
        }
      }
      if (reqRes.status === 'fulfilled') {
        const raw = reqRes.value?.data?.data ?? reqRes.value?.data;
        const list = Array.isArray(raw) ? raw : [];
        setPendingRequestsCount(list.filter((r: any) => r.status === 'PENDING').length);
      }
      if (standingRes.status === 'fulfilled') {
        const raw = (standingRes.value as any)?.data?.data ?? (standingRes.value as any)?.data;
        const myStudentId = String(user?.student?.id || '');
        const list = Array.isArray(raw) ? raw : [];
        // Chỉ giữ kết quả học vụ của chính sinh viên đang đăng nhập.
        setAcademicStandings(
          myStudentId
            ? list.filter((rec: any) => String(rec.studentId || rec.student?.id || '') === myStudentId)
            : []
        );
      }

      setLoading(false);
    };

    loadOverview();
    return () => {
      active = false;
    };
  }, [user?.student?.id, user?.student?.majorId, user?.student?.major?.id]);

  // Weekly schedules & upcoming exams count
  const { weekSchedulesCount, weekExamsCount } = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff);
    startOfWeek.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    const wSched = schedules.filter((s) => {
      if (s.status === 'SUSPENDED') return false;
      const d = new Date(s.date);
      return d >= startOfWeek && d <= endOfWeek;
    }).length;

    const wExams = exams.filter((ex) => {
      const d = new Date(ex.examDate);
      return d >= startOfWeek && d <= endOfWeek;
    }).length;

    return { weekSchedulesCount: wSched, weekExamsCount: wExams };
  }, [schedules, exams]);

  // Unique enrolled classes derived from real schedules & grades
  const enrolledClasses = useMemo(() => {
    const map = new Map<
      string,
      { id: string; code: string; courseName: string; credits: number; semesterKey: string; semesterLabel: string }
    >();

    schedules.forEach((s) => {
      const cls = s.classInfo || s.class;
      const id = s.classId || cls?.id;
      if (!id || map.has(id)) return;
      const sem = cls?.semester ?? 1;
      const year = cls?.academicYear || '';
      const key = `${sem}-${year}`;
      map.set(id, {
        id,
        code: cls?.code || id,
        courseName: cls?.course?.name || 'Học phần',
        credits: Number(cls?.course?.credits ?? 0),
        semesterKey: key,
        semesterLabel: year ? `HK${sem} (${year})` : `HK${sem}`,
      });
    });

    gradesData.grades.forEach((g: any) => {
      const id = g.classId || g.class?.id || g.classCode;
      if (!id || map.has(id)) return;
      const sem = g.semester ?? g.class?.semester ?? 1;
      const year = g.academicYear ?? g.class?.academicYear ?? '';
      const key = `${sem}-${year}`;
      map.set(id, {
        id,
        code: g.classCode || g.class?.code || id,
        courseName: g.courseName || g.class?.course?.name || 'Học phần',
        credits: Number(g.credits ?? g.class?.course?.credits ?? 0),
        semesterKey: key,
        semesterLabel: year ? `HK${sem} (${year})` : `HK${sem}`,
      });
    });

    return Array.from(map.values());
  }, [schedules, gradesData.grades]);

  const semesterOptions = useMemo(() => {
    const set = new Map<string, string>();
    enrolledClasses.forEach((c) => set.set(c.semesterKey, c.semesterLabel));
    return Array.from(set.entries()).map(([value, label]) => ({ value, label }));
  }, [enrolledClasses]);

  const filteredClasses = useMemo(() => {
    if (selectedSemesterKey === 'ALL') return enrolledClasses;
    return enrolledClasses.filter((c) => c.semesterKey === selectedSemesterKey);
  }, [enrolledClasses, selectedSemesterKey]);

  const filteredGrades = useMemo(() => {
    if (selectedSemesterKey === 'ALL') return gradesData.grades;
    return gradesData.grades.filter((g: any) => {
      const sem = g.semester ?? g.class?.semester ?? 1;
      const year = g.academicYear ?? g.class?.academicYear ?? '';
      return `${sem}-${year}` === selectedSemesterKey;
    });
  }, [gradesData.grades, selectedSemesterKey]);

  // Learning progress ring
  const targetCredits =
    curriculum?.totalCredits ??
    curriculum?.courses?.reduce((sum, item) => sum + Number(item.course?.credits ?? 0), 0) ??
    0;
  const completedCredits = myEarnedCredits !== null ? myEarnedCredits : gradesData.cumulativeCredits;
  const progressPct =
    targetCredits > 0 ? Math.min(100, Math.round((completedCredits / targetCredits) * 100)) : 0;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;

  const quickShortcuts = [
    { id: 'schedule', label: 'Lịch theo tuần', icon: Calendar, color: 'text-blue-600 bg-blue-50' },
    { id: 'examination', label: 'Kết quả học tập', icon: Award, color: 'text-emerald-600 bg-emerald-50' },
    { id: 'registration', label: 'Đăng ký học phần', icon: FileCheck2, color: 'text-cyan-600 bg-cyan-50' },
    { id: 'curriculums', label: 'Chương trình khung', icon: FolderTree, color: 'text-purple-600 bg-purple-50' },
    { id: 'finance', label: 'Tra cứu công nợ', icon: CreditCard, color: 'text-amber-600 bg-amber-50' },
    { id: 'attendance', label: 'Chuyên cần & Cấm thi', icon: ClipboardCheck, color: 'text-teal-600 bg-teal-50' },
    { id: 'lms', label: 'Học trực tuyến LMS', icon: BookOpen, color: 'text-indigo-600 bg-indigo-50' },
    { id: 'teams', label: 'MS Teams & Nhóm lớp', icon: MessageSquare, color: 'text-sky-600 bg-sky-50' },
    { id: 'affairs', label: 'Dịch vụ Một Cửa', icon: FileText, color: 'text-pink-600 bg-pink-50' },
    { id: 'profile-route', label: 'Hồ sơ cá nhân', icon: User, color: 'text-slate-600 bg-slate-100' },
  ];

  const advisorInfo = (user?.student?.homeroomClass as any)?.advisor || (student as any)?.homeroomClass?.advisor;
  const latestStanding = academicStandings[0] || null;
  const isStandingWarning =
    latestStanding && ['WARNING_1', 'WARNING_2', 'EXPELLED'].includes(latestStanding.standing);

  return (
    <div className="space-y-6">
      {isStandingWarning && (
        <div
          onClick={() => onNavigateTab('affairs')}
          className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-rose-100/70 transition"
        >
          <div className="flex items-center gap-3 text-xs text-rose-900">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <div>
              <strong className="font-bold">
                Cảnh Báo Học Vụ ({latestStanding.standing} — HK{latestStanding.semester} {latestStanding.academicYear}):
              </strong>{' '}
              <span>
                {latestStanding.reason || `GPA học kỳ: ${latestStanding.semesterGpa ?? '—'}`}
              </span>
            </div>
          </div>
          <span className="text-xs font-bold text-rose-700 shrink-0">Xem chi tiết &rarr;</span>
        </div>
      )}
      {/* Row 1: Student Info Card (8 cols) + 3 KPI Tiles (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
            <h2 className="text-base font-bold text-gray-900">Thông tin sinh viên</h2>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Xem chi tiết &rarr;
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <div className="flex flex-col items-center gap-2 shrink-0 self-center sm:self-start">
              <Avatar src={user?.profile?.avatarUrl} name={studentName} size="xl" status="online" />
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                {studentStatusLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-xs flex-1 w-full">
              <div>
                <span className="text-gray-400">MSSV: </span>
                <strong className="font-mono text-gray-900">{studentCode}</strong>
              </div>
              <div>
                <span className="text-gray-400">Lớp học: </span>
                <strong className="text-gray-900">{homeroomName}</strong>
              </div>
              <div>
                <span className="text-gray-400">Họ tên: </span>
                <strong className="text-gray-900">{studentName}</strong>
              </div>
              <div>
                <span className="text-gray-400">Khóa học: </span>
                <strong className="text-gray-900">{cohortLabel}</strong>
              </div>
              <div>
                <span className="text-gray-400">Giới tính: </span>
                <strong className="text-gray-900">{genderLabel}</strong>
              </div>
              <div>
                <span className="text-gray-400">Ngành / Chuyên ngành: </span>
                <strong className="text-blue-700">{majorName}</strong>
              </div>
              <div>
                <span className="text-gray-400">Ngày sinh: </span>
                <strong className="text-gray-900">{dobLabel}</strong>
              </div>
              <div>
                <span className="text-gray-400">Email: </span>
                <strong className="text-gray-800">{user?.email || '—'}</strong>
              </div>
              {advisorInfo && (
                <div className="sm:col-span-2 pt-2 border-t border-gray-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="text-gray-400">Cố vấn học tập:</span>
                  <strong className="text-indigo-700">
                    {advisorInfo.profile?.fullName || advisorInfo.fullName || advisorInfo.username || 'CVHT'}
                  </strong>
                  {advisorInfo.email && <span className="text-gray-500">({advisorInfo.email})</span>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3 KPI Tiles */}
        <div className="lg:col-span-4 flex flex-col gap-3.5">
          <div
            onClick={() => onNavigateTab('affairs')}
            className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs flex items-center justify-between hover:border-blue-200 transition cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-gray-500">Đơn Một Cửa đang xử lý</p>
              <div className="text-2xl font-extrabold text-gray-900 mt-1">
                {loading ? '...' : pendingRequestsCount}
              </div>
              <span className="text-[11px] font-semibold text-blue-600">Xem chi tiết</span>
            </div>
            <div className="h-11 w-11 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center">
              <Bell className="h-5 w-5" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 flex-1">
            <div
              onClick={() => onNavigateTab('schedule')}
              className="rounded-2xl border border-cyan-100 bg-cyan-50/70 p-4 flex flex-col justify-between hover:border-cyan-300 transition cursor-pointer"
            >
              <p className="text-xs font-semibold text-cyan-900">Lịch học trong tuần</p>
              <div className="flex items-end justify-between mt-2">
                <span className="text-2xl font-extrabold text-cyan-700">
                  {loading ? '...' : weekSchedulesCount}
                </span>
                <Calendar className="h-5 w-5 text-cyan-600" />
              </div>
              <span className="text-[11px] font-semibold text-cyan-700 mt-1">Xem chi tiết</span>
            </div>

            <div
              onClick={() => onNavigateTab('examination')}
              className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 flex flex-col justify-between hover:border-amber-300 transition cursor-pointer"
            >
              <p className="text-xs font-semibold text-amber-900">Lịch thi trong tuần</p>
              <div className="flex items-end justify-between mt-2">
                <span className="text-2xl font-extrabold text-amber-700">
                  {loading ? '...' : weekExamsCount}
                </span>
                <Clock className="h-5 w-5 text-amber-600" />
              </div>
              <span className="text-[11px] font-semibold text-amber-700 mt-1">Xem chi tiết</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Quick Shortcuts Bar (10 items) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-3">
        {quickShortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                item.id === 'profile-route' ? navigate('/profile') : onNavigateTab(item.id)
              }
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white p-3.5 shadow-xs hover:border-blue-200 hover:shadow-sm transition cursor-pointer group"
            >
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center ${item.color} group-hover:scale-105 transition`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-semibold text-gray-700 text-center leading-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 3: Academic Results + Study Progress + Enrolled Classes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Grade Chart (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3 mb-4">
            <h3 className="text-sm font-bold text-gray-900">Kết quả học tập</h3>
            <select
              value={selectedSemesterKey}
              onChange={(e) => setSelectedSemesterKey(e.target.value)}
              className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700"
            >
              <option value="ALL">Tất cả học kỳ</option>
              {semesterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {filteredGrades.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-12 text-xs text-gray-400">
              Chưa có dữ liệu hiển thị
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {filteredGrades.slice(0, 6).map((g: any, idx: number) => {
                const score = Number(g.totalScore ?? 0);
                const widthPct = Math.min(100, Math.max(0, (score / 10) * 100));
                return (
                  <div key={g.classId || idx} className="space-y-1 text-xs">
                    <div className="flex justify-between font-medium">
                      <span className="truncate max-w-[210px] text-gray-700">
                        {g.courseName || g.classCode}
                      </span>
                      <span className="font-bold text-blue-700">
                        {g.totalScore ?? '—'} ({g.letterGrade || '—'})
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          score >= 8 ? 'bg-emerald-500' : score >= 5 ? 'bg-blue-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Center: Credit Progress Ring (3 cols) */}
        <div className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col items-center justify-between">
          <div className="w-full flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="text-sm font-bold text-gray-900">Tiến độ học tập</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('curriculums')}
              className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Khung CTĐT
            </button>
          </div>

          <div className="relative flex items-center justify-center my-4">
            <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128">
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#e5e7eb"
                strokeWidth="12"
              />
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#10b981"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-extrabold text-gray-900">{progressPct}%</span>
              <span className="text-[11px] text-gray-500">Hoàn thành</span>
            </div>
          </div>

          <div className="text-center">
            <div className="text-base font-extrabold text-gray-900">
              {completedCredits} / {targetCredits > 0 ? targetCredits : '—'}
            </div>
            <p className="text-[11px] text-gray-500">Tín chỉ tích lũy / Chương trình khung</p>
            {curriculum && (
              <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
                {passedCourseIds.length}/{curriculum.totalCourses ?? curriculum.courses?.length ?? 0} học phần
              </p>
            )}
          </div>
        </div>

        {/* Right: Enrolled Course Classes (4 cols) */}
        <div className="lg:col-span-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3 mb-3">
            <h3 className="text-sm font-bold text-gray-900">Lớp học phần</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('registration')}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              <span>Đăng ký</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {filteredClasses.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-gray-400">
              <BookOpen className="h-7 w-7 text-gray-300 mb-2" />
              <span>Chưa có lớp học phần nào được ghi nhận</span>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 text-xs max-h-64 overflow-y-auto">
              <div className="flex justify-between py-2 text-[11px] font-semibold text-gray-400">
                <span>Môn học / Học phần</span>
                <span>Số tín chỉ</span>
              </div>
              {filteredClasses.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between py-2.5 gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-blue-600">{cls.code}</div>
                    <div className="text-gray-700 font-medium truncate">{cls.courseName}</div>
                  </div>
                  <span className="font-bold text-gray-900 shrink-0">{cls.credits}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StudentOverview;
