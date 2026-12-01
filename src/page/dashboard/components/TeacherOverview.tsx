import React, { useState, useEffect } from 'react';
import {
  Clock,
  ClipboardCheck,
  Sparkles,
  ChevronRight,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import Avatar from '../../../components/ui/Avatar';
import { academicService, type TeacherDashboardStats } from '../../../services/academic.service';
import { getApiErrorMessage } from '../../../utils/apiError';

interface TeacherOverviewProps {
  onNavigateTab: (tabId: string) => void;
  user: any;
}

export const TeacherOverview: React.FC<TeacherOverviewProps> = ({ onNavigateTab, user }) => {
  const [stats, setStats] = useState<TeacherDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchTeacherStats = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await academicService.getTeacherDashboardStats();
        setStats(res?.data || null);
      } catch (err: any) {
        setError(getApiErrorMessage(err, 'Không thể tải thống kê giảng dạy từ máy chủ.'));
        setStats(null);
      } finally {
        setLoading(false);
      }
    };
    fetchTeacherStats();
  }, []);

  const teacherName = user?.profile?.fullName || user?.username || 'Giảng Viên';
  const teacherCode = stats?.teacherCode || user?.teacher?.teacherCode || '—';
  const departmentName =
    stats?.departmentName ||
    (typeof user?.teacher?.department === 'object'
      ? user.teacher.department?.name
      : user?.teacher?.department) ||
    'Chưa phân Bộ môn';
  const assignedHours = stats?.assignedHours ?? 0;
  const maxHours = stats?.maxTeachingHours ?? user?.teacher?.maxTeachingHours ?? 0;
  const hourPercent = maxHours > 0 ? Math.min(100, Math.round((assignedHours / maxHours) * 100)) : 0;
  const todaySchedules = stats?.todaySchedules || [];

  return (
    <div className="space-y-6">
      {/* Teacher Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#2152ff] via-[#3872ff] to-[#4e82f7] p-6 text-white shadow-md">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs text-white backdrop-blur-md mb-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>PreSkool ERP - Không Gian Giảng Viên</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">
            Xin chào, {teacherName}!
          </h2>
          <p className="mt-1 text-xs md:text-sm text-blue-100">
            Theo dõi lớp phụ trách, định mức giờ giảng và lịch giảng dạy thực tế hôm nay.
          </p>
        </div>

        <div className="absolute -right-8 -bottom-8 h-48 w-48 rounded-full bg-white/10 blur-xl pointer-events-none" />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Profile, Workload & Quick Attendance Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Profile Card */}
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs flex items-center gap-4">
          <Avatar src={user?.profile?.avatarUrl} name={teacherName} size="lg" status="online" />
          <div className="overflow-hidden">
            <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 font-mono">
              #{teacherCode}
            </span>
            <h3 className="mt-1 text-base font-bold text-gray-900 truncate">{teacherName}</h3>
            <p className="text-xs text-gray-500 truncate">{departmentName}</p>
          </div>
        </div>

        {/* Teaching Workload */}
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Định Mức Giờ Giảng
            </span>
            <h4 className="mt-1 text-2xl font-bold text-gray-900">
              {loading ? '...' : `${assignedHours} / ${maxHours} giờ`}
            </h4>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-gray-500">
              <span className="flex items-center gap-1 text-blue-600 font-medium">
                <BookOpen className="h-3 w-3" /> Đang phụ trách {stats?.assignedClassesCount ?? 0} lớp HP
              </span>
            </div>
          </div>
          <div className="relative flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 font-bold text-sm ring-4 ring-emerald-100">
            {hourPercent}%
          </div>
        </div>

        {/* Quick Attendance Action */}
        <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50/50 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">Nghiệp Vụ Nhanh</span>
            <h4 className="mt-1 text-sm font-bold text-gray-900">Điểm Danh Lớp Học</h4>
            <p className="mt-1 text-xs text-gray-600">
              Hiện có <strong>{stats?.pendingAttendanceSessionsCount ?? 0}</strong> buổi học chưa điểm danh.
            </p>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => onNavigateTab('attendance')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition cursor-pointer"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Điểm Danh Ngay</span>
            </button>
          </div>
        </div>
      </div>

      {/* Today's Classes List */}
      <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-4">
          <div>
            <h3 className="text-base font-bold text-gray-900">Lịch Dạy Hôm Nay (Today&apos;s Classes)</h3>
            <p className="text-xs text-gray-500">Danh sách các ca học thực tế được phân công hôm nay</p>
          </div>
          <button
            onClick={() => onNavigateTab('schedule')}
            className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
          >
            Xem Toàn Bộ TKB &rarr;
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-gray-400">Đang tải lịch giảng dạy...</div>
        ) : todaySchedules.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {todaySchedules.map((item, idx) => (
              <div
                key={item.id || idx}
                className="flex flex-col justify-between rounded-xl border border-gray-100 bg-gray-50/60 p-4 transition hover:border-blue-200 hover:bg-white hover:shadow-xs"
              >
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                    <Clock className="h-3 w-3" />
                    <span>{item.shift}</span>
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-gray-900">
                    {item.classInfo?.code || item.class?.code || 'Lớp Học Phần'}
                  </h4>
                  <p className="text-xs text-gray-500">Phòng: {item.room || '—'}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    Ngày: {new Date(item.date).toLocaleDateString('vi-VN')}
                  </p>
                </div>

                <button
                  onClick={() => onNavigateTab('attendance')}
                  className="mt-4 flex items-center justify-between rounded-lg bg-white border border-gray-200 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                >
                  <span>Điểm danh</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-10 text-center text-xs text-gray-400">
            Hôm nay thầy/cô không có ca giảng dạy nào trong thời khóa biểu chính thức.
          </div>
        )}
      </div>
    </div>
  );
};

export default TeacherOverview;
