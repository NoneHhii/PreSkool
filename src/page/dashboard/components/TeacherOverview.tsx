import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  ClipboardCheck,
  Calendar,
  Layers,
  FileText,
  UserCheck,
  FolderTree,
  User,
  GitBranch,
  ShieldCheck,
  AlertCircle,
  BookOpen,
  ChevronRight,
} from 'lucide-react';
import Avatar from '../../../components/ui/Avatar';
import {
  academicService,
  type Class,
  type TeacherDashboardStats,
} from '../../../services/academic.service';
import { teacherService } from '../../../services/teacher.service';
import {
  ACADEMIC_DEGREE_LABELS,
  CONTRACT_TYPE_LABELS,
  POSITION_LABELS,
} from '../../../utils/academicHelpers';
import { getApiErrorMessage } from '../../../utils/apiError';

interface TeacherOverviewProps {
  onNavigateTab: (tabId: string) => void;
  user: any;
}

export const TeacherOverview: React.FC<TeacherOverviewProps> = ({ onNavigateTab, user }) => {
  const navigate = useNavigate();
  const [stats, setStats] = useState<TeacherDashboardStats | null>(null);
  const [assignedClasses, setAssignedClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchTeacherOverview = async () => {
      setLoading(true);
      setError(null);
      const [statsRes, classesRes] = await Promise.allSettled([
        academicService.getTeacherDashboardStats(),
        teacherService.getAssignedClasses(),
      ]);

      if (!active) return;

      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value?.data || null);
      } else {
        setError(
          getApiErrorMessage(statsRes.reason, 'Không thể tải thống kê giảng dạy từ máy chủ.')
        );
      }

      if (classesRes.status === 'fulfilled') {
        const raw = classesRes.value?.data?.data ?? classesRes.value?.data;
        setAssignedClasses(Array.isArray(raw) ? raw : []);
      }

      setLoading(false);
    };

    fetchTeacherOverview();
    return () => {
      active = false;
    };
  }, []);

  const teacher = user?.teacher;
  const teacherName = user?.profile?.fullName || user?.username || 'Giảng Viên';
  const teacherCode = stats?.teacherCode || teacher?.teacherCode || '—';
  const facultyName = teacher?.faculty?.name || 'Chưa phân Khoa';
  const departmentName =
    stats?.departmentName ||
    (typeof teacher?.department === 'object' ? teacher?.department?.name : teacher?.department) ||
    'Chưa phân Bộ môn';
  const degreeLabel = ACADEMIC_DEGREE_LABELS[teacher?.academicDegree || ''] || teacher?.academicDegree || '—';
  const positionCode = teacher?.position || 'LECTURER';
  const positionLabel = POSITION_LABELS[positionCode] || 'Giảng viên';
  const contractLabel = CONTRACT_TYPE_LABELS[teacher?.contractType || ''] || teacher?.contractType || '—';
  const specialization = teacher?.specialization || 'Chưa cập nhật';
  const qualifiedCourses = Array.isArray(teacher?.qualifiedCourses) ? teacher.qualifiedCourses : [];

  const assignedHours = stats?.assignedHours ?? 0;
  const maxHours = stats?.maxTeachingHours ?? teacher?.maxTeachingHours ?? 0;
  const rawHourPercent = maxHours > 0 ? Math.round((assignedHours / maxHours) * 100) : 0;
  const ringPercent = Math.min(100, rawHourPercent);
  const isOverloaded = maxHours > 0 && assignedHours > maxHours;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (ringPercent / 100) * circumference;

  const todaySchedules = stats?.todaySchedules || [];
  const isHead = positionCode === 'HEAD_OF_DEPARTMENT';
  const isDean = positionCode === 'DEAN' || positionCode === 'VICE_DEAN';

  const shortcuts = [
    { id: 'schedule', label: 'Thời khóa biểu', icon: Calendar, color: 'text-blue-600 bg-blue-50' },
    { id: 'attendance', label: 'Điểm danh & Sổ ĐB', icon: ClipboardCheck, color: 'text-teal-600 bg-teal-50' },
    { id: 'classes', label: 'Lớp học phần', icon: Layers, color: 'text-indigo-600 bg-indigo-50' },
    { id: 'examination', label: 'Nhập điểm & Đề thi', icon: FileText, color: 'text-orange-600 bg-orange-50' },
    { id: 'advisor', label: 'Cố vấn học tập', icon: UserCheck, color: 'text-emerald-600 bg-emerald-50' },
    { id: 'curriculums', label: 'Chương trình khung', icon: FolderTree, color: 'text-purple-600 bg-purple-50' },
    ...(isHead
      ? [{ id: 'department-assignment', label: 'Phân công Bộ môn', icon: GitBranch, color: 'text-violet-600 bg-violet-50' }]
      : []),
    ...(isDean
      ? [{ id: 'faculty-approval', label: 'Duyệt kế hoạch Khoa', icon: ShieldCheck, color: 'text-amber-600 bg-amber-50' }]
      : []),
    { id: 'profile-route', label: 'Hồ sơ & Chuyên môn', icon: User, color: 'text-gray-700 bg-gray-100' },
  ];

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Row 1: Teacher Profile Card (8 cols) + 3 KPI Tiles (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
            <h2 className="text-base font-bold text-gray-900">Thông tin giảng viên & Chuyên môn</h2>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Xem chi tiết &rarr;
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-start gap-6">
            <div className="flex flex-col items-center gap-2 shrink-0 self-center sm:self-start">
              <Avatar src={user?.profile?.avatarUrl} name={teacherName} size="xl" status="online" />
              <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                {positionLabel}
              </span>
            </div>

            <div className="flex-1 w-full space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs">
                <div>
                  <span className="text-gray-400">Mã GV: </span>
                  <strong className="font-mono text-gray-900">{teacherCode}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Khoa / Viện: </span>
                  <strong className="text-gray-900">{facultyName}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Họ tên: </span>
                  <strong className="text-gray-900">{teacherName}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Bộ môn: </span>
                  <strong className="text-blue-700">{departmentName}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Học hàm / Học vị: </span>
                  <strong className="text-gray-900">{degreeLabel}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Chuyên ngành: </span>
                  <strong className="text-gray-900">{specialization}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Loại hợp đồng: </span>
                  <strong className="text-gray-900">{contractLabel}</strong>
                </div>
                <div>
                  <span className="text-gray-400">Email: </span>
                  <strong className="text-gray-800">{user?.email || '—'}</strong>
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100">
                <span className="text-[11px] text-gray-400 block mb-1.5">Môn học phụ trách chuyên môn:</span>
                {qualifiedCourses.length === 0 ? (
                  <span className="text-xs text-gray-400 italic">Chưa gán môn chuyên môn</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {qualifiedCourses.map((qc: any) => (
                      <span
                        key={qc.id || qc.courseId}
                        className="rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800"
                      >
                        {qc.course?.code} - {qc.course?.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 3 KPI Tiles */}
        <div className="lg:col-span-4 flex flex-col gap-3.5">
          <div
            onClick={() => onNavigateTab('classes')}
            className="rounded-2xl border border-gray-100 bg-white p-4 shadow-xs flex items-center justify-between hover:border-blue-200 transition cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-gray-500">Lớp học phần đang phụ trách</p>
              <div className="text-2xl font-extrabold text-gray-900 mt-1">
                {loading ? '...' : stats?.assignedClassesCount ?? assignedClasses.length}
              </div>
              <span className="text-[11px] font-semibold text-blue-600">Xem danh sách lớp</span>
            </div>
            <div className="h-11 w-11 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Layers className="h-5 w-5" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 flex-1">
            <div
              onClick={() => onNavigateTab('attendance')}
              className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 flex flex-col justify-between hover:border-amber-300 transition cursor-pointer"
            >
              <p className="text-xs font-semibold text-amber-900">Buổi chưa điểm danh</p>
              <div className="flex items-end justify-between mt-2">
                <span className="text-2xl font-extrabold text-amber-700">
                  {loading ? '...' : stats?.pendingAttendanceSessionsCount ?? 0}
                </span>
                <ClipboardCheck className="h-5 w-5 text-amber-600" />
              </div>
              <span className="text-[11px] font-semibold text-amber-700 mt-1">Điểm danh ngay</span>
            </div>

            <div
              onClick={() => onNavigateTab('schedule')}
              className="rounded-2xl border border-cyan-100 bg-cyan-50/70 p-4 flex flex-col justify-between hover:border-cyan-300 transition cursor-pointer"
            >
              <p className="text-xs font-semibold text-cyan-900">Ca dạy hôm nay</p>
              <div className="flex items-end justify-between mt-2">
                <span className="text-2xl font-extrabold text-cyan-700">
                  {loading ? '...' : todaySchedules.length}
                </span>
                <Clock className="h-5 w-5 text-cyan-600" />
              </div>
              <span className="text-[11px] font-semibold text-cyan-700 mt-1">Xem lịch dạy</span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Quick Shortcuts Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {shortcuts.map((item) => {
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

      {/* Row 3: Teaching Load Progress + Today's Schedules + Assigned Classes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Teaching hours ring (3 cols) */}
        <div className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col items-center justify-between">
          <div className="w-full flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="text-sm font-bold text-gray-900">Định mức giờ giảng</h3>
          </div>

          <div className="relative flex items-center justify-center my-4">
            <svg className="h-36 w-36 -rotate-90" viewBox="0 0 128 128">
              <circle cx="64" cy="64" r={radius} fill="none" stroke="#e5e7eb" strokeWidth="12" />
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke={isOverloaded ? '#ef4444' : '#3d5ee1'}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className={`text-xl font-extrabold ${
                  isOverloaded ? 'text-rose-600' : 'text-gray-900'
                }`}
              >
                {rawHourPercent}%
              </span>
              <span className="text-[11px] text-gray-500">Định mức</span>
            </div>
          </div>

          <div className="text-center space-y-1">
            <div className="text-base font-extrabold text-gray-900">
              {assignedHours} / {maxHours} giờ
            </div>
            <p className="text-[11px] text-gray-500">Đã phân công / Định mức kỳ</p>
            {isOverloaded && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
                Vượt định mức!
              </span>
            )}
          </div>
        </div>

        {/* Today Schedules (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-3">
            <h3 className="text-sm font-bold text-gray-900">Lịch dạy hôm nay</h3>
            <button
              onClick={() => onNavigateTab('schedule')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Xem TKB &rarr;
            </button>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-gray-400">Đang tải lịch giảng dạy...</div>
          ) : todaySchedules.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-xs text-gray-400 text-center">
              Hôm nay thầy/cô không có ca giảng dạy nào trong thời khóa biểu chính thức.
            </div>
          ) : (
            <div className="space-y-2.5">
              {todaySchedules.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 truncate">
                      {(item as any).classCode || item.classInfo?.code || item.class?.code || 'Lớp Học Phần'} -{' '}
                      {(item as any).courseName || item.classInfo?.course?.name || item.class?.course?.name || ''}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      {item.shift} • Phòng: {item.room || '—'}
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onNavigateTab(
                        item.id ? `attendance?scheduleId=${encodeURIComponent(String(item.id))}` : 'attendance'
                      )
                    }
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer"
                  >
                    <span>Điểm danh</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Classes list (4 cols) */}
        <div className="lg:col-span-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-3">
            <h3 className="text-sm font-bold text-gray-900">Lớp học phần phụ trách</h3>
            <button
              onClick={() => onNavigateTab('classes')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Tất cả &rarr;
            </button>
          </div>

          {assignedClasses.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-gray-400">
              <BookOpen className="h-7 w-7 text-gray-300 mb-2" />
              <span>Chưa có lớp học phần được phân công</span>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 text-xs max-h-64 overflow-y-auto">
              {assignedClasses.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between py-2.5 gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-blue-600">{cls.code}</div>
                    <div className="text-gray-700 font-medium truncate">{cls.course?.name || '—'}</div>
                  </div>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-700 shrink-0">
                    {cls.course?.credits ?? 0} TC • {Math.max(cls.students?.length ?? 0, cls._count?.students ?? 0, Number((cls as any).enrolledCount ?? 0))} SV
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TeacherOverview;
