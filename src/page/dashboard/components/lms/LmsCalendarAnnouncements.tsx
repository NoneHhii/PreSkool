import React, { useState, useEffect } from 'react';
import {
  lmsService,
} from '../../../../services/lms.service';
import {
  Calendar,
  Bell,
  Clock,
  Plus,
  AlertCircle,
  X,
  FileText,
  Video,
  Timer,
} from 'lucide-react';
import { LmsToast, LmsSubmitButton, useEscapeKey, useLmsToast } from './LmsFeedback';

interface LmsCalendarAnnouncementsProps {
  classId: string;
  user: any;
  isAdminAuditor?: boolean;
}

export const LmsCalendarAnnouncements: React.FC<LmsCalendarAnnouncementsProps> = ({ classId, user, isAdminAuditor = false }) => {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<'calendar' | 'announcements'>('calendar');
  const [calendarFilter, setCalendarFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');

  // Calendar To-do items & Announcements (fetched from BE + user-scoped personal tasks)
  const cachePrefix = user?.id ? `${user.id}_` : '';
  const readJsonStorage = (key: string, fallback: any) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const [calendarItems, setCalendarItems] = useState<any[]>(() => {
    try {
      const cached = sessionStorage.getItem(`lms_calendar_cache_${cachePrefix}list`);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [visibleCalCount, setVisibleCalCount] = useState(25);
  const [announcements, setAnnouncements] = useState<any[]>([]);

  const formatSafeDate = (raw?: string | null) => {
    if (!raw) return 'Chưa rõ thời gian';
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleString('vi-VN');
  };

  useEffect(() => {
    let active = true;
    setAnnouncements([]);

    const fetchCalendarAndAnnouncements = async () => {
      const [calRes, annRes] = await Promise.allSettled([
        lmsService.getMyCalendar(),
        lmsService.getAnnouncements(classId),
      ]);
      if (!active) return;

      const completedIds: Record<string, boolean> = readJsonStorage(
        `lms_completed_cal_${cachePrefix}map`,
        {}
      );
      const personalTasks: any[] = readJsonStorage(
        `lms_personal_tasks_${cachePrefix}list`,
        []
      );

      let apiCalendar: any[] = [];
      if (calRes.status === 'fulfilled') {
        const calData = calRes.value?.data?.data ?? calRes.value?.data;
        if (Array.isArray(calData)) {
          apiCalendar = calData.map((item: any, idx: number) => {
            const id = item.id || `cal-api-${idx}`;
            return {
              ...item,
              id,
              title: String(item.title || item.name || item.course || item.courseName || 'Lịch học / Nhắc hạn').replace(
                /\bPhòng\s+Phòng\b/gi,
                'Phòng'
              ),
              courseName: item.courseName || item.course || item.class?.course?.name || item.classCode || '',
              dueDate:
                item.dueDate ||
                item.deadline ||
                item.openTime ||
                item.startTime ||
                item.date ||
                item.createdAt ||
                '',
              isCompleted: Boolean(item.isCompleted || completedIds[id]),
              priority: item.priority || 'NORMAL',
              type: item.type || 'CLASS',
            };
          });
        }
      }

      const normalizedPersonal = Array.isArray(personalTasks)
        ? personalTasks.map((t) => ({ ...t, isCompleted: Boolean(completedIds[t.id] ?? t.isCompleted) }))
        : [];
      if (calRes.status === 'fulfilled') {
        const merged = [...normalizedPersonal, ...apiCalendar];
        setCalendarItems(merged);
        try {
          sessionStorage.setItem(`lms_calendar_cache_${cachePrefix}list`, JSON.stringify(merged));
        } catch {
          // ignore storage quota
        }
      } else {
        setCalendarItems((prev) => (prev.length > 0 ? prev : normalizedPersonal));
      }

      if (annRes.status === 'fulfilled') {
        const annData = annRes.value?.data?.data ?? annRes.value?.data;
        if (Array.isArray(annData)) {
          setAnnouncements(
            annData.map((ann: any, idx: number) => ({
              ...ann,
              id: ann.id || `ann-api-${idx}`,
              authorName:
                ann?.author?.profile?.fullName ||
                ann?.authorName ||
                ann?.author?.email ||
                'Giảng viên',
              authorRole: ann?.authorRole || ann?.author?.role || 'Giảng viên',
            }))
          );
        }
      }
    };
    fetchCalendarAndAnnouncements();
    return () => {
      active = false;
    };
  }, [classId, cachePrefix]);

  // Modals
  const [showAnnounceModal, setShowAnnounceModal] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');

  const [showAddTaskModal, setShowAddTaskModal] = useState(false);

  useEscapeKey(showAnnounceModal, () => setShowAnnounceModal(false));
  useEscapeKey(showAddTaskModal, () => setShowAddTaskModal(false));
  const [taskForm, setTaskForm] = useState({
    title: '',
    type: 'ASSIGNMENT',
    courseName: '',
    dueDate: '',
    priority: 'HIGH',
  });

  const handleToggleComplete = (id: string) => {
    if (isAdminAuditor) return;
    setCalendarItems((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, isCompleted: !item.isCompleted } : item));
      const completedMap: Record<string, boolean> = {};
      next.forEach((item) => {
        if (item.isCompleted) completedMap[item.id] = true;
      });
      localStorage.setItem(`lms_completed_cal_${cachePrefix}map`, JSON.stringify(completedMap));
      return next;
    });
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdminAuditor || !taskForm.title.trim() || !taskForm.dueDate) return;

    const newItem = {
      id: `cal-personal-${Date.now()}`,
      type: taskForm.type,
      title: taskForm.title.trim(),
      courseName: taskForm.courseName.trim() || 'Nhắc hạn cá nhân',
      dueDate: taskForm.dueDate,
      isCompleted: false,
      priority: taskForm.priority,
      isPersonal: true,
    };

    const existingPersonal: any[] = readJsonStorage(`lms_personal_tasks_${cachePrefix}list`, []);
    localStorage.setItem(
      `lms_personal_tasks_${cachePrefix}list`,
      JSON.stringify([newItem, ...(Array.isArray(existingPersonal) ? existingPersonal : [])])
    );

    setCalendarItems((prev) => [newItem, ...prev]);
    setTaskForm({
      title: '',
      type: 'ASSIGNMENT',
      courseName: '',
      dueDate: '',
      priority: 'HIGH',
    });
    setShowAddTaskModal(false);
    showToast('Đã thêm lịch nhắc hạn cá nhân mới.');
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || submitting || isAdminAuditor) return;

    setSubmitting(true);
    try {
      const res = await lmsService.createAnnouncement(classId, {
        title: annTitle.trim(),
        content: annContent.trim(),
      });
      const created = res?.data?.data || res?.data;
      const newAnn = {
        ...(created || {}),
        id: created?.id || `ann-${Date.now()}`,
        title: created?.title || annTitle.trim(),
        content: created?.content || annContent.trim(),
        authorName:
          created?.author?.profile?.fullName ||
          user?.profile?.fullName ||
          user?.fullName ||
          'Giảng viên phụ trách',
        authorRole: created?.author?.role || (user?.role === 'TEACHER' ? 'Giảng viên' : 'Quản trị viên'),
        createdAt: created?.createdAt || new Date().toISOString(),
        isPinned: Boolean(created?.isPinned ?? false),
      };

      setAnnouncements((prev) => [newAnn, ...prev]);
      setAnnTitle('');
      setAnnContent('');
      setShowAnnounceModal(false);
      showToast('Đã gửi thông báo thành công! Toàn bộ sinh viên trong lớp đã nhận được In-app Notification.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể gửi thông báo lớp học.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const getItemIcon = (type: string) => {
    switch (type) {
      case 'QUIZ':
        return <Timer className="h-4 w-4 text-purple-600" />;
      case 'VIRTUAL_CLASS':
      case 'LIVE_CLASS':
        return <Video className="h-4 w-4 text-rose-600" />;
      case 'EXAM':
        return <AlertCircle className="h-4 w-4 text-amber-600" />;
      default:
        return <FileText className="h-4 w-4 text-blue-600" />;
    }
  };

  const filteredCalendarItems = calendarItems.filter((item) => {
    if (calendarFilter === 'PENDING') return !item.isCompleted;
    if (calendarFilter === 'COMPLETED') return item.isCompleted;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex rounded-xl bg-gray-100 p-1 self-start">
          <button
            onClick={() => setActiveTab('calendar')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'calendar' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>To-do List Deadline Cá Nhân ({calendarItems.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('announcements')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'announcements' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>Thông Báo Khóa Học ({announcements.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'calendar' && !isAdminAuditor && (
            <button
              onClick={() => setShowAddTaskModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm Nhắc Hạn Cá Nhân</span>
            </button>
          )}
          {(isAdmin || isTeacher) && !isAdminAuditor && activeTab === 'announcements' && (
            <button
              onClick={() => setShowAnnounceModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Đăng Thông Báo Khẩn</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. CALENDAR TO-DO LIST */}
      {activeTab === 'calendar' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-blue-50/60 border border-blue-100 p-3 text-xs text-blue-800">
            <span>
              Hệ thống tự động quét lịch nộp bài tập, ca thi Quiz và lịch học online của tất cả các lớp bạn tham gia.
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {(['ALL', 'PENDING', 'COMPLETED'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setCalendarFilter(status)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    calendarFilter === status
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {status === 'ALL'
                    ? 'Tất cả'
                    : status === 'PENDING'
                    ? 'Chưa hoàn thành'
                    : 'Đã xong'}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
            {filteredCalendarItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-500">
                <Calendar className="mx-auto h-8 w-8 text-gray-300 mb-2" />
                <p className="text-sm font-semibold text-gray-700">Chưa có lịch học tập hoặc nhắc hạn nào</p>
                <p className="mt-1 text-gray-400">
                  Các hạn nộp bài tập, lịch thi và lịch học trực tuyến sẽ tự động hiển thị tại đây.
                </p>
              </div>
            ) : (
              filteredCalendarItems.slice(0, visibleCalCount).map((item, idx) => (
              <div
                key={`${item.id || 'cal'}-${idx}`}
                onClick={() => !isAdminAuditor && handleToggleComplete(item.id)}
                className={`p-4 flex items-center justify-between gap-4 transition ${
                  isAdminAuditor ? 'cursor-default' : 'cursor-pointer'
                } ${
                  item.isCompleted ? 'bg-gray-50/60 opacity-60' : 'hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    disabled={isAdminAuditor}
                    checked={item.isCompleted}
                    onChange={() => {}}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100">
                    {getItemIcon(item.type)}
                  </div>
                  <div>
                    <h4
                      className={`text-xs font-bold ${
                        item.isCompleted ? 'line-through text-gray-500' : 'text-gray-900'
                      }`}
                    >
                      {item.title}
                    </h4>
                    <p className="text-[11px] text-gray-400 mt-0.5">{item.courseName}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs">
                  <div className="text-right">
                    <span className="flex items-center gap-1 font-semibold text-gray-700">
                      <Clock className="h-3 w-3 text-gray-400" />
                      {formatSafeDate(item.dueDate)}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        item.priority === 'HIGH' ? 'text-rose-600' : 'text-blue-600'
                      }`}
                    >
                      {item.priority === 'HIGH' ? 'Ưu tiên cao' : 'Bình thường'}
                    </span>
                  </div>
                </div>
              </div>
            ))
            )}
          </div>
          {filteredCalendarItems.length > visibleCalCount && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCalCount((prev) => prev + 30)}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
              >
                Xem thêm ({filteredCalendarItems.length - visibleCalCount} mục lịch còn lại)
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2. ANNOUNCEMENTS LIST */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          {announcements.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
              <Bell className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Lớp học phần chưa có thông báo nào</p>
              <p className="mt-1 text-gray-400">
                {!isAdminAuditor && (user?.role === 'TEACHER' || user?.role === 'ADMIN')
                  ? 'Bấm "Gửi Thông Báo Lớp" để đăng thông báo tới toàn bộ sinh viên.'
                  : 'Giảng viên chưa đăng thông báo mới cho lớp này.'}
              </p>
            </div>
          ) : (
            announcements.map((ann, idx) => (
            <div
              key={`${ann.id || 'ann'}-${idx}`}
              className="rounded-2xl border border-gray-100 bg-white p-6 shadow-xs space-y-3 hover:border-gray-200 transition"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {ann.isPinned && (
                      <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        Quan trọng
                      </span>
                    )}
                    <h4 className="text-sm font-bold text-gray-900">{ann.title}</h4>
                  </div>
                  <p className="text-xs text-gray-600 leading-relaxed">{ann.content}</p>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-gray-500 border-t border-gray-100 pt-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-gray-700">{ann.authorName}</span>
                  <span>({ann.authorRole})</span>
                </div>
                <span>{new Date(ann.createdAt).toLocaleString('vi-VN')}</span>
              </div>
            </div>
            ))
          )}
        </div>
      )}

      {/* MODAL: Thêm nhắc hạn cá nhân */}
      {showAddTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Thêm Lịch Nhắc Hạn Mới</h3>
              <button
                onClick={() => setShowAddTaskModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddTask} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nội dung công việc / Deadline</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Hoàn thành báo cáo chương 3..."
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Phân loại</label>
                  <select
                    value={taskForm.type}
                    onChange={(e) => setTaskForm({ ...taskForm, type: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2.5 outline-none"
                  >
                    <option value="ASSIGNMENT">Bài tập / Đồ án</option>
                    <option value="QUIZ">Trắc nghiệm Quiz</option>
                    <option value="VIRTUAL_CLASS">Lớp học trực tuyến</option>
                    <option value="EXAM">Lịch thi</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Mức độ ưu tiên</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2.5 outline-none"
                  >
                    <option value="HIGH">Ưu tiên cao</option>
                    <option value="MEDIUM">Bình thường</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Môn học / Ghi chú lớp (Tùy chọn)</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Lập trình Web, Nhắc hạn cá nhân..."
                  value={taskForm.courseName}
                  onChange={(e) => setTaskForm({ ...taskForm, courseName: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Thời hạn (Deadline)</label>
                <input
                  type="datetime-local"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  Thêm Vào Lịch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Đăng thông báo */}
      {showAnnounceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Đăng Thông Báo Khóa Học Mới</h3>
              <button
                onClick={() => setShowAnnounceModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAnnouncement} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu Đề Thông Báo</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Lịch thi giữa kỳ và dời hạn nộp đồ án..."
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nội Dung Chi Tiết</label>
                <textarea
                  rows={4}
                  placeholder="Nhập nội dung thông báo gửi đến sinh viên..."
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="rounded-lg bg-blue-50 p-2.5 text-blue-700 text-[11px]">
                Thông báo sẽ tự động gửi thông báo đẩy (In-app Notification) cho toàn bộ sinh viên đã ghi danh.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnnounceModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton loading={submitting} label="Bắn Thông Báo" loadingLabel="Đang gửi..." />
              </div>
            </form>
          </div>
        </div>
      )}

      <LmsToast toast={toast} onClose={clearToast} />
    </div>
  );
};

export default LmsCalendarAnnouncements;
