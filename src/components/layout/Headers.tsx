import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Calendar,
  ChevronDown,
  Sun,
  Moon,
  Bell,
  MessageSquare,
  Maximize2,
  Minimize2,
  User as UserIcon,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useAcademicTerm } from '../../contexts/AcademicTermContext';
import Avatar from '../ui/Avatar';
import { authService } from '../../services/auth.service';
import {
  notificationService,
  type UnifiedNotificationItem,
} from '../../services/notification.service';
import { POSITION_LABELS } from '../../utils/academicHelpers';

interface HeaderProps {
  onToggleSidebar?: () => void;
  isSidebarCollapsed?: boolean;
  onSelectTab?: (tabId: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ onToggleSidebar, onSelectTab }) => {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const {
    terms,
    selectedAcademicYear,
    selectedSemester,
    setSelectedTerm,
  } = useAcademicTerm();
  const [searchTerm, setSearchTerm] = useState('');
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isAcademicYearOpen, setIsAcademicYearOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<UnifiedNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [user, setUser] = useState<any>(null);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const academicMenuRef = useRef<HTMLDivElement>(null);
  const notificationMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncUser = () => {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        try {
          setUser(JSON.parse(userStr));
        } catch (e) {
          console.error('Error parsing user data', e);
        }
      }
    };
    syncUser();
    window.addEventListener('storage', syncUser);
    window.addEventListener('preskool:user-updated', syncUser);
    return () => {
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('preskool:user-updated', syncUser);
    };
  }, []);

  const loadUnifiedNotifications = async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const res = await notificationService.getUnified();
      // response.data = { message, data: { notifications, unreadCount } }
      const payload: any = res?.data;
      const source = payload?.data ?? payload;
      if (source) {
        const list = Array.isArray(source.notifications)
          ? source.notifications
          : Array.isArray(source.items)
          ? source.items
          : [];
        setNotifications(list);
        setUnreadCount(Number(source.unreadCount ?? payload?.unreadCount ?? 0));
      }
    } catch {
      // keep empty notifications cleanly
    }
  };

  useEffect(() => {
    void loadUnifiedNotifications();
  }, [user?.id]);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
      if (academicMenuRef.current && !academicMenuRef.current.contains(event.target as Node)) {
        setIsAcademicYearOpen(false);
      }
      if (notificationMenuRef.current && !notificationMenuRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    setIsUserMenuOpen(false);
    authService.logout();
    navigate('/', { replace: true });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  const userName = user?.profile?.fullName || user?.username || 'Người dùng';
  const userRole = user?.role || 'STUDENT';
  const teacherPosition = user?.teacher?.position;
  const userRoleLabel =
    userRole === 'ADMIN'
      ? 'Quản Trị Viên'
      : userRole === 'TEACHER'
      ? POSITION_LABELS[teacherPosition] || 'Giảng Viên'
      : 'Sinh Viên';
  const userAvatar = user?.profile?.avatarUrl;

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-gray-100 bg-white px-4 md:px-6 shadow-xs transition-colors">
      {/* Left: Sidebar Toggle + Global Search */}
      <div className="flex items-center gap-3 md:gap-4 flex-1 max-w-xl">
        <button
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Search bar */}
        <div className="relative flex-1 hidden sm:block">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm kiếm..."
            className="w-full rounded-lg border border-gray-200 bg-gray-50/60 py-2 pl-9 pr-8 text-xs text-gray-800 placeholder-gray-400 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Academic Year + Actions + Profile */}
      <div className="flex items-center gap-1.5 md:gap-2.5">
        {/* Academic Term Dropdown */}
        <div className="relative hidden lg:block" ref={academicMenuRef}>
          <button
            onClick={() => setIsAcademicYearOpen(!isAcademicYearOpen)}
            className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50/80 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5 text-blue-600" />
            <span>
              HK{selectedSemester} ({selectedAcademicYear})
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
          </button>

          {isAcademicYearOpen && (
            <div className="absolute right-0 mt-1.5 w-60 rounded-lg border border-gray-100 bg-white py-1 shadow-lg ring-1 ring-black/5 z-50 max-h-72 overflow-y-auto">
              {(terms.length > 0
                ? terms
                : [
                    {
                      id: 'current-term',
                      academicYear: selectedAcademicYear,
                      semester: selectedSemester,
                      name: `HK${selectedSemester} (${selectedAcademicYear})`,
                      isCurrent: true,
                    },
                  ]
              ).map((term) => {
                const isSelected =
                  term.academicYear === selectedAcademicYear &&
                  Number(term.semester) === selectedSemester;
                return (
                  <button
                    key={term.id}
                    onClick={() => {
                      setSelectedTerm(term.academicYear, Number(term.semester));
                      setIsAcademicYearOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? 'bg-blue-50 text-blue-600 font-semibold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{term.name || `HK${term.semester} (${term.academicYear})`}</span>
                    {term.isCurrent && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                        Hiện tại
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Theme Toggle */}
        <button
          onClick={() => toggleTheme(theme === 'light' ? 'dark' : 'light')}
          title="Chuyển giao diện Sáng / Tối"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notification Bell (Unified) */}
        <div className="relative" ref={notificationMenuRef}>
          <button
            onClick={() => {
              const next = !isNotificationsOpen;
              setIsNotificationsOpen(next);
              if (next) void loadUnifiedNotifications();
            }}
            title="Thông báo hợp nhất"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {isNotificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-gray-100 bg-white shadow-xl ring-1 ring-black/5 z-50 overflow-hidden">
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5 bg-gray-50/70">
                <span className="text-xs font-bold text-gray-800">
                  Thông Báo Hệ Thống ({unreadCount} chưa đọc)
                </span>
                {unreadCount > 0 && (
                  <button
                    onClick={async () => {
                      await notificationService.markAllRead().catch(() => {});
                      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                      setUnreadCount(0);
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Đọc tất cả
                  </button>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs text-gray-400">
                    Chưa có thông báo mới.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={async () => {
                        if (!n.isRead) {
                          await notificationService.markRead(n.id).catch(() => {});
                          setNotifications((prev) =>
                            prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x))
                          );
                          setUnreadCount((c) => Math.max(0, c - 1));
                        }
                        if (n.linkTab) {
                          onSelectTab?.(n.linkTab);
                        }
                        setIsNotificationsOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2.5 transition hover:bg-gray-50 cursor-pointer ${
                        n.isRead ? 'bg-white' : 'bg-blue-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 uppercase">
                          {n.source}
                        </span>
                        <span className="text-[10px] text-gray-400">
                          {new Date(n.createdAt).toLocaleDateString('vi-VN')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-gray-900 line-clamp-1">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-gray-500 line-clamp-2">{n.content}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Messages -> Navigate to MS Teams */}
        <button
          onClick={() => onSelectTab?.('teams')}
          title="Mở Tin nhắn & MS Teams"
          className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
        >
          <MessageSquare className="h-4 w-4" />
        </button>

        {/* Fullscreen Toggle */}
        <button
          onClick={toggleFullscreen}
          title="Toàn màn hình"
          className="hidden md:flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>

        <div className="h-6 w-px bg-gray-200 mx-1 hidden sm:block" />

        {/* User Profile Menu */}
        <div className="relative" ref={userMenuRef}>
          <button
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2 rounded-lg p-1 hover:bg-gray-100 transition cursor-pointer"
          >
            <Avatar src={userAvatar} name={userName} size="sm" status="online" />
            <div className="hidden xl:flex flex-col text-left">
              <span className="text-xs font-semibold text-gray-800 leading-tight">{userName}</span>
              <span className="text-[10px] text-gray-400">{userRoleLabel}</span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-gray-400 hidden sm:block" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-gray-100 bg-white p-2 shadow-xl ring-1 ring-black/5 z-50 animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center gap-3 p-2 border-b border-gray-100">
                <Avatar src={userAvatar} name={userName} size="md" />
                <div className="flex flex-col overflow-hidden">
                  <span className="text-sm font-semibold text-gray-900 truncate">{userName}</span>
                  {user?.email && <span className="text-xs text-gray-500 truncate">{user.email}</span>}
                  <span className="mt-1 inline-flex w-fit items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                    <ShieldCheck className="h-2.5 w-2.5" />
                    {userRoleLabel}
                  </span>
                </div>
              </div>

              <div className="py-1">
                <button
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    navigate('/profile');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 hover:text-blue-600 transition cursor-pointer"
                >
                  <UserIcon className="h-4 w-4" />
                  <span>Hồ Sơ Cá Nhân</span>
                </button>
              </div>

              <div className="border-t border-gray-100 pt-1">
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng Xuất (Sign Out)</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
