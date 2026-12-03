import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { academicService, type Class } from '../../../services/academic.service';
import { teacherService } from '../../../services/teacher.service';
import {
  lmsService,
  type LmsModuleData,
  type AssignmentData,
  type SyllabusData,
} from '../../../services/lms.service';
import {
  BookOpen,
  FileText,
  Clock,
  MessageSquare,
  Award,
  Calendar,
  School,
  Shield,
  ShieldAlert,
  CheckCircle,
  Search,
  Layers,
  TrendingUp,
  BarChart2,
  ChevronRight,
  Bell,
  Check,
} from 'lucide-react';
import LmsCourseSpace from './lms/LmsCourseSpace';
import LmsAssignments from './lms/LmsAssignments';
import LmsQuizzes from './lms/LmsQuizzes';
import LmsDiscussions from './lms/LmsDiscussions';
import LmsGradebook from './lms/LmsGradebook';
import LmsCalendarAnnouncements from './lms/LmsCalendarAnnouncements';

export default function LmsTab({ user }: { user: any }) {
  const [searchParams] = useSearchParams();
  const queryClassId = searchParams.get('classId') || '';
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';

  // Admin View State: 'supervision' (Dashboard giám sát) or 'class_audit' (Thanh tra lớp chi tiết)
  const [adminViewMode, setAdminViewMode] = useState<'supervision' | 'class_audit'>(
    isAdmin && !queryClassId ? 'supervision' : 'class_audit'
  );
  const [supervisionSummary, setSupervisionSummary] = useState<any>(null);

  // Search state for Admin Supervision Matrix
  const [searchTerm, setSearchTerm] = useState('');

  // Course classes list
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState<string>('Lớp Học Phần');

  // Active Sub-tab in LMS Class view
  const [activeSubTab, setActiveSubTab] = useState<
    'space' | 'assignments' | 'quizzes' | 'discussions' | 'gradebook' | 'calendar'
  >('space');

  // Dynamic Class LMS Data
  const [modules, setModules] = useState<LmsModuleData[]>([]);
  const [assignments, setAssignments] = useState<AssignmentData[]>([]);
  const [syllabus, setSyllabus] = useState<SyllabusData | undefined>(undefined);
  const loadSeqRef = useRef(0);

  // LMS Notifications
  const [notifications, setNotifications] = useState<
    { id: string; title: string; message: string; createdAt?: string; isRead: boolean }[]
  >([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleMarkNotifRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await lmsService.markNotificationRead(id);
    } catch {
      // ignore fallback
    }
  };

  const handleMarkAllNotifsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await Promise.allSettled(unreadIds.map((id) => lmsService.markNotificationRead(id)));
  };

  const fetchClasses = async () => {
    try {
      // GV chỉ tải các lớp được phân công (tránh kéo toàn bộ 101 lớp + PII sinh viên).
      const res = isTeacher
        ? await teacherService.getAssignedClasses()
        : await academicService.getClasses();
      const rawList = isTeacher
        ? Array.isArray((res as any)?.data?.data)
          ? (res as any).data.data
          : Array.isArray((res as any)?.data)
          ? (res as any).data
          : []
        : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res)
        ? res
        : [];

      let roleFilteredList: Class[] = [];
      if (isAdmin) {
        roleFilteredList = rawList;
      } else if (isTeacher) {
        const myTeacherId = user?.teacher?.id;
        roleFilteredList = rawList.filter(
          (c: Class) =>
            c.teacher?.user?.id === user?.id ||
            (myTeacherId && (c.teacher?.id === myTeacherId || c.teacherId === myTeacherId)) ||
            c.teacherId === user?.id
        );
      } else if (isStudent) {
        const myStudentId = user?.student?.id;
        roleFilteredList = rawList.filter((c: Class) =>
          c.students?.some(
            (st: any) =>
              st.student?.user?.id === user?.id ||
              st.student?.userId === user?.id ||
              (myStudentId && (st.studentId === myStudentId || st.id === myStudentId))
          )
        );
      }

      setClasses(roleFilteredList);

      const defaultClass =
        (queryClassId && roleFilteredList.find((c) => c.id === queryClassId)) ||
        (selectedClassId && roleFilteredList.find((c) => c.id === selectedClassId)) ||
        roleFilteredList[0];
      if (defaultClass) {
        setSelectedClassId(defaultClass.id);
        setSelectedClassName(`${defaultClass.code} - ${defaultClass.course?.name || 'Lớp Học Phần'}`);
        loadDataForClass(defaultClass.id, defaultClass);
      } else {
        setSelectedClassId('');
        setSelectedClassName('Chưa có lớp học phần');
        setModules([]);
        setAssignments([]);
        setSyllabus(undefined);
      }
    } catch (err) {
      console.warn('Could not load classes list for LMS:', err);
    }
  };

  useEffect(() => {
    fetchClasses();
    if (isAdmin) {
      lmsService
        .getAdminSupervisionSummary()
        .then((res) => setSupervisionSummary(res?.data?.data ?? res?.data ?? null))
        .catch(() => setSupervisionSummary(null));
    }
    lmsService
      .getNotifications()
      .then((res) => {
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.data) ? res.data.data : [];
        if (list.length > 0) {
          setNotifications(
            list.map((n: any, idx: number) => ({
              id: n.id || `notif-${idx}`,
              title: n.title || 'Thông báo LMS',
              message: n.message || n.content || '',
              createdAt: n.createdAt,
              isRead: Boolean(n.isRead || n.readAt),
            }))
          );
        }
      })
      .catch(() => {
        // Backend notifications endpoint optional
      });
  }, []);

  // Load dynamic LMS data per classId directly from API
  const loadDataForClass = async (classId: string, clsObj?: Class) => {
    const targetClass = clsObj || classes.find((c) => c.id === classId);
    if (!targetClass) return;

    // Lớp GV được phân công không kèm danh sách SV; tải roster riêng khi cần.
    if (isTeacher && !(targetClass.students && targetClass.students.length > 0)) {
      try {
        const rosterRes = await teacherService.getClassRoster(classId);
        const roster =
          (rosterRes as any)?.data?.data ??
          (rosterRes as any)?.data ??
          [];
        if (Array.isArray(roster) && roster.length > 0) {
          setClasses((prev) =>
            prev.map((c) => (c.id === classId ? { ...c, students: roster as any } : c))
          );
        }
      } catch {
        // Không chặn load LMS nếu roster lỗi
      }
    }

    const seq = ++loadSeqRef.current;
    const cachePrefix = user?.id ? `${user.id}_` : '';

    try {
      const [assRes, spaceRes] = await Promise.all([
        lmsService.getAssignments(classId),
        lmsService.getCourseSpace(classId),
      ]);
      if (seq !== loadSeqRef.current) return;

      const spaceData = spaceRes?.data?.data || spaceRes?.data;
      const assData = assRes?.data?.data || assRes?.data;

      const apiModules: LmsModuleData[] = Array.isArray(spaceData?.modules) ? spaceData.modules : [];
      const apiAssignments: AssignmentData[] = Array.isArray(assData) ? assData : [];
      const apiSyllabus: SyllabusData | undefined = spaceData?.syllabus || undefined;

      setModules(apiModules);
      setAssignments(apiAssignments);
      setSyllabus(apiSyllabus);
    } catch {
      if (seq !== loadSeqRef.current) return;
      // Fallback only to user-scoped cache if offline/error; otherwise empty state
      try {
        const storedModules = localStorage.getItem(`lms_modules_${cachePrefix}${classId}`);
        const storedAssignments = localStorage.getItem(`lms_assignments_${cachePrefix}${classId}`);
        const storedSyllabus = localStorage.getItem(`lms_syllabus_${cachePrefix}${classId}`);
        setModules(storedModules ? JSON.parse(storedModules) : []);
        setAssignments(storedAssignments ? JSON.parse(storedAssignments) : []);
        setSyllabus(storedSyllabus ? JSON.parse(storedSyllabus) : undefined);
      } catch {
        setModules([]);
        setAssignments([]);
        setSyllabus(undefined);
      }
    }
  };

  const handleSelectClass = (cId: string) => {
    setSelectedClassId(cId);
    const found = classes.find((c) => c.id === cId);
    if (found) {
      setSelectedClassName(`${found.code} - ${found.course?.name || 'Lớp Học Phần'}`);
      loadDataForClass(cId, found);
    }
  };

  const handleEnterClassAudit = (cls: Class) => {
    setSelectedClassId(cls.id);
    setSelectedClassName(`${cls.code} - ${cls.course?.name || 'Lớp Học Phần'}`);
    loadDataForClass(cls.id, cls);
    setAdminViewMode('class_audit');
  };

  // State update handlers with user-scoped offline backup
  const handleUpdateModules = (updatedModules: LmsModuleData[]) => {
    setModules(updatedModules);
    if (selectedClassId) {
      const cachePrefix = user?.id ? `${user.id}_` : '';
      localStorage.setItem(`lms_modules_${cachePrefix}${selectedClassId}`, JSON.stringify(updatedModules));
    }
  };

  const handleUpdateSyllabus = (updatedSyllabus: SyllabusData) => {
    setSyllabus(updatedSyllabus);
    if (selectedClassId) {
      const cachePrefix = user?.id ? `${user.id}_` : '';
      localStorage.setItem(`lms_syllabus_${cachePrefix}${selectedClassId}`, JSON.stringify(updatedSyllabus));
    }
  };

  const handleUpdateAssignments = (updatedAssignments: AssignmentData[]) => {
    setAssignments(updatedAssignments);
    if (selectedClassId) {
      const cachePrefix = user?.id ? `${user.id}_` : '';
      localStorage.setItem(`lms_assignments_${cachePrefix}${selectedClassId}`, JSON.stringify(updatedAssignments));
    }
  };

  // Số liệu giám sát thật theo từng lớp (BE supervision-summary)
  const supervisionByClass = useMemo(() => {
    const map = new Map<string, any>();
    const list = Array.isArray(supervisionSummary?.classes) ? supervisionSummary.classes : [];
    list.forEach((item: any) => {
      if (item?.classId) map.set(String(item.classId), item);
    });
    return map;
  }, [supervisionSummary]);

  // Filtered classes for Admin Matrix
  const filteredClasses = useMemo(() => {
    return classes.filter((cls) => {
      const matchSearch =
        !searchTerm ||
        cls.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (cls.course?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (cls.teacher?.user?.profile?.fullName || '').toLowerCase().includes(searchTerm.toLowerCase());

      return matchSearch;
    });
  }, [classes, searchTerm]);

  useEffect(() => {
    if (!queryClassId || classes.length === 0) return;
    const found = classes.find((c) => c.id === queryClassId);
    if (found) {
      setSelectedClassId(found.id);
      setSelectedClassName(`${found.code} - ${found.course?.name || 'Lớp Học Phần'}`);
      loadDataForClass(found.id, found);
      if (isAdmin) setAdminViewMode('class_audit');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClassId, classes.length]);

  // Overall Statistics for Admin Dashboard (computed from server supervision summary + classes)
  const adminStats = useMemo(() => {
    const totalClasses = supervisionSummary?.totalClasses ?? classes.length;
    const withTeacher = classes.filter((c) => Boolean(c.teacher?.user?.id)).length;
    const teacherCoverageRate = totalClasses > 0 ? Math.round((withTeacher / totalClasses) * 100) : 0;
    const totalStudentsEnrolled =
      supervisionSummary?.totalEnrolledStudents ??
      classes.reduce((sum, c) => sum + (Array.isArray(c.students) ? c.students.length : 0), 0);
    const classesWithStudents = classes.filter(
      (c) => Array.isArray(c.students) && c.students.length > 0
    ).length;
    return {
      totalClasses,
      withTeacher,
      teacherCoverageRate,
      totalStudentsEnrolled,
      classesWithStudents,
      totalModules: supervisionSummary?.totalModules ?? null,
      totalAssignments: supervisionSummary?.totalAssignments ?? null,
      totalSubmissions: supervisionSummary?.totalSubmissions ?? null,
    };
  }, [classes, supervisionSummary]);

  // =========================================================================
  // VIEW 1: ADMIN SUPERVISION & QUALITY AUDIT DASHBOARD
  // =========================================================================
  if (isAdmin && adminViewMode === 'supervision') {
    return (
      <div className="space-y-6 animate-in fade-in">
        {/* 1. Header Banner */}
        <div className="rounded-3xl border border-gray-100 bg-linear-to-r from-blue-900 via-indigo-900 to-slate-900 p-6 text-white shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/20 px-3 py-0.5 text-xs font-bold text-blue-200 border border-blue-400/30">
                  <Shield className="h-3.5 w-3.5 text-blue-300" />
                  Cổng Quản Trị & Thanh Tra Đào Tạo (Academic Supervision)
                </span>
                <span className="text-xs text-blue-200/70">• Học Kỳ 1 • 2026-2027</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                Giám Sát Chất Lượng Học Tập & Học Liệu LMS
              </h1>
              <p className="text-xs text-blue-200/80 max-w-2xl leading-relaxed">
                Hệ thống giám sát việc tuân thủ đề cương chi tiết môn học, khối lượng học liệu phát hành của
                giảng viên, tỷ lệ nộp bài của sinh viên và kiểm định chất lượng đào tạo toàn trường.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-white/10 p-3.5 border border-white/10 backdrop-blur-md text-right">
                <p className="text-[10px] uppercase font-bold text-blue-200">Vai trò đăng nhập</p>
                <p className="text-sm font-extrabold text-emerald-400">ADMIN / THANH TRA ĐÀO TẠO</p>
                <p className="text-[10px] text-blue-200/70">Quyền hạn: Giám sát toàn hệ thống</p>
              </div>
            </div>
          </div>

          {/* 4 KPI Metrics */}
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3.5 pt-6 border-t border-white/10 text-xs">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <span className="text-[11px] text-blue-200 font-semibold flex items-center gap-1.5">
                <School className="h-4 w-4 text-blue-400" />
                Lớp Học Phần Đang Mở
              </span>
              <p className="text-2xl font-black text-white mt-1">{adminStats.totalClasses}</p>
              <p className="text-[10px] text-emerald-400 mt-0.5">100% Đã kích hoạt không gian LMS</p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <span className="text-[11px] text-blue-200 font-semibold flex items-center gap-1.5">
                <CheckCircle className="h-4 w-4 text-emerald-400" />
                Lớp Đã Phân Công GV
              </span>
              <p className="text-2xl font-black text-emerald-400 mt-1">
                {adminStats.withTeacher}/{adminStats.totalClasses}
              </p>
              <p className="text-[10px] text-blue-200/70 mt-0.5">
                Tỷ lệ phủ giảng viên: {adminStats.teacherCoverageRate}%
              </p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <span className="text-[11px] text-blue-200 font-semibold flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-amber-400" />
                Tổng Lượt Ghi Danh LMS
              </span>
              <p className="text-2xl font-black text-white mt-1">{adminStats.totalStudentsEnrolled}</p>
              <p className="text-[10px] text-amber-400 mt-0.5">Sinh viên đang theo học</p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <span className="text-[11px] text-blue-200 font-semibold flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-teal-400" />
                Lớp Đã Có Sinh Viên
              </span>
              <p className="text-2xl font-black text-teal-300 mt-1">{adminStats.classesWithStudents}</p>
              <p className="text-[10px] text-teal-400 mt-0.5">
                Trên tổng số {adminStats.totalClasses} lớp mở
              </p>
            </div>
          </div>
        </div>

        {/* 2. Compliance Matrix & Audit Table */}
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <BarChart2 className="h-4 w-4 text-blue-600" />
                Ma Trận Tuân Thủ & Học Liệu Lớp Học Phần ({filteredClasses.length} Lớp)
              </h3>
              <p className="text-xs text-gray-500">
                Bấm vào <strong>"Vào Giám Sát Lớp"</strong> để kiểm tra chi tiết học liệu và tiến độ theo chế độ
                Thanh tra Đào tạo (Auditor Mode).
              </p>
            </div>

            {/* Filter controls */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm mã lớp, tên môn, giảng viên..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="rounded-xl border border-gray-200 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-blue-500 w-64 bg-gray-50/50"
                />
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-50/80 text-[11px] uppercase font-bold text-gray-700 border-b border-gray-100">
                <tr>
                  <th className="py-3 px-4">Mã Lớp & Học Phần</th>
                  <th className="py-3 px-4">Giảng Viên Phụ Trách</th>
                  <th className="py-3 px-4 text-center">Đề Cương Chi Tiết</th>
                  <th className="py-3 px-4 text-center">Số Tuần Học Liệu</th>
                  <th className="py-3 px-4 text-center">Bài Tập / Đồ Án</th>
                  <th className="py-3 px-4 text-center">Sĩ Số</th>
                  <th className="py-3 px-4 text-center">Hành Động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-400 italic">
                      Không tìm thấy lớp học phần phù hợp với từ khóa tìm kiếm.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((cls) => {
                    const sup = supervisionByClass.get(String(cls.id));
                    const teacherName =
                      sup?.teacherName ||
                      cls.teacher?.user?.profile?.fullName ||
                      cls.teacher?.user?.username ||
                      cls.teacher?.teacherCode ||
                      'Chưa phân công';
                    const status = String(sup?.assignmentStatus || cls.assignmentStatus || 'UNASSIGNED');
                    const statusMeta =
                      status === 'APPROVED'
                        ? { label: 'Đã Thẩm Định', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                        : status === 'PENDING_DEAN'
                        ? { label: 'Chờ Trưởng Khoa Duyệt', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
                        : status === 'REJECTED'
                        ? { label: 'Bị Từ Chối', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                        : status === 'DRAFT'
                        ? { label: 'Bản Nháp', cls: 'bg-gray-50 text-gray-600 border-gray-200' }
                        : { label: 'Chưa Phân Công', cls: 'bg-gray-50 text-gray-600 border-gray-200' };
                    return (
                      <tr key={cls.id} className="hover:bg-blue-50/30 transition">
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-gray-900">{cls.code}</p>
                          <p className="text-[11px] text-gray-500 font-normal">
                            {cls.course?.name || 'Môn học đại cương'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 font-bold text-xs">
                              {teacherName.charAt(0)}
                            </div>
                            <div>
                              <p className="font-semibold text-gray-800">{teacherName}</p>
                              <span className="text-[10px] text-gray-400">Giảng viên bộ môn</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${statusMeta.cls}`}
                          >
                            <CheckCircle className="h-3 w-3" />
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-gray-800">
                          {Number(sup?.modulesCount ?? 0)} Tuần
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-gray-800">
                          {Number(sup?.assignmentsCount ?? 0)} Bài tập
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                            {Number(sup?.enrolledStudents ?? cls.students?.length ?? 0)} SV
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            onClick={() => handleEnterClassAudit(cls)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 transition shadow-xs cursor-pointer"
                          >
                            <span>Vào Giám Sát Lớp</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: LMS CLASS WORKSPACE (Auditor Mode for Admin / Full for Teacher / Learning for Student)
  // =========================================================================
  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Admin Auditor Mode Top Banner */}
      {isAdmin && (
        <div className="rounded-2xl border border-indigo-200 bg-linear-to-r from-indigo-50 to-blue-50 p-4 text-indigo-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase bg-indigo-200 text-indigo-900 px-2 py-0.2 rounded-md">
                  Chế Độ Giám Sát Thanh Tra Đào Tạo (Auditor Mode)
                </span>
                <span className="text-xs text-indigo-700 font-semibold">Chỉ đọc & Giám sát tuân thủ</span>
              </div>
              <p className="text-xs text-indigo-800 mt-0.5 leading-relaxed">
                Bạn đang kiểm tra nội dung học liệu và tiến độ của lớp <strong>{selectedClassName}</strong>. Quản
                trị viên chỉ có quyền thanh tra, không can thiệp vào quá trình chấm thi hoặc đăng bài thay giảng
                viên.
              </p>
            </div>
          </div>

          <button
            onClick={() => setAdminViewMode('supervision')}
            className="rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition shadow-xs cursor-pointer whitespace-nowrap self-end sm:self-center"
          >
            ← Bảng Giám Sát Đào Tạo
          </button>
        </div>
      )}

      {/* 1. Header with Course Selector */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-linear-to-tr from-blue-600 to-indigo-600 text-white shadow-xs">
              <School className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded uppercase">
                  {isAdmin ? 'Thanh Tra Lớp Học Phần' : 'LMS Học Trực Tuyến'}
                </span>
                <span className="text-[11px] text-gray-400 font-medium">Học kỳ 1 • 2026-2027</span>
              </div>
              <h2 className="text-base font-bold text-gray-900 mt-0.5">{selectedClassName}</h2>
            </div>
          </div>

          {/* Class Select Dropdown & LMS Notifications */}
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifPanel((prev) => !prev)}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-gray-50/60 text-gray-600 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition cursor-pointer"
                title="Thông báo LMS"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {showNotifPanel && (
                <div className="absolute right-0 z-40 mt-2 w-80 rounded-2xl border border-gray-200 bg-white shadow-xl overflow-hidden">
                  <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                    <span className="text-xs font-bold text-gray-900">
                      Thông Báo LMS ({unreadNotifCount} chưa đọc)
                    </span>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllNotifsRead}
                        className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        <Check className="h-3 w-3" /> Đọc tất cả
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400">
                        Chưa có thông báo LMS nào.
                      </div>
                    ) : (
                      notifications.map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => handleMarkNotifRead(notif.id)}
                          className={`w-full text-left px-4 py-3 text-xs transition cursor-pointer hover:bg-gray-50 ${
                            notif.isRead ? 'opacity-65' : 'bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-800">{notif.title}</span>
                            {!notif.isRead && <span className="h-2 w-2 rounded-full bg-blue-600 shrink-0" />}
                          </div>
                          {notif.message && <p className="mt-0.5 text-gray-600 line-clamp-2">{notif.message}</p>}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <label className="text-xs font-semibold text-gray-600 whitespace-nowrap">Chọn Lớp:</label>
            <select
              value={selectedClassId}
              onChange={(e) => handleSelectClass(e.target.value)}
              disabled={classes.length === 0}
              className="rounded-xl border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs font-medium text-gray-800 outline-none transition focus:border-blue-500 focus:bg-white disabled:cursor-not-allowed disabled:text-gray-400"
            >
              {classes.length > 0 ? (
                classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.code} - {cls.course?.name || 'Lớp học phần'}
                  </option>
                ))
              ) : (
                <option value="">Chưa có lớp học phần</option>
              )}
            </select>
          </div>
        </div>

        {/* Sub-tab Navigation (6 Modules) */}
        <div className="mt-5 pt-3 border-t border-gray-100 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setActiveSubTab('space')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'space'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>1. Học Liệu & Đề Cương</span>
          </button>

          <button
            onClick={() => setActiveSubTab('assignments')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'assignments'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>2. Bài Tập & Đồ Án</span>
          </button>

          <button
            onClick={() => setActiveSubTab('quizzes')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'quizzes'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>3. Khảo Thí & Thi Online</span>
          </button>

          <button
            onClick={() => setActiveSubTab('discussions')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'discussions'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>4. Hỏi Đáp & Lớp Học Ảo</span>
          </button>

          <button
            onClick={() => setActiveSubTab('gradebook')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'gradebook'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <Award className="h-4 w-4" />
            <span>5. Sổ Điểm LMS & Phân Tích</span>
          </button>

          <button
            onClick={() => setActiveSubTab('calendar')}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
              activeSubTab === 'calendar'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>6. Lịch & Thông Báo</span>
          </button>
        </div>
      </div>

      {/* 2. Sub-tab Content Rendering */}
      <div>
        {!selectedClassId ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
            <School className="mx-auto h-8 w-8 text-gray-300" />
            <p className="mt-3 text-sm font-semibold text-gray-700">
              Chưa có lớp học phần để hiển thị
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Tài khoản của bạn chưa được phân công hoặc ghi danh vào lớp học phần nào trong học kỳ này.
            </p>
          </div>
        ) : null}

        {selectedClassId && activeSubTab === 'space' && (
          <LmsCourseSpace
            key={selectedClassId}
            classId={selectedClassId}
            classNameTitle={selectedClassName}
            user={user}
            modules={modules}
            syllabus={syllabus}
            onUpdateModules={handleUpdateModules}
            onUpdateSyllabus={handleUpdateSyllabus}
            onRefresh={fetchClasses}
            isAdminAuditor={isAdmin}
          />
        )}

        {selectedClassId && activeSubTab === 'assignments' && (
          <LmsAssignments
            key={selectedClassId}
            classId={selectedClassId}
            user={user}
            assignments={assignments}
            classStudents={classes.find((c) => c.id === selectedClassId)?.students || []}
            onUpdateAssignments={handleUpdateAssignments}
            onRefresh={fetchClasses}
            isAdminAuditor={isAdmin}
          />
        )}

        {selectedClassId && activeSubTab === 'quizzes' && (
          <LmsQuizzes
            key={selectedClassId}
            classId={selectedClassId}
            courseId={classes.find((c) => c.id === selectedClassId)?.course?.id}
            user={user}
            isAdminAuditor={isAdmin}
          />
        )}

        {selectedClassId && activeSubTab === 'discussions' && (
          <LmsDiscussions key={selectedClassId} classId={selectedClassId} user={user} isAdminAuditor={isAdmin} />
        )}

        {selectedClassId && activeSubTab === 'gradebook' && (
          <LmsGradebook
            key={selectedClassId}
            classId={selectedClassId}
            user={user}
            classStudents={classes.find((c) => c.id === selectedClassId)?.students || []}
            isAdminAuditor={isAdmin}
          />
        )}

        {selectedClassId && activeSubTab === 'calendar' && (
          <LmsCalendarAnnouncements key={selectedClassId} classId={selectedClassId} user={user} isAdminAuditor={isAdmin} />
        )}
      </div>
    </div>
  );
}
