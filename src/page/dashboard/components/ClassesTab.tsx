import React, { useState, useEffect } from 'react';
import { academicService, type Class, type Course, type HomeroomClass, type Major, type Department } from '../../../services/academic.service';
import { teacherService } from '../../../services/teacher.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { useAcademicTerm } from '../../../contexts/AcademicTermContext';
import { LmsConfirmModal } from './lms/LmsFeedback';
import {
  Layers,
  AlertCircle,
  CheckCircle,
  UserPlus,
  Zap,
  X,
  GraduationCap,
  Users,
  Calendar,
  ClipboardCheck,
  BookOpen,
  Search,
  Filter,
  Check,
  GitBranch,
  AlertTriangle,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import DataTable, { type Column, type DataTableFilter } from '../../../components/common/DataTable';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import { getAssignmentStatusMeta, resolveClassDepartment } from '../../../utils/academicHelpers';

interface ClassesTabProps {
  user?: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function ClassesTab({ user, onNavigateTab }: ClassesTabProps = {}) {
  const currentUser = user || (() => {
    try {
      const u = localStorage.getItem('user');
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  })();
  const isAdmin = currentUser?.role === 'ADMIN';
  const isTeacher = currentUser?.role === 'TEACHER';
  const isAcademicLeader =
    isAdmin ||
    ['HEAD_OF_DEPARTMENT', 'DEAN', 'VICE_DEAN'].includes(currentUser?.teacher?.position || '');

  const [classes, setClasses] = useState<Class[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [homerooms, setHomerooms] = useState<HomeroomClass[]>([]);
  const [majors, setMajors] = useState<Major[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // Teacher Filter Mode: 'MY_CLASSES' | 'ALL_CLASSES'
  const [teacherViewMode, setTeacherViewMode] = useState<'MY_CLASSES' | 'ALL_CLASSES'>('MY_CLASSES');
  // Admin Filter By Teacher
  const [adminTeacherFilter, setAdminTeacherFilter] = useState<string>('ALL');

  const [formData, setFormData] = useState({
    code: '',
    courseId: '',
    teacherId: '',
    academicYear: '2026-2027',
    semester: 1,
    maxCapacity: 60,
    minCapacity: 15,
  });
  const [submitLoading, setSubmitLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const { selectedAcademicYear, selectedSemester } = useAcademicTerm();
  const [cancelLowConfirm, setCancelLowConfirm] = useState({ open: false, message: '' });

  // Assign Student Modal
  const [showAssignModal, setShowAssignModal] = useState<string | null>(null);
  const [assignMode, setAssignMode] = useState<'HOMEROOM' | 'MANUAL'>('HOMEROOM');
  const [selectedManualStudentIds, setSelectedManualStudentIds] = useState<string[]>([]);
  const [manualStudentSearch, setManualStudentSearch] = useState('');
  const [selectedHomeroomId, setSelectedHomeroomId] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  // Assign Teacher Modal for single or multiple selected classes
  const [selectedClassForTeacher, setSelectedClassForTeacher] = useState<Class | null>(null);
  const [bulkClassesForTeacher, setBulkClassesForTeacher] = useState<Class[]>([]);
  const [clearBulkSelectionFn, setClearBulkSelectionFn] = useState<(() => void) | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [assignTeacherLoading, setAssignTeacherLoading] = useState(false);
  const [autoAssignTeachersLoading, setAutoAssignTeachersLoading] = useState(false);
  const [initPracticeLoadingId, setInitPracticeLoadingId] = useState<string | null>(null);
  const [autoAssignTeacherReport, setAutoAssignTeacherReport] = useState<{
    message?: string;
    assignedCount: number;
    skippedCount: number;
    assignedClasses: Array<{ classCode?: string; courseName?: string; teacherName?: string }>;
    skippedClasses: Array<{ classCode?: string; courseName?: string; reason?: string }>;
  } | null>(null);

  // Delegate to Department Modal
  const [delegateClassesTarget, setDelegateClassesTarget] = useState<Class[]>([]);
  const [delegateDeptId, setDelegateDeptId] = useState('');
  const [delegateSaving, setDelegateSaving] = useState(false);
  const [clearDelegateSelectionFn, setClearDelegateSelectionFn] = useState<(() => void) | null>(null);

  // Student Roster Modal (Xem danh sách sinh viên hiện có)
  const [selectedClassForRoster, setSelectedClassForRoster] = useState<Class | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterAttendanceMap, setRosterAttendanceMap] = useState<Record<string, string>>({});
  const [rosterApiStudents, setRosterApiStudents] = useState<any[] | null>(null);
  const [rosterCountsByClassId, setRosterCountsByClassId] = useState<Record<string, number>>({});
  const [rosterLoading, setRosterLoading] = useState(false);

  // Auto Assign Modal
  const [showAutoAssign, setShowAutoAssign] = useState(false);
  const [autoAssignData, setAutoAssignData] = useState({
    courseId: '',
    academicYear: '2026-2027',
    semester: 1,
    numberOfClasses: 1,
    teacherId: '',
    autoAssignTeachers: true,
  });
  const [autoAssignLoading, setAutoAssignLoading] = useState(false);
  const [unassignedCount, setUnassignedCount] = useState<number | null>(null);
  const [unassignedStudentIds, setUnassignedStudentIds] = useState<string[]>([]);

  // Auto Assign Filters
  const [filterCohort, setFilterCohort] = useState('');
  const [filterMajorId, setFilterMajorId] = useState('');

  // Đổi bộ lọc/học kỳ/môn thì danh sách SV chưa xếp lớp đã kiểm tra trước đó phải bị huỷ.
  useEffect(() => {
    setUnassignedCount(null);
    setUnassignedStudentIds([]);
  }, [
    filterCohort,
    filterMajorId,
    autoAssignData.courseId,
    autoAssignData.academicYear,
    autoAssignData.semester,
    autoAssignData.numberOfClasses,
  ]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [classesRes, coursesRes, homeroomsRes, majorsRes, teachersRes, studentsRes, deptsRes] = await Promise.all([
        academicService.getClasses().catch(() => ({ data: [] })),
        academicService.getCourses().catch(() => ({ data: [] })),
        academicService.getHomerooms().catch(() => ({ data: [] })),
        academicService.getMajors().catch(() => ({ data: [] })),
        academicService.getTeachers().catch(() => ({ data: [] })),
        academicService.getStudents().catch(() => ({ data: [] })),
        academicService.getDepartments().catch(() => ({ data: [] })),
      ]);
      const classesList = classesRes.data || [];
      const coursesList = coursesRes.data || [];
      const homeroomsList = homeroomsRes.data || [];
      const majorsList = majorsRes.data || [];
      const deptsList = deptsRes.data || [];
      const teachersList: any[] = teachersRes.data || [];
      const studentsList: any[] = Array.isArray((studentsRes as any)?.data)
        ? (studentsRes as any).data
        : Array.isArray((studentsRes as any)?.data?.students)
        ? (studentsRes as any).data.students
        : [];

      const mergedClasses = classesList.map((c) => {
        const teacherObj =
          c.teacher ||
          (c.teacherId
            ? teachersList.find(
                (t: any) =>
                  t.id === c.teacherId ||
                  t.teacherId === c.teacherId ||
                  t.userId === c.teacherId ||
                  t.user?.id === c.teacherId
              )
            : undefined);

        return {
          ...c,
          teacher: teacherObj,
        };
      });

      setClasses(mergedClasses);
      setCourses(coursesList);
      setDepartments(deptsList);
      setHomerooms(homeroomsList);
      setMajors(majorsList);
      setTeachers(teachersList);
      setAllStudents(studentsList);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getTeacherName = (cls: Class) => {
    const t =
      cls.teacher ||
      (cls.teacherId
        ? teachers.find(
            (tch) =>
              tch.id === cls.teacherId ||
              tch.teacherId === cls.teacherId ||
              tch.userId === cls.teacherId ||
              tch.user?.id === cls.teacherId
          )
        : null);
    if (!t) return null;
    return (
      t.user?.profile?.fullName ||
      t.profile?.fullName ||
      t.fullName ||
      t.name ||
      t.user?.username ||
      t.username ||
      t.user?.email ||
      t.email ||
      t.teacherCode ||
      'Giảng viên'
    );
  };

  const formatTeacherLabel = (t: any) => {
    const name =
      t.user?.profile?.fullName ||
      t.profile?.fullName ||
      t.fullName ||
      t.name ||
      t.user?.username ||
      t.username ||
      t.email ||
      'Giảng viên';
    const code = t.teacherCode ? ` [${t.teacherCode}]` : '';
    const deptName =
      typeof t.department === 'string'
        ? t.department
        : t.department?.name || t.department?.code || '';
    const dept = deptName ? ` - ${deptName}` : '';
    return `${name}${code}${dept}`;
  };

  // Determine if a class is taught by the logged-in teacher
  const isMyClass = (cls: Class) => {
    if (!currentUser) return false;
    const currentUserId = currentUser.id || currentUser.userId;
    const currentTeacherId = currentUser.teacher?.id || currentUserId;
    const currentEmail = currentUser.email;
    const currentFullName = currentUser.profile?.fullName || currentUser.fullName || currentUser.username;

    // Check teacher ID match
    if (cls.teacherId && (cls.teacherId === currentTeacherId || cls.teacherId === currentUserId)) return true;
    if (cls.teacher) {
      if (cls.teacher.id === currentTeacherId || cls.teacher.id === currentUserId) return true;
      if (cls.teacher.userId === currentUserId || cls.teacher.userId === currentTeacherId) return true;
      if (cls.teacher.user?.id === currentUserId) return true;
      if (currentEmail && (cls.teacher.email === currentEmail || cls.teacher.user?.email === currentEmail)) return true;
      if (currentFullName && (cls.teacher.fullName === currentFullName || cls.teacher.name === currentFullName || cls.teacher.user?.profile?.fullName === currentFullName)) return true;
    }

    return false;
  };

  const mapStudentStatusLabel = (rawStatus?: string) => {
    const code = (rawStatus || '').toUpperCase();
    if (code === 'ACTIVE') return 'Đang theo học';
    if (code === 'SUSPENDED') return 'Bảo lưu / Tạm ngưng';
    if (code === 'DROPPED') return 'Thôi học';
    if (code === 'GRADUATED') return 'Đã tốt nghiệp';
    return rawStatus || 'Chưa rõ';
  };

  // Get enrolled students list for a class (strictly from real DB / enrollment state, no fabricated fallback)
  const getClassStudents = (cls: Class, extraRoster?: any[] | null, attendanceLookup?: Record<string, string>) => {
    const rawSource = Array.isArray(extraRoster) && extraRoster.length > 0
      ? extraRoster
      : Array.isArray(cls.students)
      ? cls.students
      : [];

    const list: any[] = rawSource.map((item: any, i: number) => {
      const s = item.student || item;
      const dirMatch = allStudents.find(
        (d: any) =>
          (s.id && d.id === s.id) ||
          (s.studentCode && d.studentCode === s.studentCode)
      );
      const hrId = s.homeroomClassId || dirMatch?.homeroomClassId;
      const hrMatch = hrId ? homerooms.find((h) => h.id === hrId) : undefined;
      const homeroomCode =
        s.homeroomClass?.code ||
        s.homeroomClass?.name ||
        s.homeroom?.code ||
        dirMatch?.homeroomClass?.code ||
        dirMatch?.homeroomClass?.name ||
        dirMatch?.homeroomClassName ||
        hrMatch?.code ||
        hrMatch?.name ||
        'Chưa xếp lớp';

      const rawStatus = s.status || s.user?.status || dirMatch?.status || dirMatch?.user?.status;
      const realRate =
        item.attendanceRate ||
        s.attendanceRate ||
        (s.id && attendanceLookup?.[s.id]) ||
        null;

      return {
        id: s.id || `st-${cls.id}-${i}`,
        studentCode: s.studentCode || s.code || dirMatch?.studentCode || '—',
        fullName:
          s.user?.profile?.fullName ||
          s.profile?.fullName ||
          s.fullName ||
          s.name ||
          s.username ||
          dirMatch?.user?.profile?.fullName ||
          dirMatch?.fullName ||
          'Chưa cập nhật',
        email: s.user?.email || s.email || dirMatch?.user?.email || dirMatch?.email || '—',
        homeroom: homeroomCode,
        status: mapStudentStatusLabel(rawStatus),
        attendanceRate: realRate,
      };
    });

    return list;
  };

  const openRosterModal = async (cls: Class) => {
    setSelectedClassForRoster(cls);
    setRosterSearch('');
    setRosterApiStudents(null);
    setRosterAttendanceMap({});
    setRosterLoading(true);
    try {
      const [rosterRes, warningRes] = await Promise.all([
        teacherService.getClassRoster(cls.id).catch(() => null),
        teacherService.getAbsenceWarnings(cls.id).catch(() => null),
      ]);
      const rosterData = (rosterRes as any)?.data?.data || (rosterRes as any)?.data;
      if (Array.isArray(rosterData)) {
        setRosterApiStudents(rosterData);
        setRosterCountsByClassId((prev) => ({ ...prev, [cls.id]: rosterData.length }));
      } else if (Array.isArray(rosterData?.students)) {
        setRosterApiStudents(rosterData.students);
        setRosterCountsByClassId((prev) => ({ ...prev, [cls.id]: rosterData.students.length }));
      }

      const warnData = (warningRes as any)?.data?.data || (warningRes as any)?.data;
      const warnList = Array.isArray(warnData) ? warnData : warnData?.students || [];
      if (Array.isArray(warnList) && warnList.length > 0) {
        const rateMap: Record<string, string> = {};
        warnList.forEach((w: any) => {
          const sid = w.studentId || w.id;
          if (sid && (w.attendanceRate !== undefined || w.presentRate !== undefined)) {
            const val = w.attendanceRate ?? w.presentRate;
            rateMap[sid] = typeof val === 'number' ? `${val}%` : String(val);
          }
        });
        setRosterAttendanceMap(rateMap);
      }
    } finally {
      setRosterLoading(false);
    }
  };

  const getStudentCount = (cls: Class) => {
    const raw = cls as any;
    const students = getClassStudents(cls);
    const countFromApi = Math.max(
      typeof cls._count?.students === 'number' ? cls._count.students : 0,
      typeof raw._count?.enrollments === 'number' ? raw._count.enrollments : 0,
      typeof raw._count?.classStudents === 'number' ? raw._count.classStudents : 0,
      typeof raw.enrolledCount === 'number' ? raw.enrolledCount : 0,
      typeof raw.studentCount === 'number' ? raw.studentCount : 0,
      typeof raw.currentCapacity === 'number' ? raw.currentCapacity : 0,
      typeof raw.currentStudents === 'number' ? raw.currentStudents : 0
    );
    const cachedRosterCount = rosterCountsByClassId[cls.id] || 0;
    return Math.max(students.length, cls.students?.length || 0, countFromApi, cachedRosterCount);
  };

  const handleInitPracticeGroups = async (cls: Class) => {
    const existingCount = cls.practiceGroups?.length || 0;
    const confirmMsg =
      existingCount > 0
        ? `Lớp ${cls.code} đã có ${existingCount} nhóm thực hành. Bạn có muốn khởi tạo / đồng bộ lại 2 nhóm TH1 & TH2 mặc định không?`
        : `Khởi tạo 2 nhóm thực hành (TH1 & TH2) và chia đôi sĩ số cho lớp ${cls.code}?`;
    if (!window.confirm(confirmMsg)) return;

    setInitPracticeLoadingId(cls.id);
    setMessage(null);
    try {
      const res = await academicService.initPracticeGroups(cls.id);
      setMessage({
        type: 'success',
        text: res?.message || `Đã khởi tạo nhóm thực hành TH1 / TH2 cho lớp ${cls.code}!`,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể khởi tạo nhóm thực hành cho lớp ${cls.code}.`),
      });
    } finally {
      setInitPracticeLoadingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);
    setMessage(null);
    try {
      await academicService.createClass({
        ...formData,
        maxCapacity: Number(formData.maxCapacity || 60),
        minCapacity: Number(formData.minCapacity || 15),
        teacherId: formData.teacherId || undefined,
      });
      setMessage({ type: 'success', text: 'Tạo Lớp Học Phần thành công!' });
      setFormData({
        code: '',
        courseId: '',
        teacherId: '',
        academicYear: '2026-2027',
        semester: 1,
        maxCapacity: 60,
        minCapacity: 15,
      });
      setShowForm(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể tạo Lớp Học Phần' });
    } finally {
      setSubmitLoading(false);
    }
  };

  // Assign Lecturer to a single course class or multiple selected classes
  const handleAssignTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetList =
      bulkClassesForTeacher.length > 0
        ? bulkClassesForTeacher
        : selectedClassForTeacher
        ? [selectedClassForTeacher]
        : [];
    if (targetList.length === 0 || !selectedTeacherId) return;

    const hasApproved = targetList.some((c) => c.assignmentStatus === 'APPROVED');
    if (
      hasApproved &&
      !window.confirm(
        'Trong danh sách có lớp đã được Khoa PHÊ DUYỆT (APPROVED). Bạn có chắc chắn muốn cưỡng chế thay đổi giảng viên không?'
      )
    ) {
      return;
    }

    setAssignTeacherLoading(true);
    setMessage(null);
    try {
      await Promise.all(
        targetList.map((cls) =>
          academicService.updateClassTeacher(
            cls.id,
            selectedTeacherId,
            cls.assignmentStatus === 'APPROVED'
          )
        )
      );
      setMessage({
        type: 'success',
        text:
          targetList.length === 1
            ? `Đã phân công Giảng viên cho lớp ${targetList[0].code} thành công!`
            : `Đã phân công Giảng viên cho ${targetList.length} lớp học phần thành công!`,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text:
          err?.response?.data?.message ||
          'Lỗi khi phân công giảng viên. Vui lòng thử lại.',
      });
    } finally {
      // Không cập nhật lạc quan ở finally: chỉ fetchData() sau khi API thành công mới phản ánh đúng.
      setAssignTeacherLoading(false);
      setSelectedClassForTeacher(null);
      setBulkClassesForTeacher([]);
      if (clearBulkSelectionFn) {
        clearBulkSelectionFn();
        setClearBulkSelectionFn(null);
      }
    }
  };

  // 1-Click Auto Assign Teachers to All Course Classes with detailed report
  const handleAutoAssignTeachers = async () => {
    if (teachers.length === 0) {
      alert('Không có giảng viên nào trong hệ thống để phân bổ!');
      return;
    }

    setAutoAssignTeachersLoading(true);
    setMessage(null);

    try {
      const res = await academicService.autoAssignTeachersToAllClasses();
      const payload = res?.data || {};
      const assignedList = Array.isArray(payload.assignedClasses) ? payload.assignedClasses : [];
      const failedList = Array.isArray(payload.failedClasses) ? payload.failedClasses : [];

      const assignedCount =
        payload.assignedCount ?? payload.updatedCount ?? assignedList.length;
      const skippedCount =
        payload.unassignedCount ?? failedList.length;

      setAutoAssignTeacherReport({
        message: res?.message || 'Hoàn tất phân bổ giảng viên tự động.',
        assignedCount,
        skippedCount,
        assignedClasses: assignedList,
        skippedClasses: failedList,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể chạy phân công tự động từ máy chủ.',
      });
    } finally {
      setAutoAssignTeachersLoading(false);
    }
  };

  const openDelegateModal = (targetClasses: Class[], clearFn?: () => void) => {
    const firstDept = targetClasses[0]
      ? resolveClassDepartment(targetClasses[0], departments, courses)
      : undefined;
    setDelegateClassesTarget(targetClasses);
    setDelegateDeptId(firstDept?.id || '');
    setClearDelegateSelectionFn(() => clearFn || null);
  };

  const handleConfirmDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (delegateClassesTarget.length === 0 || !delegateDeptId) return;
    setDelegateSaving(true);
    setMessage(null);
    const ids = delegateClassesTarget.map((c) => c.id);
    try {
      const res = await academicService.assignClassesToDepartment(ids, delegateDeptId);
      setMessage({
        type: 'success',
        text:
          res.data?.message ||
          res.message ||
          `Đã chuyển ${ids.length} lớp học phần về Bộ môn để Trưởng Bộ môn phân công giảng viên!`,
      });
      setDelegateClassesTarget([]);
      if (clearDelegateSelectionFn) {
        clearDelegateSelectionFn();
        setClearDelegateSelectionFn(null);
      }
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể giao lớp về Bộ môn.',
      });
    } finally {
      setDelegateSaving(false);
    }
  };

  const handleCancelLowEnrollment = async () => {
    setMessage(null);
    try {
      // Bước 1: chạy dry-run theo đúng học kỳ đang chọn để biết trước số lớp bị ảnh hưởng.
      const preview = await academicService.cancelLowEnrollmentClasses({
        academicYear: selectedAcademicYear,
        semester: selectedSemester,
        dryRun: true,
      });
      const previewData: any = (preview as any)?.data ?? preview;
      const count = Number(
        previewData?.cancelledClassesCount ?? previewData?.count ?? previewData?.total ?? 0
      );
      if (count <= 0) {
        setMessage({
          type: 'success',
          text: `Không có lớp nào dưới sĩ số tối thiểu trong ${selectedAcademicYear} HK${selectedSemester}.`,
        });
        return;
      }
      setCancelLowConfirm({
        open: true,
        message: `Có ${count} lớp học phần dưới sĩ số tối thiểu trong ${selectedAcademicYear} HK${selectedSemester}. Hủy các lớp này? Thao tác không thể hoàn tác.`,
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể kiểm tra lớp thiếu sĩ số.',
      });
    }
  };

  const handleConfirmCancelLowEnrollment = async () => {
    setCancelLowConfirm({ open: false, message: '' });
    setMessage(null);
    try {
      const res = await academicService.cancelLowEnrollmentClasses({
        academicYear: selectedAcademicYear,
        semester: selectedSemester,
      });
      setMessage({
        type: 'success',
        text: res?.message || 'Đã xử lý hủy các lớp không đủ sĩ số tối thiểu!',
      });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể hủy lớp thiếu sĩ số.',
      });
    }
  };

  const resetAssignModalState = () => {
    setAssignMode('HOMEROOM');
    setSelectedManualStudentIds([]);
    setManualStudentSearch('');
    setSelectedHomeroomId('');
  };

  const openAssignModal = (classId: string) => {
    resetAssignModalState();
    setShowAssignModal(classId);
  };

  const closeAssignModal = () => {
    resetAssignModalState();
    setShowAssignModal(null);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showAssignModal) return;

    setAssignLoading(true);
    setMessage(null);
    try {
      if (assignMode === 'MANUAL') {
        if (selectedManualStudentIds.length === 0) {
          setMessage({ type: 'error', text: 'Vui lòng chọn ít nhất 1 sinh viên.' });
          setAssignLoading(false);
          return;
        }
        await academicService.assignStudentsToClass(showAssignModal, selectedManualStudentIds);
        setMessage({
          type: 'success',
          text: `Đã gán ${selectedManualStudentIds.length} sinh viên vào lớp học phần!`,
        });
      } else {
        await academicService.assignHomeroomToClass(showAssignModal, selectedHomeroomId);
        setMessage({ type: 'success', text: 'Đã gán toàn bộ sinh viên lớp hành chính vào lớp học phần!' });
      }
      setShowAssignModal(null);
      setSelectedManualStudentIds([]);
      setManualStudentSearch('');
      setSelectedHomeroomId('');
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể gán sinh viên' });
    } finally {
      setAssignLoading(false);
    }
  };

  const checkUnassigned = async () => {
    if (!filterCohort && !filterMajorId && !autoAssignData.courseId) return;
    try {
      const res = await academicService.getUnassignedStudents({
        cohort: filterCohort || undefined,
        majorId: filterMajorId || undefined,
        courseId: autoAssignData.courseId || undefined,
      });
      const students = res.data || [];
      setUnassignedCount(students.length);
      setUnassignedStudentIds(students.map((s) => s.id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleAutoAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unassignedCount === 0 || unassignedCount === null) {
      alert('Không có sinh viên hợp lệ để chia lớp!');
      return;
    }

    setAutoAssignLoading(true);
    setMessage(null);
    try {
      await academicService.autoAssignClasses({
        courseId: autoAssignData.courseId,
        academicYear: autoAssignData.academicYear,
        semester: autoAssignData.semester,
        numberOfClasses: autoAssignData.numberOfClasses,
        studentIds: unassignedStudentIds,
        teacherId: autoAssignData.teacherId || undefined,
      });

      if (autoAssignData.autoAssignTeachers && teachers.length > 0) {
        try {
          await academicService.autoAssignTeachersToAllClasses();
        } catch {}
      }

      setMessage({
        type: 'success',
        text: `Đã tự động rải đều ${unassignedCount} sinh viên và gắn Giảng viên vào ${autoAssignData.numberOfClasses} lớp học phần mới!`,
      });
      setShowAutoAssign(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể chia lớp học phần tự động' });
    } finally {
      setAutoAssignLoading(false);
    }
  };

  // Filter classes according to role and view mode
  const displayedClasses = React.useMemo(() => {
    if (isTeacher) {
      if (teacherViewMode === 'MY_CLASSES') {
        return classes.filter(isMyClass);
      }
      return classes;
    }

    if (isAdmin) {
      if (adminTeacherFilter === 'ALL') return classes;
      if (adminTeacherFilter === 'UNASSIGNED') {
        return classes.filter((c) => !c.teacherId && !c.teacher);
      }
      return classes.filter(
        (c) =>
          c.teacherId === adminTeacherFilter ||
          c.teacher?.id === adminTeacherFilter ||
          c.teacher?.userId === adminTeacherFilter
      );
    }

    return classes;
  }, [classes, isTeacher, teacherViewMode, isAdmin, adminTeacherFilter]);

  const myClassesCount = React.useMemo(() => {
    return classes.filter(isMyClass).length;
  }, [classes]);

  const columns: Column<Class>[] = [
    {
      key: 'code',
      header: 'Mã Lớp Học Phần',
      sortable: true,
      sortValue: (row) => row.code || '',
      searchValue: (row) => row.code || '',
      render: (row) => (
        <button
          type="button"
          onClick={() => openRosterModal(row)}
          className="font-semibold text-blue-600 hover:underline cursor-pointer flex items-center gap-1 text-left"
          title="Bấm để xem danh sách sinh viên của lớp"
        >
          <span>{row.code}</span>
        </button>
      ),
    },
    {
      key: 'course',
      header: 'Môn Học',
      sortable: true,
      sortValue: (row) => `${row.course?.code || ''} ${row.course?.name || ''}`.trim(),
      searchValue: (row) => `${row.course?.code || ''} ${row.course?.name || ''}`,
      render: (row) => (
        <div>
          <div className="font-semibold text-gray-900">
            {row.course?.code}
            {row.course?.credits !== undefined && (
              <span className="ml-1.5 text-[11px] font-medium text-gray-500">
                ({row.course.credits} TC)
              </span>
            )}
          </div>
          <div className="text-xs text-gray-500">{row.course?.name}</div>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Bộ Môn Phụ Trách',
      sortable: true,
      sortValue: (row) => resolveClassDepartment(row, departments, courses)?.name || '',
      searchValue: (row) => resolveClassDepartment(row, departments, courses)?.name || '',
      render: (row) => {
        const dept = resolveClassDepartment(row, departments, courses);
        return dept ? (
          <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 border border-indigo-100">
            <GitBranch className="h-3 w-3 text-indigo-500" />
            <span>{dept.name}</span>
          </span>
        ) : (
          <span className="text-[11px] text-gray-400 italic">Chưa gắn Bộ môn</span>
        );
      },
    },
    {
      key: 'teacher',
      header: 'Giảng Viên Phụ Trách',
      sortable: true,
      sortValue: (row) => getTeacherName(row) || '',
      searchValue: (row) => getTeacherName(row) || 'Chưa phân công',
      render: (row) => {
        const teacherName = getTeacherName(row);
        const isMine = isTeacher && isMyClass(row);
        return (
          <div className="flex items-center gap-1.5">
            {teacherName ? (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium border ${
                  isMine
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold'
                    : 'bg-purple-50 text-purple-800 border-purple-100'
                }`}
              >
                <GraduationCap className={`h-3 w-3 ${isMine ? 'text-emerald-600' : 'text-purple-600'}`} />
                <span>{teacherName}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                <AlertCircle className="h-3 w-3 text-amber-500" />
                <span>Chưa phân công</span>
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'academicYear',
      header: 'Năm Học',
      sortable: true,
      sortValue: (row) => row.academicYear || '',
      render: (row) => <span className="text-gray-700">{row.academicYear}</span>,
    },
    {
      key: 'semester',
      header: 'Học Kỳ',
      sortable: true,
      sortValue: (row) => Number(row.semester || 0),
      render: (row) => (
        <span className="inline-flex items-center rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
          Kỳ {row.semester}
        </span>
      ),
    },
    {
      key: 'students',
      header: 'Số Lượng SV',
      sortable: true,
      sortValue: (row) => getStudentCount(row),
      render: (row) => (
        <button
          type="button"
          onClick={() => openRosterModal(row)}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
          title="Bấm để xem danh sách sinh viên hiện có"
        >
          <Users className="h-3 w-3 text-emerald-600" />
          <span>{getStudentCount(row)} SV</span>
        </button>
      ),
    },
    ...(isAcademicLeader
      ? [
          {
            key: 'assignmentStatus',
            header: 'Trạng Thái Phân Công',
            sortable: true,
            sortValue: (row: Class) =>
              row.assignmentStatus || (row.teacherId || row.teacher ? 'DRAFT' : 'UNASSIGNED'),
            render: (row: Class) => {
              const meta = getAssignmentStatusMeta(
                row.assignmentStatus,
                Boolean(row.teacherId || row.teacher)
              );
              return (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                  <span>{meta.label}</span>
                </span>
              );
            },
          },
        ]
      : []),
    {
      key: 'enroll',
      header: isTeacher ? 'Tác Vụ Giảng Dạy' : 'Quản Trị Lớp Học Phần',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          {isTeacher ? (
            <>
              <button
                type="button"
                onClick={() => onNavigateTab?.('attendance')}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-100 transition cursor-pointer"
                title="Điểm danh và ghi sổ đầu bài cho lớp này"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>Điểm Danh</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('schedule')}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                title="Xem thời khóa biểu lịch dạy"
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>TKB</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.(`lms?classId=${row.id}`)}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-xs font-medium text-purple-700 hover:bg-purple-100 transition cursor-pointer"
                title="Mở khóa học LMS"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>LMS</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openDelegateModal([row])}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                title="Giao lớp về Bộ môn để Trưởng Bộ môn phân công giảng viên"
              >
                <GitBranch className="h-3.5 w-3.5" />
                <span>Giao Bộ môn</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBulkClassesForTeacher([]);
                  setSelectedClassForTeacher(row);
                  setSelectedTeacherId(row.teacherId || row.teacher?.id || '');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50/70 px-2 py-1 text-xs font-medium text-purple-700 hover:bg-purple-100 transition cursor-pointer"
                title="Phân công hoặc thay đổi giảng viên"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                <span>{getTeacherName(row) ? 'Đổi GV' : 'Phân GV'}</span>
              </button>
              <button
                type="button"
                onClick={() => openAssignModal(row.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 hover:border-blue-200 transition cursor-pointer"
                title="Gán sinh viên hoặc lớp sinh hoạt vào lớp học phần"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Gán SV</span>
              </button>
              <button
                type="button"
                disabled={initPracticeLoadingId === row.id}
                onClick={() => handleInitPracticeGroups(row)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100 transition disabled:opacity-50 cursor-pointer"
                title="Khởi tạo / đồng bộ 2 nhóm thực hành TH1 & TH2"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>
                  {initPracticeLoadingId === row.id
                    ? 'Đang tách...'
                    : row.practiceGroups && row.practiceGroups.length > 0
                    ? `TH (${row.practiceGroups.length})`
                    : 'Tách TH'}
                </span>
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const tableFilters: DataTableFilter<Class>[] = React.useMemo(() => {
    const academicYears = Array.from(new Set(classes.map((c) => c.academicYear).filter(Boolean)));
    const list: DataTableFilter<Class>[] = [
      {
        key: 'courseId',
        label: 'Môn Học',
        options: courses.map((crs) => ({ value: crs.id, label: `${crs.code} - ${crs.name}` })),
        match: (row, val) => row.courseId === val || row.course?.id === val,
      },
      {
        key: 'semester',
        label: 'Học Kỳ',
        options: [
          { value: '1', label: 'Học Kỳ 1' },
          { value: '2', label: 'Học Kỳ 2' },
          { value: '3', label: 'Học Kỳ Hè' },
        ],
        match: (row, val) => String(row.semester) === val,
      },
      {
        key: 'academicYear',
        label: 'Năm Học',
        options: academicYears.map((y) => ({ value: y, label: y })),
        match: (row, val) => row.academicYear === val,
      },
      ...(isAcademicLeader
        ? [
            {
              key: 'assignmentStatus',
              label: 'Trạng Thái Phân Công',
              options: [
                { value: 'UNASSIGNED', label: 'Chưa giao' },
                { value: 'DRAFT', label: 'BM đang xếp' },
                { value: 'PENDING_DEAN', label: 'Chờ Khoa duyệt' },
                { value: 'APPROVED', label: 'Đã duyệt' },
                { value: 'REJECTED', label: 'Yêu cầu sửa' },
              ],
              match: (row: Class, val: string) => {
                const eff = row.assignmentStatus || (row.teacherId || row.teacher ? 'DRAFT' : 'UNASSIGNED');
                return eff === val;
              },
            },
          ]
        : []),
    ];
    if (departments.length > 0) {
      list.unshift({
        key: 'departmentId',
        label: 'Bộ Môn Phụ Trách',
        options: departments.map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` })),
        match: (row, val) => resolveClassDepartment(row, departments, courses)?.id === val,
      });
    }
    return list;
  }, [classes, courses, departments, isAcademicLeader]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={isTeacher ? 'Lớp Học Phần & Quản Lý Giảng Dạy' : 'Quản Lý Lớp Học Phần (Course Classes)'}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Classes' },
        ]}
        actionLabel={isAdmin ? 'Mở Lớp Học Phần' : undefined}
        onActionClick={isAdmin ? () => setShowForm(true) : undefined}
        onRefresh={fetchData}
        extraActions={
          isAdmin ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                leftIcon={<AlertCircle className="h-4 w-4 text-rose-600" />}
                onClick={handleCancelLowEnrollment}
                className="border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100"
              >
                Hủy Lớp Thiếu Sĩ Số
              </Button>
              <Button
                variant="secondary"
                leftIcon={<GraduationCap className="h-4 w-4 text-purple-600" />}
                onClick={handleAutoAssignTeachers}
                isLoading={autoAssignTeachersLoading}
                className="border border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100"
              >
                Phân Bổ Giảng Viên Tự Động
              </Button>
              <Button
                variant="secondary"
                leftIcon={<Zap className="h-4 w-4 text-blue-600" />}
                onClick={() => setShowAutoAssign(true)}
                className="border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100"
              >
                Tự Động Rải Lớp (Auto-Assign)
              </Button>
            </div>
          ) : undefined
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

      {/* Role Navigation Bar & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-gray-100 shadow-xs">
        {isTeacher ? (
          /* Teacher Tab Switch */
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTeacherViewMode('MY_CLASSES')}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                teacherViewMode === 'MY_CLASSES'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Lớp Tôi Phụ Trách ({myClassesCount})</span>
            </button>
            <button
              onClick={() => setTeacherViewMode('ALL_CLASSES')}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                teacherViewMode === 'ALL_CLASSES'
                  ? 'bg-blue-600 text-white shadow-xs font-bold'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>Toàn Bộ Lớp Học Phần Trường ({classes.length})</span>
            </button>
          </div>
        ) : (
          /* Admin Quick Filter by Teacher */
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <Filter className="h-4 w-4 text-gray-400" />
              <span>Lọc theo Giảng viên:</span>
            </div>
            <div className="w-64">
              <SearchableSelect
                options={[
                  { value: 'ALL', label: `-- Tất cả Giảng viên (${classes.length} lớp) --` },
                  { value: 'UNASSIGNED', label: 'Chưa phân công giảng viên' },
                  ...teachers.map((t) => ({
                    value: t.id,
                    label: formatTeacherLabel(t),
                    subLabel: t.faculty?.name || t.email,
                  })),
                ]}
                value={adminTeacherFilter}
                onChange={setAdminTeacherFilter}
                placeholder="Lọc Giảng viên..."
                searchPlaceholder="Gõ tên giảng viên..."
              />
            </div>
          </div>
        )}

        <div className="text-xs text-gray-500 flex items-center gap-1.5 ml-auto">
          <span>Hiển thị: </span>
          <strong className="text-gray-900">{displayedClasses.length}</strong>
          <span>lớp học phần</span>
        </div>
      </div>

      {/* MODAL: Danh Sách Sinh Viên Đã Ghi Danh (Class Student Roster) */}
      {selectedClassForRoster && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[88vh]">
            {/* Modal Header */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <span>Danh Sách Sinh Viên: {selectedClassForRoster.code}</span>
                    <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700 font-semibold">
                      {selectedClassForRoster.course?.name || 'Môn học'}
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Giảng viên: <strong className="text-gray-700">{getTeacherName(selectedClassForRoster) || 'Chưa phân công'}</strong> | Sĩ số: <strong className="text-emerald-700 font-bold">{getClassStudents(selectedClassForRoster, rosterApiStudents).length} sinh viên</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedClassForRoster(null);
                  setRosterSearch('');
                }}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search & Actions Bar inside Modal */}
            <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm theo tên sinh viên hoặc MSSV..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-gray-50/60 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<ClipboardCheck className="h-4 w-4 text-teal-600" />}
                  onClick={() => {
                    setSelectedClassForRoster(null);
                    onNavigateTab?.('attendance');
                  }}
                >
                  Điểm Danh Lớp Này
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<BookOpen className="h-4 w-4 text-purple-600" />}
                  onClick={() => {
                    setSelectedClassForRoster(null);
                    onNavigateTab?.('lms');
                  }}
                >
                  Mở LMS Lớp
                </Button>
              </div>
            </div>

            {/* Table of Students */}
            <div className="flex-1 overflow-y-auto p-4">
              {(() => {
                const allRoster = getClassStudents(
                  selectedClassForRoster,
                  rosterApiStudents,
                  rosterAttendanceMap
                );
                const students = allRoster.filter(
                  (s: any) =>
                    s.fullName.toLowerCase().includes(rosterSearch.toLowerCase()) ||
                    s.studentCode.toLowerCase().includes(rosterSearch.toLowerCase()) ||
                    s.email.toLowerCase().includes(rosterSearch.toLowerCase())
                );

                if (rosterLoading && allRoster.length === 0) {
                  return (
                    <div className="py-12 text-center text-xs text-gray-400">
                      Đang tải danh sách sinh viên từ máy chủ...
                    </div>
                  );
                }

                if (allRoster.length === 0) {
                  return (
                    <div className="py-12 text-center text-xs text-gray-400">
                      Lớp học phần này chưa có sinh viên ghi danh trong hệ thống.
                    </div>
                  );
                }

                if (students.length === 0) {
                  return (
                    <div className="py-12 text-center text-xs text-gray-400">
                      Không tìm thấy sinh viên nào phù hợp với từ khóa tìm kiếm.
                    </div>
                  );
                }

                return (
                  <div className="rounded-xl border border-gray-100 overflow-hidden">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-gray-50 text-gray-600 uppercase text-[10px] tracking-wider font-semibold border-b border-gray-100">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">STT</th>
                          <th className="py-2.5 px-3">Mã SV (MSSV)</th>
                          <th className="py-2.5 px-3">Họ và Tên</th>
                          <th className="py-2.5 px-3">Email Sinh Viên</th>
                          <th className="py-2.5 px-3">Lớp Hành Chính</th>
                          <th className="py-2.5 px-3 text-center">Chuyên Cần</th>
                          <th className="py-2.5 px-3 text-center">Trạng Thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {students.map((st: any, idx: number) => (
                          <tr key={st.id || idx} className="hover:bg-gray-50/60 transition">
                            <td className="py-2.5 px-3 text-center text-gray-400 font-medium">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{st.studentCode}</td>
                            <td className="py-2.5 px-3 font-semibold text-gray-900">{st.fullName}</td>
                            <td className="py-2.5 px-3 text-gray-500 font-mono text-[11px]">{st.email}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                                  st.homeroom === 'Chưa xếp lớp'
                                    ? 'bg-gray-100 text-gray-500 font-normal'
                                    : 'bg-indigo-50 text-indigo-700'
                                }`}
                              >
                                {st.homeroom}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {st.attendanceRate ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  {st.attendanceRate}
                                </span>
                              ) : (
                                <span className="text-[11px] text-gray-400">Chưa thống kê</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                                <Check className="h-3 w-3" /> {st.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Dữ liệu sinh viên đồng bộ trực tiếp từ cơ sở dữ liệu lớp học phần.
              </span>
              <Button size="sm" onClick={() => setSelectedClassForRoster(null)}>
                Đóng Danh Sách
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Phân Công Giảng Viên Cho 1 Hoặc Nhiều Lớp Học Phần */}
      {(selectedClassForTeacher || bulkClassesForTeacher.length > 0) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-purple-600" />
                <h3 className="text-base font-bold text-gray-900">
                  {bulkClassesForTeacher.length > 0
                    ? `Phân Công GV Cho ${bulkClassesForTeacher.length} Lớp Đã Chọn`
                    : 'Phân Công Giảng Viên Phụ Trách'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setSelectedClassForTeacher(null);
                  setBulkClassesForTeacher([]);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAssignTeacherSubmit} className="mt-4 space-y-4">
              {bulkClassesForTeacher.length > 0 ? (
                <div className="rounded-xl bg-purple-50/70 p-3 text-xs text-purple-900 border border-purple-100 space-y-1.5">
                  <p className="font-semibold">
                    Các lớp học phần sẽ được phân công ({bulkClassesForTeacher.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {bulkClassesForTeacher.map((c) => (
                      <span
                        key={c.id}
                        className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-purple-800 border border-purple-200"
                      >
                        {c.code}
                      </span>
                    ))}
                  </div>
                </div>
              ) : selectedClassForTeacher ? (
                <div className="rounded-xl bg-purple-50/70 p-3 text-xs text-purple-900 border border-purple-100 space-y-1">
                  <p>
                    <strong>Lớp Học Phần:</strong> {selectedClassForTeacher.code}
                  </p>
                  <p>
                    <strong>Môn Học:</strong> {selectedClassForTeacher.course?.code} -{' '}
                    {selectedClassForTeacher.course?.name}
                  </p>
                  <p>
                    <strong>Giảng viên hiện tại:</strong>{' '}
                    <span className="font-semibold text-purple-700">
                      {getTeacherName(selectedClassForTeacher) || 'Chưa phân công'}
                    </span>
                  </p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Chọn Giảng Viên Phụ Trách *</label>
                <SearchableSelect
                  options={teachers.map((t) => ({
                    value: t.id,
                    label: formatTeacherLabel(t),
                    subLabel: t.email || t.faculty?.name,
                  }))}
                  value={selectedTeacherId}
                  onChange={setSelectedTeacherId}
                  placeholder="-- Chọn Giảng Viên --"
                  searchPlaceholder="Gõ tên giảng viên hoặc khoa..."
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSelectedClassForTeacher(null);
                    setBulkClassesForTeacher([]);
                  }}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  isLoading={assignTeacherLoading}
                  disabled={!selectedTeacherId}
                  className="bg-purple-600 hover:bg-purple-700"
                >
                  Xác Nhận Phân Công
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FORM: Tạo Lớp Học Phần Mới (Admin) */}
      {showForm && (
        <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-xs animate-in fade-in">
          <div className="flex items-center justify-between border-b border-gray-100 pb-4">
            <div>
              <h3 className="text-sm font-bold text-gray-900">Mở Lớp Học Phần Mới</h3>
              <p className="text-xs text-gray-500">Khai báo lớp học phần cho kỳ học mới</p>
            </div>
            <button
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mã Lớp Học Phần *</label>
                <input
                  required
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  placeholder="Ví dụ: CS101202601"
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Môn Học *</label>
                <SearchableSelect
                  options={courses.map((crs) => ({
                    value: crs.id,
                    label: `${crs.code} - ${crs.name}`,
                    badge: `${crs.credits} TC`,
                  }))}
                  value={formData.courseId}
                  onChange={(val) => setFormData({ ...formData, courseId: val })}
                  placeholder="-- Chọn Môn Học --"
                  searchPlaceholder="Gõ mã hoặc tên môn học..."
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Giảng Viên Phụ Trách</label>
                <SearchableSelect
                  options={[
                    { value: '', label: '-- Chưa phân công --' },
                    ...teachers.map((t) => ({
                      value: t.id,
                      label: formatTeacherLabel(t),
                      subLabel: t.email,
                    })),
                  ]}
                  value={formData.teacherId}
                  onChange={(val) => setFormData({ ...formData, teacherId: val })}
                  placeholder="-- Chưa phân công --"
                  searchPlaceholder="Gõ tên giảng viên..."
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Năm Học *</label>
                  <input
                    required
                    value={formData.academicYear}
                    onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Học Kỳ *</label>
                  <select
                    value={formData.semester}
                    onChange={(e) => setFormData({ ...formData, semester: Number(e.target.value) })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value={1}>Học Kỳ 1</option>
                    <option value={2}>Học Kỳ 2</option>
                    <option value={3}>Học Kỳ Hè</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Sĩ Số Tối Đa *</label>
                  <input
                    required
                    type="number"
                    min={5}
                    max={500}
                    value={formData.maxCapacity}
                    onChange={(e) => setFormData({ ...formData, maxCapacity: Number(e.target.value) })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Sĩ Số Tối Thiểu *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={200}
                    value={formData.minCapacity}
                    onChange={(e) => setFormData({ ...formData, minCapacity: Number(e.target.value) })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Hủy
              </Button>
              <Button type="submit" isLoading={submitLoading}>
                Lưu Lớp Học Phần
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Tự Động Rải Lớp Học Phần (Auto-Assign) */}
      {showAutoAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-gray-900">Tự Động Rải Lớp Học Phần</h3>
              </div>
              <button
                onClick={() => setShowAutoAssign(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAutoAssign} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Khóa Học (Cohort)</label>
                  <input
                    value={filterCohort}
                    onChange={(e) => setFilterCohort(e.target.value)}
                    placeholder="VD: 1 hoặc 2026"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Ngành Học</label>
                  <SearchableSelect
                    options={[
                      { value: '', label: '-- Tất Cả Các Ngành --' },
                      ...majors.map((m) => ({ value: m.id, label: m.name })),
                    ]}
                    value={filterMajorId}
                    onChange={setFilterMajorId}
                    placeholder="-- Tất Cả Các Ngành --"
                    searchPlaceholder="Gõ tên ngành..."
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Môn Học Cần Rải *</label>
                <SearchableSelect
                  options={courses.map((crs) => ({
                    value: crs.id,
                    label: `${crs.code} - ${crs.name}`,
                    badge: `${crs.credits} TC`,
                  }))}
                  value={autoAssignData.courseId}
                  onChange={(val) => setAutoAssignData({ ...autoAssignData, courseId: val })}
                  placeholder="-- Chọn Môn Học --"
                  searchPlaceholder="Gõ mã hoặc tên môn học..."
                  required
                />
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 text-xs text-blue-900 flex items-center justify-between">
                <div>
                  <span className="font-semibold">Sinh viên khả dụng: </span>
                  <span className="font-bold text-blue-700 text-sm">
                    {unassignedCount !== null ? `${unassignedCount} SV` : 'Chưa kiểm tra'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={checkUnassigned}
                  className="rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white shadow-xs hover:bg-blue-700 transition"
                >
                  Kiểm Tra
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Số Lớp Muốn Chia *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={20}
                    value={autoAssignData.numberOfClasses}
                    onChange={(e) =>
                      setAutoAssignData({ ...autoAssignData, numberOfClasses: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Học Kỳ</label>
                  <select
                    value={autoAssignData.semester}
                    onChange={(e) =>
                      setAutoAssignData({ ...autoAssignData, semester: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value={1}>Học Kỳ 1</option>
                    <option value={2}>Học Kỳ 2</option>
                    <option value={3}>Học Kỳ Hè</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="autoAssignTeachers"
                  checked={autoAssignData.autoAssignTeachers}
                  onChange={(e) =>
                    setAutoAssignData({ ...autoAssignData, autoAssignTeachers: e.target.checked })
                  }
                  className="rounded border-gray-300 text-blue-600"
                />
                <label htmlFor="autoAssignTeachers" className="text-xs font-semibold text-gray-700">
                  Tự động phân bổ Giảng viên xoay vòng cho các lớp mới tạo
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowAutoAssign(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={unassignedCount === 0 || unassignedCount === null}
                  isLoading={autoAssignLoading}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  Rải Đều Sinh Viên & Tạo Lớp
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Gán Sinh Viên Vào Lớp Học Phần */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-gray-900">Gán Sinh Viên Vào Lớp Học Phần</h3>
              </div>
              <button
                onClick={closeAssignModal}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex rounded-lg bg-gray-100 p-1">
              <button
                type="button"
                onClick={() => setAssignMode('HOMEROOM')}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                  assignMode === 'HOMEROOM' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                Gán Theo Lớp Sinh Hoạt
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('MANUAL')}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
                  assignMode === 'MANUAL' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                Gán Thủ Công (ID List)
              </button>
            </div>

            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4">
              {assignMode === 'HOMEROOM' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Chọn Lớp Sinh Hoạt *</label>
                  <SearchableSelect
                    options={homerooms.map((hr) => ({
                      value: hr.id,
                      label: `${hr.code} - ${hr.name}`,
                      subLabel: `Khóa: ${hr.cohort}`,
                    }))}
                    value={selectedHomeroomId}
                    onChange={setSelectedHomeroomId}
                    placeholder="-- Chọn Lớp Sinh Hoạt --"
                    searchPlaceholder="Gõ mã hoặc tên lớp sinh hoạt..."
                    required
                  />
                  <p className="text-[11px] text-gray-500">
                    Toàn bộ sinh viên thuộc lớp sinh hoạt này sẽ được gán tự động vào lớp học phần.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-gray-700">
                      Chọn Sinh Viên ({selectedManualStudentIds.length} đã chọn) *
                    </label>
                    {selectedManualStudentIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedManualStudentIds([])}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Bỏ chọn tất cả
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={manualStudentSearch}
                    onChange={(e) => setManualStudentSearch(e.target.value)}
                    placeholder="Tìm theo MSSV, họ tên hoặc email..."
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-1.5 text-xs outline-none focus:border-blue-500 focus:bg-white"
                  />
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
                    {allStudents
                      .filter((st: any) => {
                        const q = manualStudentSearch.trim().toLowerCase();
                        if (!q) return true;
                        const name = (st.user?.profile?.fullName || st.fullName || '').toLowerCase();
                        const code = (st.studentCode || st.code || '').toLowerCase();
                        const email = (st.user?.email || st.email || '').toLowerCase();
                        return name.includes(q) || code.includes(q) || email.includes(q);
                      })
                      .slice(0, 80)
                      .map((st: any) => {
                        const checked = selectedManualStudentIds.includes(st.id);
                        return (
                          <label
                            key={st.id}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-blue-50/40 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedManualStudentIds((prev) =>
                                  checked ? prev.filter((x) => x !== st.id) : [...prev, st.id]
                                )
                              }
                              className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                            />
                            <span className="font-mono font-bold text-blue-700">
                              {st.studentCode || st.code || '—'}
                            </span>
                            <span className="font-medium text-gray-800 flex-1 truncate">
                              {st.user?.profile?.fullName || st.fullName || 'Sinh viên'}
                            </span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={closeAssignModal}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={assignLoading}>
                  Gán Vào Lớp
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Giao Lớp Về Bộ Môn */}
      {delegateClassesTarget.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-bold text-gray-900">
                  Giao Về Bộ Môn ({delegateClassesTarget.length} lớp)
                </h3>
              </div>
              <button
                onClick={() => setDelegateClassesTarget([])}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelegate} className="mt-4 space-y-4">
              <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-900 border border-indigo-100 space-y-1">
                <p className="font-semibold">Các lớp được giao về Bộ môn phân công:</p>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {delegateClassesTarget.map((c) => (
                    <span
                      key={c.id}
                      className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-800 border border-indigo-200"
                    >
                      {c.code}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Bộ Môn Tiếp Nhận *</label>
                <SearchableSelect
                  options={[
                    { value: '', label: '-- Chọn Bộ môn tiếp nhận --' },
                    ...departments.map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` })),
                  ]}
                  value={delegateDeptId}
                  onChange={setDelegateDeptId}
                  placeholder="-- Chọn Bộ môn --"
                  searchPlaceholder="Gõ mã hoặc tên Bộ môn..."
                />
                <p className="text-[11px] text-gray-500">
                  Trạng thái sẽ chuyển sang <strong>BM đang xếp</strong> để Trưởng Bộ môn chọn giảng viên phù hợp.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setDelegateClassesTarget([])}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={!delegateDeptId}
                  isLoading={delegateSaving}
                  className="bg-indigo-600 hover:bg-indigo-700"
                >
                  Xác Nhận Giao Bộ Môn
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Báo Cáo Kết Quả Phân Bổ Giảng Viên Tự Động */}
      {autoAssignTeacherReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Kết Quả Phân Bổ Giảng Viên Tự Động
                  </h3>
                  <p className="text-xs text-gray-500">{autoAssignTeacherReport.message}</p>
                </div>
              </div>
              <button
                onClick={() => setAutoAssignTeacherReport(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-contain space-y-4 flex-1 [scrollbar-width:thin]">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-center">
                  <div className="text-2xl font-bold text-emerald-700">
                    {autoAssignTeacherReport.assignedCount}
                  </div>
                  <div className="font-semibold text-emerald-800 mt-0.5">Lớp Xếp Thành Công</div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-center">
                  <div className="text-2xl font-bold text-amber-700">
                    {autoAssignTeacherReport.skippedCount}
                  </div>
                  <div className="font-semibold text-amber-800 mt-0.5">Lớp Bị Bỏ Qua / Cảnh Báo</div>
                </div>
              </div>

              {autoAssignTeacherReport.assignedClasses.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden">
                  <div className="bg-emerald-50/80 px-3.5 py-2 text-xs font-bold text-emerald-900 border-b border-emerald-100">
                    Chi tiết lớp đã xếp thành công ({autoAssignTeacherReport.assignedClasses.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-gray-100 text-xs">
                    {autoAssignTeacherReport.assignedClasses.map((item: any, i: number) => (
                      <div key={i} className="px-3.5 py-2 flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-blue-700">
                          {item.classCode || item.code || item.classId}
                          {item.courseName ? ` — ${item.courseName}` : ''}
                        </span>
                        <span className="font-semibold text-emerald-700">
                          → {item.teacherName || item.teacher?.fullName || 'Đã phân GV'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {autoAssignTeacherReport.skippedClasses.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 overflow-hidden">
                  <div className="bg-rose-100/70 px-3.5 py-2 text-xs font-bold text-rose-900 border-b border-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    <span>
                      Danh sách lớp bị bỏ qua (thiếu GV đúng bộ môn/chuyên môn hoặc trùng lịch/hết giờ định mức)
                    </span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-rose-100 text-xs">
                    {autoAssignTeacherReport.skippedClasses.map((item: any, i: number) => (
                      <div key={i} className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <span className="font-mono font-bold text-gray-900">
                          {item.classCode || item.code || item.classId}
                          {item.courseName ? ` (${item.courseName})` : ''}
                        </span>
                        <span className="text-rose-700 font-medium">
                          {item.reason || item.message || 'Thiếu GV đủ chuyên môn / trùng lịch / hết giờ'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end shrink-0">
              <Button size="sm" onClick={() => setAutoAssignTeacherReport(null)}>
                Đóng Báo Cáo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Main Table */}
      <DataTable
        title={isTeacher && teacherViewMode === 'MY_CLASSES' ? 'Danh Sách Lớp Tôi Đang Phụ Trách' : 'Danh Sách Lớp Học Phần'}
        data={displayedClasses}
        columns={columns}
        keyExtractor={(row) => row.id}
        isLoading={loading}
        filters={tableFilters}
        enableSelection={isAdmin}
        bulkActions={(selectedRows, clearSelection) => (
          <>
            <button
              type="button"
              onClick={() => openDelegateModal(selectedRows, clearSelection)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs transition cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>Giao về Bộ môn ({selectedRows.length} lớp)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedClassForTeacher(null);
                setBulkClassesForTeacher(selectedRows);
                setClearBulkSelectionFn(() => clearSelection);
                setSelectedTeacherId('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 shadow-xs transition cursor-pointer"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span>Phân công GV cho {selectedRows.length} lớp</span>
            </button>
          </>
        )}
        emptyMessage={
          isTeacher && teacherViewMode === 'MY_CLASSES'
            ? 'Bạn chưa được phân công lớp học phần nào. Vui lòng chuyển sang tab "Toàn Bộ Lớp Học Phần Trường" để xem tất cả.'
            : 'Chưa có lớp học phần nào trong hệ thống.'
        }
      />

      <LmsConfirmModal
        open={cancelLowConfirm.open}
        title="Hủy Lớp Thiếu Sĩ Số"
        message={cancelLowConfirm.message}
        confirmText="Hủy Các Lớp Này"
        danger
        onConfirm={handleConfirmCancelLowEnrollment}
        onCancel={() => setCancelLowConfirm({ open: false, message: '' })}
      />
    </div>
  );
}