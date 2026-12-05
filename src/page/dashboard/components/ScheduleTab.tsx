import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Schedule,
  type Class,
} from '../../../services/academic.service';
import {
  teacherService,
  type RescheduleRequestData,
} from '../../../services/teacher.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { toLocalDateInputValue } from '../../../utils/date';
import {
  Calendar,
  AlertCircle,
  CheckCircle,
  Clock,
  MapPin,
  X,
  LayoutGrid,
  List,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Layers,
  GraduationCap,
  CalendarClock,
  ClipboardCheck,
  BookOpen,
  MessageSquare,
  Filter,
  Video,
  FileText,
  AlertTriangle,
  Ban,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import {
  SearchableSelect,
  type SearchableOption,
} from '../../../components/common/SearchableSelect';

// Khung ca phải khớp CHÍNH XÁC chuỗi shift chuẩn của BE,
// nếu không logic phát hiện trùng phòng/lớp/giảng viên sẽ bỏ sót.
const SHIFT_DEFS = [
  { id: 'ca1', label: 'Sáng (Ca 1: 07:30 - 09:30)', key: 'Ca 1', period: 'Sáng' },
  { id: 'ca2', label: 'Sáng (Ca 2: 09:45 - 11:45)', key: 'Ca 2', period: 'Sáng' },
  { id: 'ca3', label: 'Chiều (Ca 3: 13:00 - 15:00)', key: 'Ca 3', period: 'Chiều' },
  { id: 'ca4', label: 'Chiều (Ca 4: 15:15 - 17:15)', key: 'Ca 4', period: 'Chiều' },
  { id: 'ca5', label: 'Tối (Ca 5: 17:45 - 20:15)', key: 'Ca 5', period: 'Tối' },
];

const DOW_OPTIONS = [
  { val: 1, label: 'Thứ 2' },
  { val: 2, label: 'Thứ 3' },
  { val: 3, label: 'Thứ 4' },
  { val: 4, label: 'Thứ 5' },
  { val: 5, label: 'Thứ 6' },
  { val: 6, label: 'Thứ 7' },
  { val: 0, label: 'Chủ Nhật' },
];

const QUICK_ROOMS = ['A101', 'A102', 'B201', 'B202', 'C301', 'Lab-01', 'Lab-02', 'Hội trường A'];

interface ScheduleTabProps {
  user?: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function ScheduleTab({ user: propUser, onNavigateTab }: ScheduleTabProps = {}) {
  const user = propUser || (() => {
    try {
      const u = localStorage.getItem('user');
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  })();
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';

  const [rawSchedules, setRawSchedules] = useState<Schedule[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [rooms, setRooms] = useState<Array<{ id: string; code: string; name: string; capacity?: number; roomType?: string }>>([]);
  const [rescheduleRequests, setRescheduleRequests] = useState<any[]>([]);
  const [showRescheduleListModal, setShowRescheduleListModal] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewNoteMap, setReviewNoteMap] = useState<Record<string, string>>({});
  const [reviewRoomMap, setReviewRoomMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);
  const [showSuspendModal, setShowSuspendModal] = useState(false);
  const [targetScheduleForSuspend, setTargetScheduleForSuspend] = useState<Schedule | null>(null);
  const [suspensionReasonInput, setSuspensionReasonInput] = useState('');
  const [suspendLoading, setSuspendLoading] = useState(false);

  // Reschedule state
  const [selectedScheduleForReschedule, setSelectedScheduleForReschedule] = useState<Schedule | null>(null);
  const [rescheduleData, setRescheduleData] = useState<RescheduleRequestData>({
    scheduleId: '',
    newDate: toLocalDateInputValue(),
    newShift: 'Sáng (Ca 1: 07:00 - 09:15)',
    newRoom: '',
    reason: '',
  });
  const [rescheduleLoading, setRescheduleLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Filter
  const [adminClassFilter, setAdminClassFilter] = useState<string>('ALL');
  const [includeTentative, setIncludeTentative] = useState<boolean>(false);

  const today = toLocalDateInputValue();

  // Helper calculate end date
  const calculateEndDateFromWeeks = (startDateStr: string, weeks: number) => {
    if (!startDateStr) return '';
    const d = new Date(startDateStr);
    d.setDate(d.getDate() + weeks * 7 - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Form Data for Single Schedule
  const [formData, setFormData] = useState({
    classId: '',
    date: today,
    shift: 'Sáng (Ca 1: 07:00 - 09:15)',
    room: 'A101',
    type: 'OFFLINE' as 'OFFLINE' | 'ONLINE' | 'EXAM',
    sessionType: 'THEORY' as 'THEORY' | 'PRACTICE',
    practiceGroupId: '',
    meetingUrl: '',
  });
  const [submitLoading, setSubmitLoading] = useState(false);

  // Form Data for Bulk Schedule
  const [bulkPreset, setBulkPreset] = useState<'SEMESTER_15W' | 'SUMMER_10W' | 'CUSTOM'>('SEMESTER_15W');
  const [bulkData, setBulkData] = useState({
    classId: '',
    startDate: today,
    endDate: calculateEndDateFromWeeks(today, 15),
    daysOfWeek: [1, 3, 5],
    shift: 'Sáng (Ca 1: 07:00 - 09:15)',
    room: 'A101',
    type: 'OFFLINE' as 'OFFLINE' | 'ONLINE' | 'EXAM',
    sessionType: 'THEORY' as 'THEORY' | 'PRACTICE',
    practiceGroupId: '',
    meetingUrl: '',
  });
  const [bulkLoading, setBulkLoading] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Weekly Grid calculation
  const [weekStart, setWeekStart] = useState<Date>(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(d.setDate(diff));
    mon.setHours(0, 0, 0, 0);
    return mon;
  });

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + i);
      const yyyy = day.getFullYear();
      const mm = String(day.getMonth() + 1).padStart(2, '0');
      const dd = String(day.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const dayLabels = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];
      return {
        date: day,
        dateStr,
        label: dayLabels[i],
        dayMonth: `${dd}/${mm}`,
        isToday: toLocalDateInputValue() === dateStr,
      };
    });
  }, [weekStart]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart, includeTentative, isStudent]);

  const fetchData = async () => {
    try {
      setLoading(true);

      if (isStudent) {
        const scheduleRes = await academicService.getStudentMySchedule();
        const studentSchedules: Schedule[] = (scheduleRes?.data || []).map((s) => ({
          ...s,
          classInfo: s.classInfo || s.class,
          class: s.class || s.classInfo,
          status: s.status || 'ACTIVE',
          type: s.type || 'OFFLINE',
        }));
        setClasses([]);
        setRawSchedules(studentSchedules);
        return;
      }

      const [scheduleRes, classesRes, roomsRes, reschedRes] = await Promise.all([
        academicService.getSchedule({ includeTentative }),
        academicService.getClasses().catch(() => ({ data: [] })),
        academicService.getRooms({ isActive: true }).catch(() => ({ data: [] })),
        isAdmin
          ? academicService.getRescheduleRequests().catch(() => ({ data: [] }))
          : isTeacher
          ? teacherService.getMyRescheduleRequests().catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
      ]);

      const fetchedClasses = classesRes.data || [];
      setClasses(fetchedClasses);

      const rawRooms = (roomsRes as any)?.data?.data ?? (roomsRes as any)?.data ?? [];
      setRooms(Array.isArray(rawRooms) ? rawRooms : []);

      const rawReqs = (reschedRes as any)?.data?.data ?? (reschedRes as any)?.data ?? [];
      setRescheduleRequests(Array.isArray(rawReqs) ? rawReqs : []);

      let fetchedSchedules: Schedule[] = scheduleRes.data || [];

      // Link classInfo if missing from real API classes
      fetchedSchedules = fetchedSchedules.map((s) => {
        const matched = s.classInfo || s.class || fetchedClasses.find((c) => c.id === s.classId);
        return {
          ...s,
          classInfo: matched,
          class: matched,
          status: s.status || 'ACTIVE',
          type: s.type || 'OFFLINE',
        };
      });

      setRawSchedules(fetchedSchedules);
    } catch (err: any) {
      console.error(err);
      setRawSchedules([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải thời khóa biểu. Vui lòng thử lại.'),
      });
    } finally {
      setLoading(false);
    }
  };

  // Conflict Detection Engine
  const checkSingleConflict = useMemo(() => {
    return (
      dateStr: string,
      shift: string,
      classId?: string,
      room?: string,
      excludeScheduleId?: string,
      practiceGroupId?: string
    ) => {
      const activeSchedules = rawSchedules.filter(
        (s) =>
          s.id !== excludeScheduleId &&
          s.status !== 'SUSPENDED' &&
          s.date.startsWith(dateStr)
      );

      // 1. Room conflict
      if (room && room.trim()) {
        const roomClash = activeSchedules.find(
          (s) =>
            s.room.toLowerCase().trim() === room.toLowerCase().trim() &&
            (s.shift.includes(shift) || shift.includes(s.shift))
        );
        if (roomClash) {
          return {
            hasConflict: true,
            type: 'ROOM',
            message: `Phòng ${room} đã được dùng bởi lớp ${roomClash.classInfo?.code || 'khác'}`,
            clash: roomClash,
          };
        }
      }

      // 2. Class conflict (cho phép các nhóm thực hành TH1/TH2 khác nhau của cùng lớp học song song)
      if (classId) {
        const classClash = activeSchedules.find(
          (s) =>
            s.classId === classId &&
            (s.shift.includes(shift) || shift.includes(s.shift)) &&
            (!practiceGroupId || !s.practiceGroupId || s.practiceGroupId === practiceGroupId)
        );
        if (classClash) {
          return {
            hasConflict: true,
            type: 'CLASS',
            message: `Lớp này đã có buổi học vào ${shift}`,
            clash: classClash,
          };
        }

        // 3. Teacher conflict
        const targetClass = classes.find((c) => c.id === classId);
        const teacherId = targetClass?.teacherId || targetClass?.teacher?.id;
        if (teacherId) {
          const teacherClash = activeSchedules.find((s) => {
            const sTeacherId = s.classInfo?.teacherId || s.classInfo?.teacher?.id;
            return (
              sTeacherId === teacherId &&
              (s.shift.includes(shift) || shift.includes(s.shift))
            );
          });
          if (teacherClash) {
            return {
              hasConflict: true,
              type: 'TEACHER',
              message: `Giảng viên phụ trách đã có ca dạy khác vào thời gian này`,
              clash: teacherClash,
            };
          }
        }
      }

      return { hasConflict: false };
    };
  }, [rawSchedules, classes]);

  // Bulk Conflict Analysis: calculates any conflicts for the entire bulk recurrence
  const bulkConflicts = useMemo(() => {
    if (!bulkData.classId || !bulkData.startDate || !bulkData.endDate || bulkData.daysOfWeek.length === 0) {
      return [];
    }

    const start = new Date(bulkData.startDate);
    const end = new Date(bulkData.endDate);
    const conflicts: Array<{ date: string; dow: number; reason: string }> = [];

    const curr = new Date(start);
    while (curr <= end) {
      const dayOfWeek = curr.getDay();
      if (bulkData.daysOfWeek.includes(dayOfWeek)) {
        const yyyy = curr.getFullYear();
        const mm = String(curr.getMonth() + 1).padStart(2, '0');
        const dd = String(curr.getDate()).padStart(2, '0');
        const dStr = `${yyyy}-${mm}-${dd}`;

        const conflictCheck = checkSingleConflict(
          dStr,
          bulkData.shift,
          bulkData.classId,
          bulkData.room,
          undefined,
          bulkData.sessionType === 'PRACTICE' && bulkData.practiceGroupId
            ? bulkData.practiceGroupId
            : undefined
        );

        if (conflictCheck.hasConflict) {
          conflicts.push({
            date: dStr,
            dow: dayOfWeek,
            reason: conflictCheck.message || 'Trùng lịch',
          });
        }
      }
      curr.setDate(curr.getDate() + 1);
    }

    return conflicts;
  }, [bulkData, checkSingleConflict]);

  // Options for Single Schedule form
  const classSelectOptions: SearchableOption[] = useMemo(() => {
    return classes.map((c) => {
      const isUnapproved = Boolean(c.assignmentStatus && c.assignmentStatus !== 'APPROVED');
      return {
        value: c.id,
        label: c.code,
        subLabel: `${c.course?.name || 'Môn học'} - ${c.course?.code || ''}`,
        badge: c.teacher?.fullName ? `GV: ${c.teacher.fullName}` : 'Chưa phân GV',
        disabled: isUnapproved,
        disabledReason: isUnapproved ? 'Lớp chưa được Khoa duyệt' : undefined,
      };
    });
  }, [classes]);

  // Filter schedules based on User Role & Selected Filters (Strictly Real Data)
  const schedules = useMemo(() => {
    if (isTeacher) {
      const teacherId = user?.teacher?.id || user?.id;
      const teacherEmail = user?.email;
      const teacherName = user?.profile?.fullName || user?.fullName || user?.username;

      return rawSchedules.filter((s) => {
        const cls = s.classInfo || s.class;
        if (!cls) return false;
        if (cls.teacherId && (cls.teacherId === teacherId || cls.teacherId === user?.id)) return true;
        if (cls.teacher) {
          if (cls.teacher.id === teacherId || cls.teacher.userId === user?.id) return true;
          if (teacherEmail && (cls.teacher.email === teacherEmail || cls.teacher.user?.email === teacherEmail)) return true;
          if (teacherName && (cls.teacher.fullName === teacherName || cls.teacher.user?.profile?.fullName === teacherName)) return true;
        }
        return false;
      });
    }

    if (isStudent) {
      return rawSchedules;
    }

    if (isAdmin && adminClassFilter !== 'ALL') {
      return rawSchedules.filter((s) => s.classId === adminClassFilter);
    }

    return rawSchedules;
  }, [rawSchedules, isTeacher, isStudent, isAdmin, adminClassFilter, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.classId) {
      alert('Vui lòng chọn Lớp Học Phần!');
      return;
    }

    // Final conflict check
    const conflict = checkSingleConflict(
      formData.date,
      formData.shift,
      formData.classId,
      formData.room,
      undefined,
      formData.sessionType === 'PRACTICE' && formData.practiceGroupId
        ? formData.practiceGroupId
        : undefined
    );
    if (conflict.hasConflict) {
      alert(`Không thể xếp lịch do trùng lịch: ${conflict.message}`);
      return;
    }

    setSubmitLoading(true);
    setMessage(null);
    try {
      const isoDate = new Date(formData.date).toISOString();
      await academicService.createSchedule({
        classId: formData.classId,
        date: isoDate,
        shift: formData.shift,
        room: formData.room,
        type: formData.type,
        sessionType: formData.sessionType,
        practiceGroupId:
          formData.sessionType === 'PRACTICE' && formData.practiceGroupId
            ? formData.practiceGroupId
            : undefined,
        meetingUrl: formData.meetingUrl?.trim() || undefined,
        status: 'ACTIVE',
      });
      setMessage({ type: 'success', text: 'Xếp lịch học thành công!' });
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể xếp lịch' });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkData.classId) {
      alert('Vui lòng chọn Lớp Học Phần!');
      return;
    }
    if (bulkData.daysOfWeek.length === 0) {
      alert('Vui lòng chọn ít nhất một thứ trong tuần!');
      return;
    }

    if (bulkConflicts.length > 0) {
      const confirmProceed = window.confirm(
        `Phát hiện ${bulkConflicts.length} buổi học bị trùng lịch với lịch hiện có. Bạn có muốn bỏ qua các buổi trùng và tiếp tục tạo không?`
      );
      if (!confirmProceed) return;
    }

    setBulkLoading(true);
    setMessage(null);
    try {
      const res = await academicService.bulkCreateSchedule({
        classId: bulkData.classId,
        startDate: bulkData.startDate,
        endDate: bulkData.endDate,
        daysOfWeek: bulkData.daysOfWeek,
        shift: bulkData.shift,
        room: bulkData.room,
        type: bulkData.type,
        sessionType: bulkData.sessionType,
        practiceGroupId:
          bulkData.sessionType === 'PRACTICE' && bulkData.practiceGroupId
            ? bulkData.practiceGroupId
            : undefined,
        meetingUrl: bulkData.meetingUrl?.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text: `Xếp lịch học kỳ thành công! Đã tạo ${res.count ?? ''} buổi học định kỳ cho lớp.`,
      });
      setShowBulkModal(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể xếp lịch học kỳ' });
    } finally {
      setBulkLoading(false);
    }
  };

  const handlePresetChange = (preset: 'SEMESTER_15W' | 'SUMMER_10W' | 'CUSTOM') => {
    setBulkPreset(preset);
    if (preset === 'SEMESTER_15W') {
      setBulkData((prev) => ({
        ...prev,
        endDate: calculateEndDateFromWeeks(prev.startDate, 15),
      }));
    } else if (preset === 'SUMMER_10W') {
      setBulkData((prev) => ({
        ...prev,
        endDate: calculateEndDateFromWeeks(prev.startDate, 10),
      }));
    }
  };

  const handleBulkStartDateChange = (newStartDate: string) => {
    setBulkData((prev) => {
      let newEnd = prev.endDate;
      if (bulkPreset === 'SEMESTER_15W') {
        newEnd = calculateEndDateFromWeeks(newStartDate, 15);
      } else if (bulkPreset === 'SUMMER_10W') {
        newEnd = calculateEndDateFromWeeks(newStartDate, 10);
      }
      return {
        ...prev,
        startDate: newStartDate,
        endDate: newEnd,
      };
    });
  };

  const toggleDayOfWeek = (val: number) => {
    setBulkData((prev) => {
      const exists = prev.daysOfWeek.includes(val);
      return {
        ...prev,
        daysOfWeek: exists ? prev.daysOfWeek.filter((d) => d !== val) : [...prev.daysOfWeek, val].sort(),
      };
    });
  };

  const prevWeek = () => {
    setWeekStart((prev) => new Date(prev.getTime() - 7 * 24 * 60 * 60 * 1000));
  };

  const nextWeek = () => {
    setWeekStart((prev) => new Date(prev.getTime() + 7 * 24 * 60 * 60 * 1000));
  };

  const resetToCurrentWeek = () => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(d.setDate(diff));
    mon.setHours(0, 0, 0, 0);
    setWeekStart(mon);
  };

  const jumpToDate = (targetDateStr: string) => {
    if (!targetDateStr) return;
    const [yyyy, mm, dd] = targetDateStr.split('-').map(Number);
    const selected = new Date(yyyy, mm - 1, dd);
    const day = selected.getDay();
    const diff = selected.getDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(selected.setDate(diff));
    mon.setHours(0, 0, 0, 0);
    setWeekStart(mon);
  };

  const openRescheduleModal = (sched: Schedule) => {
    setSelectedScheduleForReschedule(sched);
    setRescheduleData({
      scheduleId: sched.id,
      newDate: sched.date ? sched.date.split('T')[0] : today,
      newShift: sched.shift || 'Sáng (Ca 1: 07:00 - 09:15)',
      newRoom: sched.room || '',
      reason: '',
    });
    setShowRescheduleModal(true);
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleData.scheduleId) return;
    setRescheduleLoading(true);
    setMessage(null);
    try {
      const res = await teacherService.requestReschedule(rescheduleData);
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          'Gửi yêu cầu dời lịch / báo dạy bù thành công! Chờ Admin phê duyệt.',
      });
      setShowRescheduleModal(false);
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể gửi yêu cầu dời lịch / báo dạy bù.'),
      });
    } finally {
      setRescheduleLoading(false);
    }
  };

  const handleReviewReschedule = async (requestId: string, status: 'APPROVED' | 'REJECTED') => {
    setReviewingId(requestId);
    setMessage(null);
    try {
      const res = await academicService.reviewRescheduleRequest(requestId, {
        status,
        newRoom: reviewRoomMap[requestId]?.trim() || undefined,
        reviewNote: reviewNoteMap[requestId]?.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text:
          res?.message ||
          (status === 'APPROVED'
            ? 'Đã phê duyệt yêu cầu dời lịch / dạy bù!'
            : 'Đã từ chối yêu cầu dời lịch.'),
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xử lý yêu cầu dời lịch.'),
      });
    } finally {
      setReviewingId(null);
    }
  };

  const roomChips = useMemo(() => {
    if (rooms.length > 0) return rooms;
    return QUICK_ROOMS.map((c) => ({ id: c, code: c, name: c }));
  }, [rooms]);

  // Toggle Schedule Suspension (Admin action)
  const handleToggleSuspendClick = (sched: Schedule) => {
    setTargetScheduleForSuspend(sched);
    setSuspensionReasonInput(sched.suspensionReason || 'Nghỉ theo kế hoạch đào tạo');
    setShowSuspendModal(true);
  };

  const handleConfirmSuspension = async () => {
    if (!targetScheduleForSuspend) return;
    setSuspendLoading(true);
    const isCurrentlySuspended = targetScheduleForSuspend.status === 'SUSPENDED';
    const newStatus = isCurrentlySuspended ? 'ACTIVE' : 'SUSPENDED';
    const reason = isCurrentlySuspended ? undefined : suspensionReasonInput.trim();

    try {
      await academicService.updateScheduleStatus(targetScheduleForSuspend.id, {
        status: newStatus,
        suspensionReason: reason,
      });

      setMessage({
        type: 'success',
        text: isCurrentlySuspended
          ? 'Đã khôi phục trạng thái buổi học thành Bình thường.'
          : 'Đã cập nhật buổi học thành trạng thái Tạm ngưng.',
      });
      setShowSuspendModal(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Không thể cập nhật trạng thái buổi học' });
    } finally {
      setSuspendLoading(false);
    }
  };

  const formatDate = (isoString: string) => {
    return new Date(isoString).toLocaleDateString('vi-VN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          isTeacher
            ? 'Thời Khóa Biểu Giảng Dạy (Teaching Schedule)'
            : isStudent
            ? 'Thời Khóa Biểu Học Tập (My Timetable)'
            : 'Quản Lý Thời Khóa Biểu Toàn Trường'
        }
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Time Table' },
        ]}
        actionLabel={
          isAdmin
            ? 'Thêm Lịch Học Đơn'
            : isTeacher
            ? 'Gửi Đơn Dời/Bù Lịch'
            : undefined
        }
        onActionClick={
          isAdmin
            ? () => setShowModal(true)
            : isTeacher
            ? () => {
                if (schedules.length > 0) openRescheduleModal(schedules[0]);
                else setMessage({ type: 'error', text: 'Chưa có buổi dạy nào trong lịch để xin dời.' });
              }
            : undefined
        }
        onRefresh={fetchData}
        extraActions={
          <div className="flex items-center gap-2">
            {(isAdmin || isTeacher) && (
              <Button
                variant="secondary"
                leftIcon={<CalendarClock className="h-4 w-4 text-indigo-600" />}
                onClick={() => setShowRescheduleListModal(true)}
                className="border border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
              >
                <span>Đơn Dời/Bù Lịch</span>
                {rescheduleRequests.filter((r) => r.status === 'PENDING').length > 0 && (
                  <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {rescheduleRequests.filter((r) => r.status === 'PENDING').length}
                  </span>
                )}
              </Button>
            )}
            {isAdmin && (
              <Button
                variant="secondary"
                leftIcon={<Layers className="h-4 w-4 text-purple-600" />}
                onClick={() => setShowBulkModal(true)}
                className="border border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100"
              >
                Xếp Lịch Học Kỳ (Bulk)
              </Button>
            )}
            <div className="flex items-center rounded-lg border border-gray-200 bg-white p-1 shadow-xs">
              <button
                onClick={() => setViewMode('grid')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'grid' ? 'bg-blue-50 text-blue-600' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Dạng Lưới</span>
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'list' ? 'bg-blue-50 text-blue-600' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>Dạng Thẻ</span>
              </button>
            </div>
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
          {message.type === 'success' ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          <p className="text-xs font-medium">{message.text}</p>
          <button onClick={() => setMessage(null)} className="ml-auto text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Admin & Teacher Filter bar */}
      {(isAdmin || isTeacher) && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            {isAdmin && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs font-semibold text-gray-700 w-full sm:w-auto">
                <div className="flex items-center gap-1.5">
                  <Filter className="h-4 w-4 text-gray-400" />
                  <span>Lọc Theo Lớp Học Phần:</span>
                </div>
                <div className="w-full sm:w-72">
                  <SearchableSelect
                    options={[
                      { value: 'ALL', label: '-- Tất cả các lớp học phần --' },
                      ...classSelectOptions,
                    ]}
                    value={adminClassFilter}
                    onChange={setAdminClassFilter}
                    placeholder="Tìm hoặc chọn Lớp Học Phần..."
                    searchPlaceholder="Gõ mã hoặc tên môn..."
                  />
                </div>
              </div>
            )}

            <label
              className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-1.5 text-xs font-semibold text-amber-900 cursor-pointer hover:bg-amber-50 transition select-none"
              title="Bao gồm cả lịch của các lớp đang chờ duyệt hoặc chưa duyệt chính thức (includeTentative=true)"
            >
              <input
                type="checkbox"
                checked={includeTentative}
                onChange={(e) => setIncludeTentative(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
              />
              <span>Hiển thị lịch Dự kiến</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
            {/* Color Legend */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="flex items-center gap-1 text-[11px]">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500 inline-block" /> Trực tiếp
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" /> Trực tuyến
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500 inline-block" /> Lịch thi
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 inline-block" /> Tạm ngưng
              </span>
            </div>
            <span>
              Tổng cộng: <strong>{schedules.length}</strong> ca học
            </span>
          </div>
        </div>
      )}

      {/* Week Navigator for Grid View */}
      {viewMode === 'grid' && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-xl border border-gray-100 shadow-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={prevWeek}
              className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition cursor-pointer"
              title="Tuần trước"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={resetToCurrentWeek}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
            >
              Hôm Nay
            </button>
            <button
              onClick={nextWeek}
              className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition cursor-pointer"
              title="Tuần sau"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {/* Jump to Date Picker */}
            <label className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50/60 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer shadow-2xs">
              <Calendar className="h-3.5 w-3.5 text-blue-600" />
              <span>Chọn ngày</span>
              <input
                type="date"
                onChange={(e) => jumpToDate(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                title="Bấm để chọn ngày và chuyển tới tuần tương ứng"
              />
            </label>
          </div>

          <div className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-600" />
            <span>
              Tuần: {weekDays[0].dayMonth} – {weekDays[6].dayMonth}/{weekDays[6].date.getFullYear()}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-600"></span>
            <span>Hôm nay: {new Date().toLocaleDateString('vi-VN')}</span>
          </div>
        </div>
      )}

      {/* Modal Xếp Lịch Học Đơn */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            {/* Pinned Header */}
            <div className="flex items-center justify-between border-b border-gray-100 p-5 shrink-0 bg-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <CalendarCheck2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Xếp Lịch Học Đơn</h3>
                  <p className="text-xs text-gray-500">Phân công ngày, ca học và phòng cho 1 buổi học</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
              {/* Scrollable Body (clean, no nested scroll) */}
              <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1 [scrollbar-width:thin]">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Lớp Học Phần *</label>
                  <SearchableSelect
                    options={classSelectOptions}
                    value={formData.classId}
                    onChange={(val) => setFormData({ ...formData, classId: val })}
                    placeholder="-- Chọn Lớp Học Phần --"
                    searchPlaceholder="Gõ mã lớp (VD: CS101) hoặc tên môn..."
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Ngày Học *</label>
                    <input
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      type="date"
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Hình Thức Học *</label>
                    <select
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                    >
                      <option value="OFFLINE">Trực tiếp (Tại phòng học)</option>
                      <option value="ONLINE">Trực tuyến (Online qua link)</option>
                      <option value="EXAM">Lịch thi kết thúc học phần</option>
                    </select>
                  </div>
                </div>

                {formData.type !== 'EXAM' && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Phân Loại Buổi Học</label>
                      <select
                        value={formData.sessionType}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            sessionType: e.target.value as 'THEORY' | 'PRACTICE',
                            practiceGroupId: e.target.value === 'THEORY' ? '' : formData.practiceGroupId,
                          })
                        }
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      >
                        <option value="THEORY">Lý thuyết (THEORY)</option>
                        <option value="PRACTICE">Thực hành (PRACTICE)</option>
                      </select>
                    </div>

                    {formData.sessionType === 'PRACTICE' && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-gray-700">Nhóm Thực Hành</label>
                        {(() => {
                          const clsGroups =
                            classes.find((c) => c.id === formData.classId)?.practiceGroups || [];
                          return (
                            <select
                              value={formData.practiceGroupId}
                              onChange={(e) =>
                                setFormData({ ...formData, practiceGroupId: e.target.value })
                              }
                              className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                            >
                              <option value="">-- Tất cả / Chung --</option>
                              {clsGroups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.code} — {g.name}
                                </option>
                              ))}
                            </select>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {/* Ca Học (Shift) - 1-Click Segmented Grid */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                    <span>Ca Học (Shift) *</span>
                    <span className="text-[11px] text-gray-400 font-normal">Bấm chọn 1 ca</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SHIFT_DEFS.map((s) => {
                      const conflict = checkSingleConflict(formData.date, s.label, formData.classId, formData.room);
                      const isSelected = formData.shift === s.label;
                      const isBusy = conflict.hasConflict;

                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={isBusy}
                          onClick={() => setFormData({ ...formData, shift: s.label })}
                          title={isBusy ? conflict.message : undefined}
                          className={`flex flex-col text-left p-2.5 rounded-xl border transition cursor-pointer text-xs ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50/80 text-blue-900 shadow-2xs ring-2 ring-blue-500/20'
                              : isBusy
                              ? 'border-gray-200 bg-gray-100/80 text-gray-400 cursor-not-allowed opacity-50'
                              : 'border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/20 text-gray-800'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="font-bold">{s.key}</span>
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded font-semibold ${
                                isSelected ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {s.period}
                            </span>
                          </div>
                          <span className="text-[11px] text-gray-500 mt-0.5">
                            {s.label.split(':')[1]?.replace(')', '').trim()}
                          </span>
                          {isBusy && (
                            <span className="text-[9px] text-rose-600 font-bold mt-1 truncate">
                              {conflict.type === 'CLASS' ? '⚠️ Lớp có ca' : conflict.type === 'TEACHER' ? '⚠️ GV bận' : '⚠️ Trùng'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Phòng Học - Input với gợi ý nhanh */}
                <div className="space-y-1.5">
                  {(() => {
                    const roomConflict = checkSingleConflict(formData.date, formData.shift, undefined, formData.room);
                    return (
                      <>
                        <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                          <span>Phòng Học *</span>
                          {roomConflict.hasConflict && (
                            <span className="text-[10px] text-rose-600 font-semibold truncate max-w-[260px]">
                              ⚠️ {roomConflict.message}
                            </span>
                          )}
                        </label>
                        <input
                          required
                          value={formData.room}
                          onChange={(e) => setFormData({ ...formData, room: e.target.value })}
                          type="text"
                          placeholder="Nhập mã phòng, VD: A101, B202, Lab-01..."
                          className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none transition ${
                            roomConflict.hasConflict
                              ? 'border-rose-400 bg-rose-50/30 focus:border-rose-500'
                              : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white'
                          }`}
                        />
                        {/* Quick room chips */}
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10px] text-gray-400 font-medium">Gợi ý nhanh:</span>
                          {roomChips.map((roomObj: any) => {
                            const r = roomObj.code;
                            const isRoomSelected = formData.room === r;
                            const rClash = checkSingleConflict(formData.date, formData.shift, undefined, r);
                            return (
                              <button
                                key={roomObj.id || r}
                                type="button"
                                title={roomObj.capacity ? `${roomObj.name} (${roomObj.capacity} chỗ)` : roomObj.name}
                                onClick={() => setFormData({ ...formData, room: r })}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-medium border transition cursor-pointer ${
                                  isRoomSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs font-bold'
                                    : rClash.hasConflict
                                    ? 'bg-gray-100 text-gray-400 border-gray-200 line-through'
                                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
                                }`}
                              >
                                {r}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {formData.type === 'ONLINE' && (
                  <div className="space-y-1.5 animate-in fade-in">
                    <label className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                      <Video className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Đường Dẫn Họp Trực Tuyến (MS Teams / Google Meet)</span>
                    </label>
                    <input
                      type="url"
                      value={formData.meetingUrl}
                      onChange={(e) => setFormData({ ...formData, meetingUrl: e.target.value })}
                      placeholder="https://teams.microsoft.com/l/meetup-join/... hoặc https://meet.google.com/..."
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50/30 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-emerald-500 focus:bg-white"
                    />
                    <p className="text-[11px] text-gray-500">
                      Nếu có sẵn link thì điền, nếu chưa có thì để trống (không tự ý nhập link giả).
                    </p>
                  </div>
                )}
              </div>

              {/* Pinned Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-gray-100 p-4 bg-gray-50/70 shrink-0">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={!formData.classId} isLoading={submitLoading}>
                  Lưu Lịch Học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Xếp Lịch Học Kỳ Định Kỳ (Bulk Schedule) */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            {/* Pinned Header */}
            <div className="flex items-center justify-between border-b border-gray-100 p-5 shrink-0 bg-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Xếp Lịch Học Kỳ (Bulk Schedule)</h3>
                  <p className="text-xs text-purple-700">Tự động sinh toàn bộ lịch học lặp lại theo thứ trong kỳ</p>
                </div>
              </div>
              <button
                onClick={() => setShowBulkModal(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleBulkSubmit} className="flex flex-col flex-1 overflow-hidden">
              {/* Scrollable Body */}
              <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1 [scrollbar-width:thin]">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Lớp Học Phần *</label>
                  <SearchableSelect
                    options={classSelectOptions}
                    value={bulkData.classId}
                    onChange={(val) => setBulkData({ ...bulkData, classId: val })}
                    placeholder="-- Chọn Lớp Học Phần --"
                    searchPlaceholder="Gõ mã hoặc tên môn học..."
                    required
                  />
                </div>

                {/* Academic Duration Presets */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Thời Lượng Học Kỳ / Kế Hoạch Đào Tạo *</label>
                  <select
                    value={bulkPreset}
                    onChange={(e) => handlePresetChange(e.target.value as any)}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white font-medium"
                  >
                    <option value="SEMESTER_15W">Học kỳ chính quy (15 tuần - Mặc định)</option>
                    <option value="SUMMER_10W">Học kỳ phụ / Hè (10 tuần)</option>
                    <option value="CUSTOM">Theo định mức học phần (Tuỳ chỉnh ngày kết thúc)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Ngày Bắt Đầu *</label>
                    <input
                      required
                      value={bulkData.startDate}
                      onChange={(e) => handleBulkStartDateChange(e.target.value)}
                      type="date"
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                      <span>Ngày Kết Thúc *</span>
                      {bulkPreset !== 'CUSTOM' && (
                        <span className="text-[10px] text-purple-700 font-normal">Tự động tính</span>
                      )}
                    </label>
                    <input
                      required
                      value={bulkData.endDate}
                      readOnly={bulkPreset !== 'CUSTOM'}
                      onChange={(e) => setBulkData({ ...bulkData, endDate: e.target.value })}
                      type="date"
                      className={`w-full rounded-lg border px-3.5 py-2 text-xs outline-none ${
                        bulkPreset !== 'CUSTOM'
                          ? 'bg-purple-50/40 border-purple-200 text-purple-900 font-semibold cursor-not-allowed'
                          : 'bg-gray-50/50 border-gray-200 text-gray-800 focus:border-purple-500 focus:bg-white'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Các Thứ Trong Tuần *</label>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {DOW_OPTIONS.map((d) => {
                      const isSelected = bulkData.daysOfWeek.includes(d.val);
                      return (
                        <button
                          key={d.val}
                          type="button"
                          onClick={() => toggleDayOfWeek(d.val)}
                          className={`rounded-lg py-2 px-1 text-center text-xs font-semibold transition cursor-pointer border ${
                            isSelected
                              ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-bold'
                              : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ca Học (Shift) - 1-Click Segmented Grid */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700 flex items-center justify-between">
                    <span>Ca Học (Shift) *</span>
                    <span className="text-[11px] text-gray-400 font-normal">Bấm chọn 1 ca</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SHIFT_DEFS.map((s) => {
                      const isSelected = bulkData.shift === s.label;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setBulkData({ ...bulkData, shift: s.label })}
                          className={`flex flex-col text-left p-2.5 rounded-xl border transition cursor-pointer text-xs ${
                            isSelected
                              ? 'border-purple-600 bg-purple-50/80 text-purple-900 shadow-2xs ring-2 ring-purple-500/20'
                              : 'border-gray-200 bg-white hover:border-purple-300 hover:bg-purple-50/20 text-gray-800'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="font-bold">{s.key}</span>
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded font-semibold ${
                                isSelected ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {s.period}
                            </span>
                          </div>
                          <span className="text-[11px] text-gray-500 mt-0.5">
                            {s.label.split(':')[1]?.replace(')', '').trim()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Phòng Học - Input với gợi ý nhanh */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Phòng Học *</label>
                  <input
                    required
                    value={bulkData.room}
                    onChange={(e) => setBulkData({ ...bulkData, room: e.target.value })}
                    type="text"
                    placeholder="Nhập mã phòng, VD: A101, B202, Lab-01..."
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    <span className="text-[10px] text-gray-400 font-medium">Gợi ý nhanh:</span>
                    {roomChips.map((roomObj: any) => {
                      const r = roomObj.code;
                      const isRoomSelected = bulkData.room === r;
                      return (
                        <button
                          key={roomObj.id || r}
                          type="button"
                          title={roomObj.capacity ? `${roomObj.name} (${roomObj.capacity} chỗ)` : roomObj.name}
                          onClick={() => setBulkData({ ...bulkData, room: r })}
                          className={`rounded-md px-2 py-0.5 text-[10px] font-medium border transition cursor-pointer ${
                            isRoomSelected
                              ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-bold'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300'
                          }`}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Hình Thức Giảng Dạy</label>
                    <select
                      value={bulkData.type}
                      onChange={(e) => setBulkData({ ...bulkData, type: e.target.value as any })}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white"
                    >
                      <option value="OFFLINE">Trực tiếp (Tại trường)</option>
                      <option value="ONLINE">Trực tuyến (Online)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Phân Loại Buổi Học</label>
                    <select
                      value={bulkData.sessionType}
                      onChange={(e) =>
                        setBulkData({
                          ...bulkData,
                          sessionType: e.target.value as 'THEORY' | 'PRACTICE',
                          practiceGroupId: e.target.value === 'THEORY' ? '' : bulkData.practiceGroupId,
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white"
                    >
                      <option value="THEORY">Lý thuyết (THEORY)</option>
                      <option value="PRACTICE">Thực hành (PRACTICE)</option>
                    </select>
                  </div>

                  {bulkData.sessionType === 'PRACTICE' && (
                    <div className="space-y-1.5 col-span-2">
                      <label className="text-xs font-semibold text-gray-700">Nhóm Thực Hành Áp Dụng</label>
                      {(() => {
                        const clsGroups =
                          classes.find((c) => c.id === bulkData.classId)?.practiceGroups || [];
                        return (
                          <select
                            value={bulkData.practiceGroupId}
                            onChange={(e) =>
                              setBulkData({ ...bulkData, practiceGroupId: e.target.value })
                            }
                            className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-purple-500 focus:bg-white"
                          >
                            <option value="">-- Chọn nhóm thực hành (TH1 / TH2) --</option>
                            {clsGroups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.code} — {g.name}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </div>
                  )}

                  {bulkData.type === 'ONLINE' && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-emerald-800">Đường Dẫn Phòng Họp</label>
                      <input
                        type="url"
                        value={bulkData.meetingUrl}
                        onChange={(e) => setBulkData({ ...bulkData, meetingUrl: e.target.value })}
                        placeholder="Link MS Teams / Meet..."
                        className="w-full rounded-lg border border-emerald-300 bg-emerald-50/30 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-emerald-500 focus:bg-white"
                      />
                    </div>
                  )}
                </div>

                {/* Conflict Warnings Warning Box */}
                {bulkConflicts.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/80 text-amber-900 text-xs space-y-2">
                    <div className="flex items-center gap-2 font-bold text-amber-800">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>Cảnh báo xung đột thời gian thực ({bulkConflicts.length} buổi bị trùng):</span>
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-[11px] max-h-28 overflow-y-auto">
                      {bulkConflicts.slice(0, 5).map((c, i) => (
                        <li key={i}>
                          Ngày <strong>{c.date}</strong>: {c.reason}
                        </li>
                      ))}
                      {bulkConflicts.length > 5 && (
                        <li className="font-semibold">Và {bulkConflicts.length - 5} buổi khác bị trùng...</li>
                      )}
                    </ul>
                    <p className="text-[10px] text-amber-700">
                      Gợi ý: Đổi ca học, đổi phòng học hoặc bỏ chọn thứ trong tuần bị trùng.
                    </p>
                  </div>
                )}
              </div>

              {/* Pinned Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-gray-100 p-4 bg-gray-50/70 shrink-0">
                <Button type="button" variant="outline" onClick={() => setShowBulkModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={!bulkData.classId || !bulkData.endDate || bulkData.daysOfWeek.length === 0}
                  isLoading={bulkLoading}
                  className="bg-purple-600 hover:bg-purple-700"
                >
                  Sinh Lịch Học Kỳ Tự Động
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Báo Dời Lịch / Báo Bù (Giảng Viên) */}
      {showRescheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-100 p-4 shrink-0 bg-white">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <CalendarClock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Đơn Báo Dời Lịch / Dạy Bù</h3>
                  <p className="text-[11px] text-gray-500">
                    {selectedScheduleForReschedule
                      ? `Lớp: ${selectedScheduleForReschedule.classInfo?.code || 'Lớp HP'} - Phòng ${selectedScheduleForReschedule.room}`
                      : 'Gửi phòng Đào tạo & Quản trị phê duyệt'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowRescheduleModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRescheduleSubmit} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-4 overflow-y-auto overscroll-contain space-y-3.5 flex-1 [scrollbar-width:thin]">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">Chọn Buổi Dạy Cần Dời *</label>
                  <SearchableSelect
                    options={schedules.map((s) => ({
                      value: s.id,
                      label: `${s.classInfo?.code || 'Lớp'} - ${s.date.split('T')[0]}`,
                      subLabel: `${s.shift} - Phòng ${s.room}`,
                    }))}
                    value={rescheduleData.scheduleId}
                    onChange={(val) => {
                      const sel = schedules.find((s) => s.id === val);
                      if (sel) {
                        setSelectedScheduleForReschedule(sel);
                        setRescheduleData({
                          ...rescheduleData,
                          scheduleId: sel.id,
                          newDate: sel.date ? sel.date.split('T')[0] : today,
                          newShift: sel.shift,
                          newRoom: sel.room,
                        });
                      }
                    }}
                    placeholder="-- Chọn Buổi Dạy --"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700">Ngày Học Mới Đề Xuất *</label>
                    <input
                      type="date"
                      required
                      value={rescheduleData.newDate}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, newDate: e.target.value })}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700">Phòng Học Mới</label>
                    <input
                      type="text"
                      placeholder="VD: B203"
                      value={rescheduleData.newRoom || ''}
                      onChange={(e) => setRescheduleData({ ...rescheduleData, newRoom: e.target.value })}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                    />
                    <div className="flex items-center gap-1 flex-wrap pt-1">
                      {roomChips.slice(0, 8).map((roomObj: any) => (
                        <button
                          key={roomObj.id || roomObj.code}
                          type="button"
                          title={roomObj.capacity ? `${roomObj.name} (${roomObj.capacity} chỗ)` : roomObj.name}
                          onClick={() => setRescheduleData({ ...rescheduleData, newRoom: roomObj.code })}
                          className={`rounded px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                            rescheduleData.newRoom === roomObj.code
                              ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                              : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {roomObj.code}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">Ca Học Mới *</label>
                  <select
                    required
                    value={rescheduleData.newShift}
                    onChange={(e) => setRescheduleData({ ...rescheduleData, newShift: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    {SHIFT_DEFS.map((s) => (
                      <option key={s.id} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-700">Lý Do Xin Dời / Báo Dạy Bù *</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Ví dụ: Giảng viên đi công tác hội nghị chuyên môn, xin dạy bù vào thứ 7..."
                    value={rescheduleData.reason}
                    onChange={(e) => setRescheduleData({ ...rescheduleData, reason: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 p-3 bg-gray-50/70 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowRescheduleModal(false)}>
                  Hủy
                </Button>
                <Button type="submit" size="sm" isLoading={rescheduleLoading} className="bg-indigo-600 hover:bg-indigo-700">
                  Gửi Yêu Cầu Dời Lịch
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tạm Ngưng / Khôi Phục Buổi Học (Admin) */}
      {showSuspendModal && targetScheduleForSuspend && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    targetScheduleForSuspend.status === 'SUSPENDED'
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-rose-50 text-rose-600'
                  }`}
                >
                  {targetScheduleForSuspend.status === 'SUSPENDED' ? (
                    <RotateCcw className="h-4 w-4" />
                  ) : (
                    <Ban className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    {targetScheduleForSuspend.status === 'SUSPENDED'
                      ? 'Khôi Phục Buổi Học'
                      : 'Xác Nhận Tạm Ngưng Buổi Học'}
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Lớp: {targetScheduleForSuspend.classInfo?.code} | Ngày: {targetScheduleForSuspend.date.split('T')[0]}
                  </p>
                </div>
              </div>
              <button onClick={() => setShowSuspendModal(false)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {targetScheduleForSuspend.status !== 'SUSPENDED' ? (
                <>
                  <p className="text-xs text-gray-600">
                    Buổi học sẽ được gắn nhãn banner <strong>Tạm ngưng</strong> trên thời khóa biểu của Giảng viên và Sinh viên.
                  </p>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-700">Lý do tạm ngưng *</label>
                    <input
                      type="text"
                      required
                      value={suspensionReasonInput}
                      onChange={(e) => setSuspensionReasonInput(e.target.value)}
                      placeholder="VD: Giảng viên báo bận đột xuất, Nghỉ lễ..."
                      className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-rose-500 focus:bg-white"
                    />
                  </div>
                </>
              ) : (
                <p className="text-xs text-gray-600">
                  Bạn có chắc chắn muốn khôi phục buổi học này về trạng thái <strong>Bình thường</strong> không?
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowSuspendModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  isLoading={suspendLoading}
                  onClick={handleConfirmSuspension}
                  className={
                    targetScheduleForSuspend.status === 'SUSPENDED'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }
                >
                  {targetScheduleForSuspend.status === 'SUSPENDED' ? 'Khôi Phục Buổi Học' : 'Tạm Ngưng Buổi Này'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Schedule Content */}
      {loading ? (
        <div className="rounded-xl border border-gray-100 bg-white p-12 text-center text-xs text-gray-400">
          <div className="inline-flex items-center gap-2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span>Đang tải thời khóa biểu...</span>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        /* Weekly Matrix Table View */
        <div className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/80 text-gray-600">
                  <th className="w-36 p-3 text-left font-semibold text-gray-500 uppercase tracking-wider text-[11px] border-r border-gray-200">
                    Ca Học
                  </th>
                  {weekDays.map((day) => (
                    <th
                      key={day.dateStr}
                      className={`min-w-[160px] p-3 text-center border-r border-gray-200 last:border-r-0 ${
                        day.isToday ? 'bg-blue-50/60 text-blue-700 font-bold' : 'font-semibold text-gray-700'
                      }`}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-xs uppercase">{day.label}</span>
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full ${
                            day.isToday ? 'bg-blue-600 text-white font-bold' : 'text-gray-500 font-normal'
                          }`}
                        >
                          {day.dayMonth}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {SHIFT_DEFS.map((shift) => (
                  <tr key={shift.id} className="hover:bg-gray-50/40 transition">
                    <td className="p-3 bg-gray-50/50 border-r border-gray-200 text-left align-top">
                      <div className="font-semibold text-gray-800 text-xs">{shift.key}</div>
                      <div className="text-[11px] text-gray-500 mt-0.5">{shift.label.split(':')[1]?.replace(')', '').trim()}</div>
                      <span className="mt-1.5 inline-block text-[10px] px-1.5 py-0.5 rounded bg-gray-200/70 text-gray-600 font-medium">
                        {shift.period}
                      </span>
                    </td>

                    {weekDays.map((day) => {
                      const matched = schedules.filter(
                        (s) =>
                          s.date.startsWith(day.dateStr) &&
                          (s.shift.includes(shift.key) || s.shift === shift.label)
                      );

                      return (
                        <td
                          key={day.dateStr}
                          className={`p-2 border-r border-gray-200 last:border-r-0 align-top min-h-[90px] ${
                            day.isToday ? 'bg-blue-50/15' : ''
                          }`}
                        >
                          {matched.length === 0 ? (
                            <div className="h-full min-h-[75px] rounded-lg border border-dashed border-gray-100/80 flex items-center justify-center text-gray-300 text-[11px] hover:border-gray-300 transition">
                              -
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {matched.map((item) => {
                                const isSuspended = item.status === 'SUSPENDED';
                                const isOnline = item.type === 'ONLINE';
                                const isExam = item.type === 'EXAM';

                                // Color schemes according to user instructions
                                let cardStyle = 'border-blue-200 bg-gradient-to-br from-blue-50/80 to-indigo-50/60 text-blue-900';
                                if (isOnline) {
                                  cardStyle = 'border-emerald-300 bg-gradient-to-br from-emerald-50/90 to-teal-50/70 text-emerald-950';
                                } else if (isExam) {
                                  cardStyle = 'border-amber-300 bg-gradient-to-br from-amber-50/95 to-yellow-50/70 text-amber-950';
                                }
                                if (isSuspended) {
                                  cardStyle = 'border-rose-200 bg-rose-50/40 text-gray-600 opacity-90';
                                }

                                return (
                                  <div
                                    key={item.id}
                                    className={`relative group overflow-hidden rounded-xl border p-2.5 shadow-2xs hover:shadow-sm transition ${cardStyle}`}
                                  >
                                    {/* Suspended Diagonal Corner Ribbon */}
                                    {isSuspended && (
                                      <div className="absolute -top-1 -left-1 w-20 h-20 overflow-hidden pointer-events-none z-10">
                                        <div className="absolute top-[13px] -left-[25px] w-28 -rotate-45 bg-rose-600 text-white font-black text-[9px] py-0.5 shadow-xs text-center tracking-wider uppercase">
                                          Tạm ngưng
                                        </div>
                                      </div>
                                    )}

                                    {/* Card Header */}
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                      <span
                                        className={`font-bold text-xs truncate ${
                                          isSuspended
                                            ? 'text-gray-500 line-through'
                                            : isOnline
                                            ? 'text-emerald-800'
                                            : isExam
                                            ? 'text-amber-800'
                                            : 'text-blue-700'
                                        }`}
                                      >
                                        {item.classInfo?.code || 'Lớp HP'}
                                      </span>
                                      <span className="shrink-0 text-[10px] font-bold bg-white px-1.5 py-0.5 rounded border border-gray-200 shadow-2xs">
                                        {item.room}
                                      </span>
                                    </div>

                                    {/* Subject Title */}
                                    <div className="font-semibold text-xs line-clamp-1">
                                      {item.classInfo?.course?.name || 'Môn học'}
                                    </div>

                                    {/* Format & Schedule Status Badges */}
                                    <div className="flex flex-wrap items-center gap-1 mt-1">
                                      {item.sessionType === 'PRACTICE' ? (
                                        <span className="inline-flex items-center rounded bg-purple-100/90 px-1.5 py-0.5 text-[9px] font-bold text-purple-800 border border-purple-200">
                                          {item.practiceGroup?.code || 'TH'}
                                        </span>
                                      ) : item.sessionType === 'THEORY' ? (
                                        <span className="inline-flex items-center rounded bg-blue-100/90 px-1.5 py-0.5 text-[9px] font-bold text-blue-800 border border-blue-200">
                                          LT
                                        </span>
                                      ) : null}
                                      {(item.scheduleLabel || item.isOfficial !== undefined) && (
                                        <span
                                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold border ${
                                            item.isOfficial !== false && item.scheduleLabel !== 'Dự kiến'
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-amber-50 text-amber-800 border-amber-200'
                                          }`}
                                        >
                                          {item.scheduleLabel || (item.isOfficial ? 'Chính thức' : 'Dự kiến')}
                                        </span>
                                      )}
                                      {isOnline && (
                                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100/90 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 border border-emerald-200">
                                          <Video className="h-2.5 w-2.5" />
                                          <span>Trực tuyến</span>
                                        </span>
                                      )}
                                      {isExam && (
                                        <span className="inline-flex items-center gap-1 rounded bg-amber-100/90 px-1.5 py-0.5 text-[9px] font-bold text-amber-900 border border-amber-200">
                                          <FileText className="h-2.5 w-2.5" />
                                          <span>Lịch thi</span>
                                        </span>
                                      )}
                                    </div>

                                    {/* Teacher Info */}
                                    <div className="flex items-center gap-1 text-[11px] text-gray-500 mt-1 truncate">
                                      <GraduationCap className="h-3 w-3 text-gray-400 shrink-0" />
                                      <span className="truncate">
                                        {item.classInfo?.teacher?.profile?.fullName ||
                                          item.classInfo?.teacher?.fullName ||
                                          item.classInfo?.teacher?.username ||
                                          'Chưa phân công'}
                                      </span>
                                    </div>

                                    {/* Suspension reason display */}
                                    {isSuspended && item.suspensionReason && (
                                      <div className="mt-1.5 text-[10px] font-medium text-rose-700 bg-rose-100/80 px-1.5 py-0.5 rounded border border-rose-200">
                                        Lý do: {item.suspensionReason}
                                      </div>
                                    )}

                                    {/* Online Meeting URL (Only displayed if non-empty real URL exists) */}
                                    {isOnline && item.meetingUrl && !isSuspended && (
                                      <div className="mt-1.5">
                                        <a
                                          href={item.meetingUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 px-2 py-0.5 rounded border border-emerald-300 transition"
                                        >
                                          <ExternalLink className="h-2.5 w-2.5" />
                                          <span>Vào phòng học</span>
                                        </a>
                                      </div>
                                    )}

                                    {/* Actions */}
                                    <div className="mt-2 pt-1.5 border-t border-gray-200/70 flex items-center gap-1">
                                      {isTeacher ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => onNavigateTab?.(`attendance?scheduleId=${item.id}`)}
                                            className="flex-1 rounded border border-teal-200 bg-white py-1 px-1 text-[10px] font-bold text-teal-700 hover:bg-teal-600 hover:text-white transition cursor-pointer flex items-center justify-center gap-1"
                                            title="Điểm danh buổi học này"
                                          >
                                            <ClipboardCheck className="h-3 w-3" />
                                            <span>Điểm Danh</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => openRescheduleModal(item)}
                                            className="rounded border border-indigo-200 bg-white py-1 px-1.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-600 hover:text-white transition cursor-pointer"
                                            title="Báo dời hoặc bù lịch"
                                          >
                                            Dời/Bù
                                          </button>
                                        </>
                                      ) : isStudent ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onNavigateTab?.(item.classId ? `lms?classId=${item.classId}` : 'lms')
                                            }
                                            className="flex-1 rounded border border-purple-200 bg-white py-1 px-1 text-[10px] font-bold text-purple-700 hover:bg-purple-600 hover:text-white transition cursor-pointer flex items-center justify-center gap-1"
                                          >
                                            <BookOpen className="h-3 w-3" />
                                            <span>LMS</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => onNavigateTab?.('teams')}
                                            className="flex-1 rounded border border-blue-200 bg-white py-1 px-1 text-[10px] font-bold text-blue-700 hover:bg-blue-600 hover:text-white transition cursor-pointer flex items-center justify-center gap-1"
                                          >
                                            <MessageSquare className="h-3 w-3" />
                                            <span>Teams</span>
                                          </button>
                                        </>
                                      ) : isAdmin ? (
                                        /* Admin Quick Control: Clear status badge + subtle action button */
                                        <div className="w-full flex items-center justify-between gap-1">
                                          <span
                                            className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                              isSuspended
                                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            }`}
                                          >
                                            <span
                                              className={`h-1.5 w-1.5 rounded-full ${
                                                isSuspended ? 'bg-rose-600' : 'bg-emerald-500'
                                              }`}
                                            />
                                            <span>{isSuspended ? 'Đã tạm ngưng' : 'Hoạt động'}</span>
                                          </span>

                                          <button
                                            type="button"
                                            onClick={() => handleToggleSuspendClick(item)}
                                            className={`rounded px-2 py-0.5 text-[10px] font-medium transition cursor-pointer border ${
                                              isSuspended
                                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white font-bold flex items-center gap-1'
                                                : 'border-gray-200 bg-white text-gray-500 hover:text-rose-700 hover:border-rose-300 hover:bg-rose-50'
                                            }`}
                                            title={isSuspended ? 'Bấm để khôi phục buổi học' : 'Bấm để tạm hoãn buổi học này (Admin)'}
                                          >
                                            {isSuspended ? (
                                              <>
                                                <RotateCcw className="h-2.5 w-2.5" />
                                                <span>Khôi phục</span>
                                              </>
                                            ) : (
                                              'Hoãn ca'
                                            )}
                                          </button>
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : schedules.length === 0 ? (
        <div className="rounded-xl border border-gray-100 bg-white p-12 text-center text-xs text-gray-500">
          Chưa có lịch học nào được xếp cho tài khoản này.
        </div>
      ) : (
        /* List Mode Cards */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {schedules.map((schedule) => {
            const isSuspended = schedule.status === 'SUSPENDED';
            const isOnline = schedule.type === 'ONLINE';
            const isExam = schedule.type === 'EXAM';

            let borderStyle = 'border-gray-100 hover:border-blue-200';
            if (isOnline) borderStyle = 'border-emerald-200 hover:border-emerald-300';
            if (isExam) borderStyle = 'border-amber-200 hover:border-amber-300';
            if (isSuspended) borderStyle = 'border-rose-200 hover:border-rose-300 opacity-90';

            return (
              <div
                key={schedule.id}
                className={`relative group overflow-hidden rounded-xl border bg-white shadow-xs transition hover:shadow-md ${borderStyle}`}
              >
                {/* Suspended Corner Ribbon */}
                {isSuspended && (
                  <div className="absolute -top-1 -left-1 w-20 h-20 overflow-hidden pointer-events-none z-10">
                    <div className="absolute top-[13px] -left-[25px] w-28 -rotate-45 bg-rose-600 text-white font-black text-[9px] py-0.5 shadow-xs text-center tracking-wider uppercase">
                      Tạm ngưng
                    </div>
                  </div>
                )}

                {/* Header card */}
                <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/70 p-4">
                  <div>
                    <h4
                      className={`text-sm font-bold transition ${
                        isSuspended ? 'line-through text-gray-500' : 'text-gray-900 group-hover:text-blue-600'
                      }`}
                    >
                      {schedule.classInfo?.code || 'Lớp Học Phần'}
                    </h4>
                    <p className="text-xs text-gray-500 truncate max-w-[200px]">
                      {schedule.classInfo?.course?.name || 'Môn Học'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {schedule.sessionType === 'PRACTICE' ? (
                      <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800 border border-purple-200">
                        {schedule.practiceGroup?.code || 'Thực hành'}
                      </span>
                    ) : schedule.sessionType === 'THEORY' ? (
                      <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 border border-sky-200">
                        Lý thuyết
                      </span>
                    ) : null}
                    {(schedule.scheduleLabel || schedule.isOfficial !== undefined) && (
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold border ${
                          schedule.isOfficial !== false && schedule.scheduleLabel !== 'Dự kiến'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {schedule.scheduleLabel || (schedule.isOfficial ? 'Chính thức' : 'Dự kiến')}
                      </span>
                    )}
                    {isOnline && (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Online
                      </span>
                    )}
                    {isExam && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        Thi
                      </span>
                    )}
                    <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                      {schedule.classInfo?.semester ? `Kỳ ${schedule.classInfo.semester}` : 'Kỳ 1'}
                    </span>
                  </div>
                </div>

                {/* Body info */}
                <div className="p-4 space-y-2.5 text-xs text-gray-600">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="font-semibold text-gray-900">{formatDate(schedule.date)}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>{schedule.shift}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <MapPin className="h-4 w-4 text-rose-500 shrink-0" />
                    <span className="font-medium">Phòng: {schedule.room}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <GraduationCap className="h-4 w-4 text-purple-600 shrink-0" />
                    <span>
                      GV:{' '}
                      <strong>
                        {schedule.classInfo?.teacher?.profile?.fullName ||
                          schedule.classInfo?.teacher?.fullName ||
                          schedule.classInfo?.teacher?.username ||
                          'Chưa phân công'}
                      </strong>
                    </span>
                  </div>

                  {isSuspended && schedule.suspensionReason && (
                    <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                      <strong>Lý do tạm ngưng:</strong> {schedule.suspensionReason}
                    </div>
                  )}

                  {isOnline && schedule.meetingUrl && !isSuspended && (
                    <div className="pt-1">
                      <a
                        href={schedule.meetingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Vào phòng học trực tuyến</span>
                      </a>
                    </div>
                  )}

                  <div className="pt-2 border-t border-gray-100 flex items-center gap-2">
                    {isTeacher && (
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<ClipboardCheck className="h-4 w-4 text-teal-600" />}
                        onClick={() => onNavigateTab?.(`attendance?scheduleId=${schedule.id}`)}
                        className="w-full"
                      >
                        Điểm Danh Ca Này
                      </Button>
                    )}
                    {isStudent && (
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<BookOpen className="h-4 w-4 text-purple-600" />}
                        onClick={() =>
                          onNavigateTab?.(schedule.classId ? `lms?classId=${schedule.classId}` : 'lms')
                        }
                        className="w-full"
                      >
                        Vào LMS Lớp
                      </Button>
                    )}
                    {isAdmin && (
                      <div className="w-full flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg ${
                            isSuspended
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isSuspended ? 'bg-rose-600' : 'bg-emerald-500'
                            }`}
                          />
                          <span>{isSuspended ? 'Đã tạm ngưng' : 'Đang hoạt động'}</span>
                        </span>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleSuspendClick(schedule)}
                          className={
                            isSuspended
                              ? 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                              : 'text-gray-600 border-gray-200 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50'
                          }
                        >
                          {isSuspended ? 'Khôi Phục Buổi Học' : 'Hoãn Ca Học Này'}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Danh sách Yêu cầu Dời Lịch / Dạy Bù (Teacher & Admin) */}
      {showRescheduleListModal && (isAdmin || isTeacher) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-100 p-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <CalendarClock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    {isAdmin
                      ? 'Duyệt Yêu Cầu Dời Lịch / Báo Dạy Bù'
                      : 'Lịch Sử Đơn Dời Lịch / Dạy Bù Của Tôi'}
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Tổng cộng {rescheduleRequests.length} yêu cầu (
                    {rescheduleRequests.filter((r) => r.status === 'PENDING').length} đang chờ duyệt)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowRescheduleListModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1 bg-gray-50/40">
              {rescheduleRequests.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  Chưa có yêu cầu dời lịch / dạy bù nào.
                </div>
              ) : (
                rescheduleRequests.map((req: any) => {
                  const isPending = req.status === 'PENDING';
                  const isApproved = req.status === 'APPROVED';
                  const clsCode = req.schedule?.class?.code || req.schedule?.classInfo?.code || 'Lớp HP';
                  const origDate = req.schedule?.date ? req.schedule.date.split('T')[0] : '—';
                  const reqDate = req.newDate ? String(req.newDate).split('T')[0] : '—';
                  const teacherName =
                    req.teacher?.user?.profile?.fullName ||
                    req.schedule?.class?.teacher?.user?.profile?.fullName ||
                    'Giảng viên';

                  return (
                    <div
                      key={req.id}
                      className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {clsCode}
                          </span>
                          <span className="text-xs font-semibold text-gray-800">{teacherName}</span>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isApproved
                              ? 'bg-emerald-100 text-emerald-800'
                              : isPending
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {isApproved ? 'Đã duyệt' : isPending ? 'Chờ duyệt' : 'Từ chối'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-600 bg-gray-50 rounded-lg p-2.5">
                        <div>
                          <span className="text-gray-400">Buổi gốc: </span>
                          <strong>
                            {origDate} • {req.schedule?.shift || '—'} • Phòng {req.schedule?.room || '—'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-gray-400">Đề xuất mới: </span>
                          <strong className="text-indigo-700">
                            {reqDate} • {req.newShift} • Phòng {req.newRoom || req.schedule?.room || '—'}
                          </strong>
                        </div>
                      </div>

                      <div className="text-xs text-gray-700">
                        <span className="font-semibold">Lý do:</span> {req.reason}
                      </div>

                      {req.reviewNote && (
                        <div className="text-xs text-gray-500 italic">
                          Ghi chú duyệt: {req.reviewNote}
                        </div>
                      )}

                      {isAdmin && isPending && (
                        <div className="pt-2 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <input
                            type="text"
                            placeholder="Đổi phòng (tùy chọn)"
                            value={reviewRoomMap[req.id] ?? ''}
                            onChange={(e) =>
                              setReviewRoomMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="w-full sm:w-36 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Ghi chú phê duyệt / lý do từ chối..."
                            value={reviewNoteMap[req.id] ?? ''}
                            onChange={(e) =>
                              setReviewNoteMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              size="sm"
                              isLoading={reviewingId === req.id}
                              onClick={() => handleReviewReschedule(req.id, 'APPROVED')}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              Phê Duyệt
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={reviewingId === req.id}
                              onClick={() => handleReviewReschedule(req.id, 'REJECTED')}
                              className="border-rose-200 text-rose-700 hover:bg-rose-50"
                            >
                              Từ Chối
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
