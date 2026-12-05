import React, { useState, useEffect } from 'react';
import {
  Users,
  GraduationCap,
  BookOpen,
  Calendar,
  Layers,
  ArrowUpRight,
  Sparkles,
  ChevronRight,
  CheckCircle2,
  CalendarCheck2,
  Banknote,
  AlertCircle,
} from 'lucide-react';
import { academicService, type AdminDashboardStats } from '../../../services/academic.service';
import { getApiErrorMessage } from '../../../utils/apiError';

interface AdminOverviewProps {
  onNavigateTab: (tabId: string) => void;
  user: any;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ onNavigateTab, user }) => {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await academicService.getAdminDashboardStats();
        setStats(res?.data || null);
      } catch (err: any) {
        setError(getApiErrorMessage(err, 'Không thể tải thống kê tổng quan từ máy chủ.'));
        setStats(null);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  const adminName = user?.profile?.fullName || user?.username || 'Administrator';
  const statusCounts = stats?.classesByAssignmentStatus || {};

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#171b30] via-[#20274a] to-[#141933] p-6 text-white shadow-md">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs text-blue-200 backdrop-blur-md mb-3">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Hệ thống Quản lý Đào tạo PreSkool</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">
              Chào mừng trở lại, {adminName}!
            </h2>
            <p className="mt-1 text-xs md:text-sm text-gray-300">
              Theo dõi số liệu vận hành thực tế và điều phối quy trình đào tạo hôm nay.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => onNavigateTab('import')}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition cursor-pointer"
            >
              <Users className="h-4 w-4" />
              <span>Import Tuyển sinh</span>
            </button>
            <button
              onClick={() => onNavigateTab('schedule')}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/25 transition cursor-pointer"
            >
              <CalendarCheck2 className="h-4 w-4" />
              <span>Xếp Lịch Học</span>
            </button>
          </div>
        </div>

        <div className="absolute -right-10 -bottom-10 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />
        <div className="absolute right-40 -top-10 h-40 w-40 rounded-full bg-indigo-500/15 blur-2xl pointer-events-none" />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <GraduationCap className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-gray-900">
              {loading ? '...' : (stats?.totalStudents ?? 0).toLocaleString('vi-VN')}
            </h3>
            <p className="text-xs font-medium text-gray-500">Tổng Sinh Viên</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Users className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-gray-900">
              {loading ? '...' : (stats?.totalTeachers ?? 0).toLocaleString('vi-VN')}
            </h3>
            <p className="text-xs font-medium text-gray-500">Giảng Viên & Cán Bộ</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Layers className="h-6 w-6" />
            </div>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              Đã duyệt: {loading ? '...' : statusCounts.APPROVED ?? 0}
            </span>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-gray-900">
              {loading ? '...' : (stats?.totalClasses ?? 0).toLocaleString('vi-VN')}
            </h3>
            <p className="text-xs font-medium text-gray-500">Tổng Lớp Học Phần</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs transition hover:shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <BookOpen className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-gray-900">
              {loading ? '...' : (stats?.totalCourses ?? 0).toLocaleString('vi-VN')}
            </h3>
            <p className="text-xs font-medium text-gray-500">Tổng Môn Học</p>
          </div>
        </div>
      </div>

      {/* Main Content 2-Columns Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Workflow */}
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Quy Trình Quản Lý Đào Tạo (Workflow Management)</h3>
                <p className="text-xs text-gray-500">Các bước nghiệp vụ chính của Admin trường học</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onClick={() => onNavigateTab('faculties')}
                className="group flex flex-col justify-between rounded-xl border border-gray-100 p-4 transition hover:border-blue-200 hover:bg-blue-50/20 hover:shadow-xs cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 bg-amber-50 px-2 py-0.5 rounded">
                      Bước 1
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-gray-400 group-hover:text-blue-600 transition" />
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-gray-900">Khoa & Bộ Môn</h4>
                  <p className="mt-1 text-xs text-gray-500">Quản lý cơ cấu Khoa/Viện, Bộ môn và lãnh đạo đơn vị.</p>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <span>Quản lý Khoa/BM</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('homerooms')}
                className="group flex flex-col justify-between rounded-xl border border-gray-100 p-4 transition hover:border-blue-200 hover:bg-blue-50/20 hover:shadow-xs cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                      Bước 2
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-gray-400 group-hover:text-blue-600 transition" />
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-gray-900">Lớp Hành Chính & Auto Assign</h4>
                  <p className="mt-1 text-xs text-gray-500">Tự động sinh lớp và phân phối sinh viên chưa có lớp.</p>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <span>Xem Lớp Hành Chính</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('classes')}
                className="group flex flex-col justify-between rounded-xl border border-gray-100 p-4 transition hover:border-blue-200 hover:bg-blue-50/20 hover:shadow-xs cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 bg-purple-50 px-2 py-0.5 rounded">
                      Bước 3
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-gray-400 group-hover:text-blue-600 transition" />
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-gray-900">Mở & Giao Lớp Học Phần</h4>
                  <p className="mt-1 text-xs text-gray-500">Giao Bộ môn phân công giảng viên và theo dõi duyệt Khoa.</p>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <span>Xem Lớp Học Phần</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('schedule')}
                className="group flex flex-col justify-between rounded-xl border border-gray-100 p-4 transition hover:border-blue-200 hover:bg-blue-50/20 hover:shadow-xs cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                      Bước 4
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-gray-400 group-hover:text-blue-600 transition" />
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-gray-900">Xếp Thời Khóa Biểu Hàng Loạt</h4>
                  <p className="mt-1 text-xs text-gray-500">Tự động kiểm tra trùng phòng học và trùng giảng viên.</p>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                  <span>Xem Lịch Biểu</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </div>
            </div>
          </div>

          {/* Class Assignment & Attendance Real Stats */}
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Trạng Thái Phân Công Lớp Học Phần</h3>
                <p className="text-xs text-gray-500">Tổng hợp trực tiếp theo luồng duyệt 2 tầng</p>
              </div>
              <button
                onClick={() => onNavigateTab('classes')}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Quản lý lớp &rarr;
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="rounded-lg bg-gray-50 p-3 text-center border border-gray-200">
                <span className="text-xl font-bold text-gray-800">{statusCounts.UNASSIGNED ?? 0}</span>
                <p className="mt-1 text-[11px] text-gray-600 font-medium">Chưa giao</p>
              </div>
              <div className="rounded-lg bg-blue-50/70 p-3 text-center border border-blue-100">
                <span className="text-xl font-bold text-blue-700">{statusCounts.DRAFT ?? 0}</span>
                <p className="mt-1 text-[11px] text-blue-800 font-medium">BM đang xếp</p>
              </div>
              <div className="rounded-lg bg-amber-50/70 p-3 text-center border border-amber-100">
                <span className="text-xl font-bold text-amber-700">{statusCounts.PENDING_DEAN ?? 0}</span>
                <p className="mt-1 text-[11px] text-amber-800 font-medium">Chờ Khoa duyệt</p>
              </div>
              <div className="rounded-lg bg-emerald-50/70 p-3 text-center border border-emerald-100">
                <span className="text-xl font-bold text-emerald-700">{statusCounts.APPROVED ?? 0}</span>
                <p className="mt-1 text-[11px] text-emerald-800 font-medium">Đã duyệt</p>
              </div>
              <div className="rounded-lg bg-rose-50/70 p-3 text-center border border-rose-100">
                <span className="text-xl font-bold text-rose-700">{statusCounts.REJECTED ?? 0}</span>
                <p className="mt-1 text-[11px] text-rose-800 font-medium">Yêu cầu sửa</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Quick Links */}
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-gray-900 mb-4">Lối Tắt Nhanh (Quick Links)</h3>
            <div className="grid grid-cols-3 gap-3">
              <button
                onClick={() => onNavigateTab('schedule')}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-100 hover:bg-emerald-50 hover:border-emerald-200 transition cursor-pointer group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 group-hover:scale-105 transition">
                  <Calendar className="h-5 w-5" />
                </div>
                <span className="mt-2 text-[11px] font-medium text-gray-700">Lịch Học</span>
              </button>

              <button
                onClick={() => onNavigateTab('attendance')}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-100 hover:bg-amber-50 hover:border-amber-200 transition cursor-pointer group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-600 group-hover:scale-105 transition">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <span className="mt-2 text-[11px] font-medium text-gray-700">Điểm Danh</span>
              </button>

              <button
                onClick={() => onNavigateTab('finance')}
                className="flex flex-col items-center justify-center p-3 rounded-xl border border-gray-100 hover:bg-blue-50 hover:border-blue-200 transition cursor-pointer group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600 group-hover:scale-105 transition">
                  <Banknote className="h-5 w-5" />
                </div>
                <span className="mt-2 text-[11px] font-medium text-gray-700">Học Phí</span>
              </button>
            </div>
          </div>

          {/* Real Operations Summary */}
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
              Chỉ Số Vận Hành Thật
            </h3>

            <div className="flex items-center justify-between rounded-lg bg-emerald-50/70 border border-emerald-100 px-3.5 py-2.5 text-xs">
              <span className="text-emerald-900 font-medium">Tỷ lệ chuyên cần tháng này</span>
              <strong className="text-sm font-bold text-emerald-700">
                {stats?.attendanceRateThisMonth !== null && stats?.attendanceRateThisMonth !== undefined
                  ? `${stats.attendanceRateThisMonth}%`
                  : 'Chưa có dữ liệu'}
              </strong>
            </div>

            <div
              onClick={() => onNavigateTab('finance')}
              className="flex items-center justify-between rounded-lg bg-amber-50/70 border border-amber-100 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-amber-50 transition"
            >
              <span className="text-amber-900 font-medium">Hóa đơn học phí chưa hoàn tất</span>
              <strong className="text-sm font-bold text-amber-700">
                {stats?.unpaidInvoicesCount ?? 0} phiếu
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminOverview;
