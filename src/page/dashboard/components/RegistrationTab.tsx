import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  registrationService,
  type RegistrationPeriod,
  type RegistrationPeriodData,
  type AvailableClassItem,
  type PracticeGroupItem,
} from '../../../services/registration.service';
import {
  academicService,
  type Class,
  type HomeroomClass,
  type MyCurriculumResponse,
  type CurriculumCourseItem,
} from '../../../services/academic.service';
import { examinationService } from '../../../services/examination.service';
import { studentService } from '../../../services/student.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { toLocalDateInputValue } from '../../../utils/date';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  Layers,
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  ShieldAlert,
  BookOpen,
  Lock,
  Unlock,
  Search,
} from 'lucide-react';

interface RegistrationTabProps {
  user: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function RegistrationTab({ user, onNavigateTab }: RegistrationTabProps) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';

  const [activeSubTab, setActiveSubTab] = useState<'student_enroll' | 'periods' | 'auto_batch' | 'override'>(
    isAdmin ? 'periods' : 'student_enroll'
  );

  const [periods, setPeriods] = useState<RegistrationPeriod[]>([]);
  const [activePeriod, setActivePeriod] = useState<RegistrationPeriod | null>(null);
  const [currentEnrolledCredits, setCurrentEnrolledCredits] = useState<number>(0);
  const [tuitionDebtBlocked, setTuitionDebtBlocked] = useState<boolean>(false);
  const [blockReason, setBlockReason] = useState<string | null>(null);
  const [classList, setClassList] = useState<AvailableClassItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [hideConflicts, setHideConflicts] = useState(false);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [registrationMode, setRegistrationMode] = useState<'NEW' | 'RETAKE' | 'IMPROVE'>('NEW');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [myCurriculum, setMyCurriculum] = useState<MyCurriculumResponse | null>(null);
  const [passedCourseIds, setPassedCourseIds] = useState<Set<string>>(new Set());
  const [passedCourseCodes, setPassedCourseCodes] = useState<Set<string>>(new Set());
  const [failedCourseIds, setFailedCourseIds] = useState<Set<string>>(new Set());
  const [inProgressCourseKeys, setInProgressCourseKeys] = useState<Set<string>>(new Set());
  const [includeOutsideCurriculum, setIncludeOutsideCurriculum] = useState<boolean>(false);
  const [selectedPracticeGroupByClass, setSelectedPracticeGroupByClass] = useState<
    Record<string, string>
  >({});
  const [switchingGroupClassId, setSwitchingGroupClassId] = useState<string | null>(null);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingPeriods, setLoadingPeriods] = useState(false);
  const [enrollingClassId, setEnrollingClassId] = useState<string | null>(null);

  // Admin lookups for auto_batch & override
  const [homerooms, setHomerooms] = useState<HomeroomClass[]>([]);
  const [allClasses, setAllClasses] = useState<Class[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);

  // Period Modal
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [creatingPeriod, setCreatingPeriod] = useState(false);
  const [periodForm, setPeriodForm] = useState<RegistrationPeriodData>({
    name: '',
    academicYear: '2026-2027',
    semester: 1,
    startTime: toLocalDateInputValue(),
    endTime: toLocalDateInputValue(new Date(Date.now() + 14 * 86400000)),
    minCredits: 12,
    maxCredits: 24,
  });

  // Auto batch form
  const [batchHomeroomId, setBatchHomeroomId] = useState('');
  const [batchClassIds, setBatchClassIds] = useState<string[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchReport, setBatchReport] = useState<{
    enrolledCount: number;
    skippedCount: number;
    skippedDetails?: Array<{ studentCode?: string; classCode?: string; reason?: string }>;
  } | null>(null);

  // Manual override form
  const [overrideForm, setOverrideForm] = useState({
    studentId: '',
    classId: '',
    reason: '',
  });
  const [overrideLoading, setOverrideLoading] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchPeriods = useCallback(async () => {
    setLoadingPeriods(true);
    try {
      const res = await registrationService.getPeriods();
      const raw = res?.data?.data ?? res?.data;
      const list: RegistrationPeriod[] = Array.isArray(raw) ? raw : [];
      setPeriods(list);
      setSelectedPeriodId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        const openP = list.find((p) => p.status === 'OPEN');
        if (openP) return openP.id;
        const upcomingP = list.find((p) => p.status === 'UPCOMING');
        return upcomingP?.id || list[0]?.id || '';
      });
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách đợt đăng ký tín chỉ.'),
      });
    } finally {
      setLoadingPeriods(false);
    }
  }, []);

  const fetchAvailableClasses = useCallback(
    async (search?: string, academicYear?: string, semester?: number) => {
      setLoadingClasses(true);
      try {
        const params: { search?: string; academicYear?: string; semester?: number } = {};
        if (search?.trim()) params.search = search.trim();
        if (academicYear) params.academicYear = academicYear;
        if (semester !== undefined) params.semester = semester;

        const res = await registrationService.getAvailableClasses(
          Object.keys(params).length > 0 ? params : undefined
        );
        const payload = res?.data?.data ?? (res?.data as any);
        if (payload) {
          setActivePeriod(payload.activePeriod ?? null);
          setCurrentEnrolledCredits(Number(payload.currentEnrolledCredits ?? 0));
          setTuitionDebtBlocked(Boolean(payload.tuitionDebtBlocked));
          setBlockReason(payload.blockReason ?? null);
          setClassList(Array.isArray(payload.classes) ? payload.classes : []);
        } else {
          setClassList([]);
        }
      } catch (err: any) {
        setClassList([]);
        setMessage({
          type: 'error',
          text: getApiErrorMessage(err, 'Không thể tải danh sách lớp học phần mở đăng ký.'),
        });
      } finally {
        setLoadingClasses(false);
      }
    },
    []
  );

  const fetchStudentAcademicContext = useCallback(async () => {
    if (isAdmin || isTeacher) return;
    try {
      const [curRes, gradesRes, schedRes, attRes] = await Promise.all([
        academicService.getMyCurriculum().catch(() => null),
        examinationService.getMyGrades().catch(() => null),
        academicService.getStudentMySchedule().catch(() => null),
        academicService.getMyAttendanceStats().catch(() => null),
      ]);

      const passedIds = new Set<string>();
      const passedCodes = new Set<string>();
      const failedIds = new Set<string>();
      const inProgressKeys = new Set<string>();
      const completedClassIds = new Set<string>();

      const curPayload = ((curRes as any)?.data ?? curRes) as MyCurriculumResponse | null;
      if (curPayload) {
        setMyCurriculum(curPayload);
        (curPayload.passedCourseIds || []).forEach((cid) => passedIds.add(String(cid)));
        (curPayload.curriculum?.courses || []).forEach((item) => {
          if (passedIds.has(item.courseId) && item.course?.code) {
            passedCodes.add(String(item.course.code).toUpperCase());
          }
        });
      }

      const gradesPayload = gradesRes?.data?.data ?? gradesRes?.data;
      const gradeItems: any[] = Array.isArray(gradesPayload)
        ? gradesPayload
        : Array.isArray(gradesPayload?.grades)
        ? gradesPayload.grades
        : Array.isArray(gradesPayload?.items)
        ? gradesPayload.items
        : Array.isArray(gradesPayload?.classes)
        ? gradesPayload.classes
        : [];

      gradeItems.forEach((g: any) => {
        const cid = g.classId || g.class?.id;
        const cId = g.courseId || g.class?.courseId || g.class?.course?.id;
        const cCode = g.courseCode || g.class?.course?.code;
        const letter = String(g.letterGrade || '').toUpperCase();
        const score = g.totalScore !== undefined && g.totalScore !== null ? Number(g.totalScore) : null;
        if (cid && (score !== null || letter || g.isPassed !== undefined)) {
          completedClassIds.add(String(cid));
        }
        const isPassed =
          g.isPassed !== undefined
            ? Boolean(g.isPassed)
            : letter
            ? letter !== 'F'
            : score !== null
            ? score >= 4.0
            : false;

        if (cId) {
          if (isPassed) {
            passedIds.add(String(cId));
            failedIds.delete(String(cId));
            if (cCode) passedCodes.add(String(cCode).toUpperCase());
          } else if (!passedIds.has(String(cId))) {
            failedIds.add(String(cId));
          }
        }
      });

      const addInProgress = (cId?: string | null, cCode?: string | null, cName?: string | null) => {
        const cleanCode = cCode ? String(cCode).trim().toUpperCase() : '';
        const isKnownPassedOrFailed =
          Boolean(cId && (passedIds.has(String(cId)) || failedIds.has(String(cId)))) ||
          Boolean(cleanCode && passedCodes.has(cleanCode));

        if (cId && !passedIds.has(String(cId)) && !failedIds.has(String(cId))) {
          inProgressKeys.add(String(cId));
        }
        if (cleanCode && !passedCodes.has(cleanCode)) {
          inProgressKeys.add(cleanCode);
        }
        if (cName && !isKnownPassedOrFailed) {
          inProgressKeys.add(String(cName).trim().toLowerCase());
        }
      };

      const schedList = Array.isArray(schedRes?.data) ? schedRes.data : [];
      schedList.forEach((s: any) => {
        const clsId = s.classId || s.classInfo?.id || s.class?.id;
        if (clsId && completedClassIds.has(String(clsId))) return;
        const c = s.classInfo?.course || s.class?.course;
        const cId = s.classInfo?.courseId || s.class?.courseId || c?.id;
        addInProgress(cId, c?.code, c?.name);
      });

      const attByClass = Array.isArray(attRes?.data?.byClass) ? attRes.data.byClass : [];
      attByClass.forEach((cls: any) => {
        if (cls.classId && completedClassIds.has(String(cls.classId))) return;
        const prefixCode = String(cls.classCode || '').split('_')[0];
        addInProgress(null, prefixCode, cls.courseName);
      });

      setPassedCourseIds(passedIds);
      setPassedCourseCodes(passedCodes);
      setFailedCourseIds(failedIds);
      setInProgressCourseKeys(inProgressKeys);
    } catch {
      // ignore optional student curriculum/grades failure
    }
  }, [isAdmin, isTeacher]);

  const fetchAdminLookups = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [hrRes, clsRes, stRes] = await Promise.all([
        academicService.getHomerooms().catch(() => ({ data: [] })),
        academicService.getClasses().catch(() => ({ data: [] })),
        studentService.getStudents({ limit: 500 }).catch(() => null),
      ]);
      setHomerooms(hrRes.data || []);
      setAllClasses(clsRes.data || []);
      const stPayload = stRes?.data?.data?.students ?? stRes?.data?.students ?? stRes?.data?.data ?? stRes?.data;
      setAllStudents(Array.isArray(stPayload) ? stPayload : []);
    } catch {
      // ignore non-fatal lookup warnings
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isTeacher) return;
    fetchPeriods();
    fetchAvailableClasses();
    fetchStudentAcademicContext();
    fetchAdminLookups();
  }, [isTeacher, fetchPeriods, fetchAvailableClasses, fetchStudentAcademicContext, fetchAdminLookups]);

  const selectablePeriods = useMemo(() => {
    if (periods.length === 0) return [];
    const openPeriod = periods.find((p) => p.status === 'OPEN') || activePeriod;
    const sorted = [...periods].sort((a, b) => {
      if (a.academicYear !== b.academicYear) return a.academicYear.localeCompare(b.academicYear);
      return Number(a.semester) - Number(b.semester);
    });
    const currentToFuture = sorted.filter((p) => {
      if (p.status === 'OPEN' || p.status === 'UPCOMING') return true;
      if (openPeriod) {
        if (p.academicYear > openPeriod.academicYear) return true;
        if (p.academicYear === openPeriod.academicYear && Number(p.semester) >= Number(openPeriod.semester)) {
          return true;
        }
      }
      return false;
    });
    if (currentToFuture.length > 0) return currentToFuture;
    return [sorted[sorted.length - 1]];
  }, [periods, activePeriod]);

  const selectedPeriod = useMemo(() => {
    return (
      selectablePeriods.find((p) => p.id === selectedPeriodId) ||
      periods.find((p) => p.id === selectedPeriodId) ||
      activePeriod ||
      null
    );
  }, [selectablePeriods, periods, selectedPeriodId, activePeriod]);

  const isSelectedPeriodOpen = useMemo(() => {
    return Boolean(
      selectedPeriod &&
        selectedPeriod.status === 'OPEN' &&
        (!activePeriod || activePeriod.id === selectedPeriod.id)
    );
  }, [selectedPeriod, activePeriod]);

  const curriculumCourseMap = useMemo(() => {
    const map = new Map<
      string,
      { isRequired: boolean; semester: number; course?: CurriculumCourseItem['course'] }
    >();
    (myCurriculum?.curriculum?.courses || []).forEach((item) => {
      const sem = Number(item.semester ?? item.semesterNumber ?? 1) || 1;
      const isReq = item.isRequired !== undefined ? Boolean(item.isRequired) : item.isCompulsory !== false;
      map.set(item.courseId, {
        isRequired: isReq,
        semester: sem,
        course: item.course,
      });
    });
    return map;
  }, [myCurriculum]);

  const enrolledClasses = useMemo(
    () => classList.filter((c) => c.isEnrolled),
    [classList]
  );

  const enrolledCourseIdSet = useMemo(() => {
    const ids = new Set<string>();
    enrolledClasses.forEach((cls) => {
      if (cls.course?.id) ids.add(cls.course.id);
    });
    return ids;
  }, [enrolledClasses]);

  const enrolledSlotSet = useMemo(() => {
    const slots = new Set<string>();
    enrolledClasses.forEach((cls) => {
      if (cls.requiresPracticeGroup && cls.practiceGroups && cls.practiceGroups.length > 0) {
        (cls.schedules || [])
          .filter((s) => s.sessionType !== 'PRACTICE')
          .forEach((s) => {
            if (s.dayOfWeek !== undefined && s.shift) {
              slots.add(`${s.dayOfWeek}__${s.shift}`);
            }
          });
        const myGroup = cls.practiceGroups.find(
          (pg) => pg.id === cls.myPracticeGroupId || pg.isMyGroup
        );
        (myGroup?.schedules || []).forEach((s) => {
          if (s.dayOfWeek !== undefined && s.shift) {
            slots.add(`${s.dayOfWeek}__${s.shift}`);
          }
        });
      } else {
        (cls.schedules || []).forEach((s) => {
          if (s.dayOfWeek !== undefined && s.shift) {
            slots.add(`${s.dayOfWeek}__${s.shift}`);
          }
        });
      }
    });
    return slots;
  }, [enrolledClasses]);

  const isPracticeGroupConflicting = useCallback(
    (pg: PracticeGroupItem) => {
      const reason = String(pg.disabledReason || '').toLowerCase();
      if (reason.includes('trùng lịch') || reason.includes('conflict')) return true;
      return (pg.schedules || []).some(
        (s) => s.dayOfWeek !== undefined && s.shift && enrolledSlotSet.has(`${s.dayOfWeek}__${s.shift}`)
      );
    },
    [enrolledSlotSet]
  );

  const isScheduleConflicting = useCallback(
    (cls: AvailableClassItem) => {
      if (cls.isEnrolled) return false;
      const reason = String(cls.disabledReason || '').toLowerCase();
      if (reason.includes('trùng lịch') || reason.includes('conflict')) return true;

      if (cls.requiresPracticeGroup && cls.practiceGroups && cls.practiceGroups.length > 0) {
        const theoryConflicts = (cls.schedules || [])
          .filter((s) => s.sessionType !== 'PRACTICE')
          .some(
            (s) => s.dayOfWeek !== undefined && s.shift && enrolledSlotSet.has(`${s.dayOfWeek}__${s.shift}`)
          );
        if (theoryConflicts) return true;
        return cls.practiceGroups.every((pg) => isPracticeGroupConflicting(pg));
      }

      return (cls.schedules || []).some(
        (s) => s.dayOfWeek !== undefined && s.shift && enrolledSlotSet.has(`${s.dayOfWeek}__${s.shift}`)
      );
    },
    [enrolledSlotSet, isPracticeGroupConflicting]
  );

  const isAlreadyEnrolledElsewhere = useCallback((cls: AvailableClassItem) => {
    const reason = String(cls.disabledReason || '').toLowerCase();
    return (
      reason.includes('đã đăng ký một lớp khác') ||
      reason.includes('đã đăng ký môn') ||
      reason.includes('already enrolled')
    );
  }, []);

  const waitingCourseRows = useMemo(() => {
    const grouped = new Map<
      string,
      {
        courseId: string;
        courseCode: string;
        courseName: string;
        credits: number;
        theoryCredits?: number;
        practiceCredits?: number;
        inCurriculum: boolean;
        curriculumSemester: number | null;
        isRequired: boolean | null;
        prerequisites: string[];
        classes: AvailableClassItem[];
      }
    >();

    classList.forEach((cls) => {
      if (!isAdmin && cls.isEnrolled) return;
      const courseId = cls.course?.id || cls.code;
      if (!isAdmin && enrolledCourseIdSet.has(courseId)) return;

      if (!grouped.has(courseId)) {
        const curMeta = curriculumCourseMap.get(courseId);
        const courseData = cls.course as any;
        const prereqList: string[] = Array.isArray(courseData?.prerequisites)
          ? courseData.prerequisites
          : Array.isArray(curMeta?.course?.prerequisites)
          ? curMeta!.course!.prerequisites!
          : [];

        grouped.set(courseId, {
          courseId,
          courseCode: cls.course?.code || cls.code,
          courseName: cls.course?.name || curMeta?.course?.name || cls.code,
          credits: Number(cls.course?.credits ?? curMeta?.course?.credits ?? 0),
          theoryCredits:
            courseData?.theoryCredits !== undefined
              ? Number(courseData.theoryCredits)
              : curMeta?.course?.theoryCredits,
          practiceCredits:
            courseData?.practiceCredits !== undefined
              ? Number(courseData.practiceCredits)
              : curMeta?.course?.practiceCredits,
          inCurriculum: Boolean(curMeta),
          curriculumSemester: curMeta ? curMeta.semester : null,
          isRequired: curMeta ? curMeta.isRequired : null,
          prerequisites: prereqList,
          classes: [],
        });
      }
      grouped.get(courseId)!.classes.push(cls);
    });

    const keyword = searchTerm.trim().toLowerCase();

    return Array.from(grouped.values())
      .filter((row) => {
        if (keyword) {
          const matchesText =
            row.courseCode.toLowerCase().includes(keyword) ||
            row.courseName.toLowerCase().includes(keyword) ||
            row.classes.some((c) => c.code.toLowerCase().includes(keyword));
          if (!matchesText) return false;
        }
        if (isAdmin) return true;

        const isEnrolledInProgress =
          inProgressCourseKeys.has(row.courseId) ||
          inProgressCourseKeys.has(row.courseCode.toUpperCase()) ||
          inProgressCourseKeys.has(row.courseName.trim().toLowerCase()) ||
          row.classes.every((c) => isAlreadyEnrolledElsewhere(c));
        if (isEnrolledInProgress) return false;

        if (curriculumCourseMap.size > 0 && !includeOutsideCurriculum && !row.inCurriculum) {
          return false;
        }

        if (registrationMode === 'NEW') {
          return !passedCourseIds.has(row.courseId) && !failedCourseIds.has(row.courseId);
        }
        if (registrationMode === 'RETAKE') {
          return failedCourseIds.has(row.courseId) && !passedCourseIds.has(row.courseId);
        }
        return passedCourseIds.has(row.courseId);
      })
      .sort((a, b) => {
        const semA = a.curriculumSemester ?? 99;
        const semB = b.curriculumSemester ?? 99;
        if (semA !== semB) return semA - semB;
        return a.courseCode.localeCompare(b.courseCode);
      });
  }, [
    classList,
    isAdmin,
    enrolledCourseIdSet,
    curriculumCourseMap,
    searchTerm,
    inProgressCourseKeys,
    isAlreadyEnrolledElsewhere,
    includeOutsideCurriculum,
    registrationMode,
    passedCourseIds,
    failedCourseIds,
  ]);

  const selectedCourseRow = useMemo(() => {
    return waitingCourseRows.find((r) => r.courseId === selectedCourseId) || null;
  }, [waitingCourseRows, selectedCourseId]);

  const selectedCourseOpenClasses = useMemo(() => {
    if (!selectedCourseRow) return [];
    const base = selectedCourseRow.classes;
    if (!hideConflicts) return base;
    return base.filter((c) => !isScheduleConflicting(c));
  }, [selectedCourseRow, hideConflicts, isScheduleConflicting]);

  if (isTeacher) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-sm text-center max-w-xl mx-auto my-12">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <BookOpen className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Phân Hệ Dành Cho Sinh Viên & Quản Trị Viên</h3>
        <p className="text-gray-500 text-sm mb-4 leading-relaxed">
          Giảng viên không cần đăng ký môn học. Vui lòng chuyển sang phân hệ{' '}
          <strong className="text-gray-700">Lịch Giảng Dạy (Schedule)</strong> hoặc{' '}
          <strong className="text-gray-700">Điểm Danh (Attendance)</strong> để quản lý hoạt động giảng dạy.
        </p>
      </div>
    );
  }

  const handleEnroll = async (classItem: AvailableClassItem, practiceGroupId?: string) => {
    if (classItem.requiresPracticeGroup && !practiceGroupId) {
      setMessage({
        type: 'error',
        text: `Vui lòng chọn Nhóm thực hành (TH1 / TH2) cho lớp ${classItem.code} trước khi đăng ký.`,
      });
      return;
    }
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.selfEnroll(classItem.id, practiceGroupId);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đăng ký lớp ${classItem.code} thành công!`,
      });
      setSelectedCourseId('');
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể đăng ký lớp ${classItem.code}.`),
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handleSwitchPracticeGroup = async (classItem: AvailableClassItem, practiceGroupId: string) => {
    if (!practiceGroupId || practiceGroupId === classItem.myPracticeGroupId) return;
    setSwitchingGroupClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.switchPracticeGroup(classItem.id, practiceGroupId);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã đổi nhóm thực hành cho lớp ${classItem.code}!`,
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể đổi nhóm thực hành cho lớp ${classItem.code}.`),
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } finally {
      setSwitchingGroupClassId(null);
    }
  };

  const handleUnenroll = async (classItem: AvailableClassItem) => {
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.selfUnenroll(classItem.id);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã hủy đăng ký lớp ${classItem.code} thành công!`,
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể hủy môn ${classItem.code}.`),
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handleWithdraw = async (classItem: AvailableClassItem) => {
    if (
      !window.confirm(
        `Rút học phần "${classItem.code} - ${classItem.course?.name || ''}"? Lớp đã rút sẽ ghi nhận điểm W trên bảng điểm.`
      )
    ) {
      return;
    }
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.withdrawClass(classItem.id);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã rút học phần ${classItem.code} (W) thành công!`,
      });
      await Promise.all([
        fetchPeriods(),
        fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester),
      ]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể rút học phần ${classItem.code}.`),
      });
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handleWaitlistToggle = async (classItem: AvailableClassItem) => {
    const isWaitlisted = Boolean((classItem as any).isWaitlisted);
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = isWaitlisted
        ? await registrationService.leaveWaitlist(classItem.id)
        : await registrationService.joinWaitlist(classItem.id);
      setMessage({
        type: 'success',
        text:
          res.data?.message ||
          (isWaitlisted
            ? `Đã rời danh sách chờ lớp ${classItem.code}.`
            : `Đã vào danh sách chờ lớp ${classItem.code}! Hệ thống sẽ thông báo khi có chỗ trống.`),
      });
      await fetchAvailableClasses(searchTerm, selectedPeriod?.academicYear, selectedPeriod?.semester);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể cập nhật danh sách chờ.'),
      });
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handlePeriodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPeriod(true);
    setMessage(null);
    try {
      const res = editingPeriodId
        ? await registrationService.updatePeriod(editingPeriodId, periodForm)
        : await registrationService.createPeriod(periodForm);
      setMessage({
        type: 'success',
        text:
          res.data?.message ||
          (editingPeriodId ? 'Đã cập nhật đợt đăng ký tín chỉ!' : 'Đã tạo đợt đăng ký tín chỉ mới!'),
      });
      setShowPeriodModal(false);
      setEditingPeriodId(null);
      await fetchPeriods();
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu đợt đăng ký.'),
      });
    } finally {
      setCreatingPeriod(false);
    }
  };

  const handleDeletePeriod = async (period: RegistrationPeriod) => {
    if (!window.confirm(`Xóa đợt đăng ký "${period.name}"?`)) return;
    setMessage(null);
    try {
      await registrationService.deletePeriod(period.id);
      setMessage({ type: 'success', text: `Đã xóa đợt đăng ký "${period.name}".` });
      await fetchPeriods();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa đợt đăng ký.'),
      });
    }
  };

  const handleTogglePeriodStatus = async (period: RegistrationPeriod) => {
    const nextStatus = period.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    setMessage(null);
    try {
      const res = await registrationService.updatePeriodStatus(period.id, nextStatus);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã cập nhật trạng thái đợt sang ${nextStatus}.`,
      });
      await fetchPeriods();
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể đổi trạng thái đợt đăng ký.'),
      });
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchHomeroomId || batchClassIds.length === 0) {
      setMessage({ type: 'error', text: 'Vui lòng chọn Lớp sinh hoạt và ít nhất 1 Lớp học phần.' });
      return;
    }
    setBatchLoading(true);
    setMessage(null);
    setBatchReport(null);
    try {
      const res = await registrationService.autoEnrollBatch({
        homeroomClassId: batchHomeroomId,
        classIds: batchClassIds,
      });
      const report = res.data?.data ?? res.data;
      setBatchReport(report || null);
      setMessage({
        type: 'success',
        text: res.data?.message || 'Đã hoàn tất ghi danh tự động cho lớp sinh hoạt!',
      });
      setBatchClassIds([]);
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể chạy ghi danh tự động theo lô.'),
      });
    } finally {
      setBatchLoading(false);
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideForm.studentId || !overrideForm.classId) {
      setMessage({ type: 'error', text: 'Vui lòng chọn sinh viên và lớp học phần.' });
      return;
    }
    setOverrideLoading(true);
    setMessage(null);
    try {
      const res = await registrationService.manualOverride(overrideForm);
      setMessage({
        type: 'success',
        text: res.data?.message || 'Admin đã ghi danh cưỡng chế thành công!',
      });
      setOverrideForm({ studentId: '', classId: '', reason: '' });
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể ghi danh can thiệp.'),
      });
    } finally {
      setOverrideLoading(false);
    }
  };

  const approvedClasses = allClasses.filter(
    (c) => !c.assignmentStatus || c.assignmentStatus === 'APPROVED'
  );

  const toggleBatchClass = (classId: string) => {
    setBatchClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const getTeacherName = (item: AvailableClassItem) =>
    item.teacher?.fullName ||
    item.teacher?.user?.profile?.fullName ||
    'Chưa phân công';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Phân Hệ Đăng Ký Tín Chỉ (Course Registration)</h2>
          <p className="text-sm text-gray-500 mt-1">
            Đợt mở tín chỉ, sinh viên tự đăng ký / hủy môn, xếp lớp tự động theo lô và ghi danh can thiệp của Admin.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => setShowPeriodModal(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tạo Đợt Đăng Ký Mới
          </button>
        )}
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          onClick={() => setActiveSubTab('student_enroll')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'student_enroll'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          {isAdmin ? 'Xem Trước Lớp Mở Đăng Ký' : 'Đăng Ký Môn Học'}
        </button>

        <button
          onClick={() => setActiveSubTab('periods')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'periods'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Đợt Mở Tín Chỉ ({periods.length})
        </button>

        {isAdmin && (
          <>
            <button
              onClick={() => setActiveSubTab('auto_batch')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'auto_batch'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Ghi Danh Tự Động Theo Lô
            </button>

            <button
              onClick={() => setActiveSubTab('override')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'override'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Can Thiệp Đăng Ký Hộ (Admin)
            </button>
          </>
        )}
      </div>

      {/* Subtab 1: Available classes */}
      {activeSubTab === 'student_enroll' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-5 rounded-2xl border border-blue-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                {activePeriod
                  ? `${activePeriod.name} • HK${activePeriod.semester} (${activePeriod.academicYear})`
                  : 'Chưa có đợt đăng ký đang mở'}
              </span>
              <div className="text-2xl font-extrabold text-blue-900 mt-0.5">
                {currentEnrolledCredits}{' '}
                <span className="text-sm font-normal text-blue-600">
                  {activePeriod
                    ? `/ ${activePeriod.maxCredits} tín chỉ tối đa (tối thiểu ${activePeriod.minCredits} TC)`
                    : 'tín chỉ đã đăng ký'}
                </span>
              </div>
              {activePeriod && (
                <p className="text-xs text-blue-700 mt-1">
                  Thời gian mở: {new Date(activePeriod.startTime).toLocaleDateString('vi-VN')} –{' '}
                  {new Date(activePeriod.endTime).toLocaleDateString('vi-VN')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab?.('finance')}
                className="rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-bold text-blue-700 shadow-2xs hover:bg-blue-50 transition cursor-pointer"
              >
                Sang Nộp Học Phí
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('schedule')}
                className="rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-2xs hover:bg-indigo-50 transition cursor-pointer"
              >
                Xem Thời Khóa Biểu
              </button>
            </div>
          </div>

          {tuitionDebtBlocked && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{blockReason || 'Tài khoản đang bị tạm khóa đăng ký học phần do còn công nợ học phí.'}</span>
            </div>
          )}

          {/* Thanh lọc Đợt đăng ký & Chế độ (HỌC MỚI / HỌC LẠI / HỌC CẢI THIỆN) */}
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-gray-700 whitespace-nowrap">Đợt đăng ký:</label>
                  <select
                    value={selectedPeriod?.id || ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedPeriodId(nextId);
                      setSelectedCourseId('');
                      const targetP = selectablePeriods.find((p) => p.id === nextId);
                      if (targetP) {
                        fetchAvailableClasses(searchTerm, targetP.academicYear, targetP.semester);
                      }
                    }}
                    className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    {selectablePeriods.length === 0 ? (
                      <option value="">Chưa có đợt đăng ký</option>
                    ) : (
                      selectablePeriods.map((p) => (
                        <option key={p.id} value={p.id}>
                          HK{p.semester} ({p.academicYear}) — {p.name}{' '}
                          {p.status === 'OPEN' ? '(Đang mở)' : p.status === 'UPCOMING' ? '(Sắp mở)' : '(Đã đóng)'}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {!isAdmin && (
                  <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                    {(
                      [
                        { id: 'NEW', label: 'HỌC MỚI' },
                        { id: 'RETAKE', label: 'HỌC LẠI' },
                        { id: 'IMPROVE', label: 'HỌC CẢI THIỆN' },
                      ] as const
                    ).map((mode) => (
                      <label
                        key={mode.id}
                        className={`inline-flex items-center gap-1.5 cursor-pointer select-none ${
                          registrationMode === mode.id ? 'text-rose-700' : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        <input
                          type="radio"
                          name="registrationMode"
                          checked={registrationMode === mode.id}
                          onChange={() => {
                            setRegistrationMode(mode.id);
                            setSelectedCourseId('');
                          }}
                          className="h-3.5 w-3.5 text-blue-600 focus:ring-blue-500"
                        />
                        {mode.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  fetchAvailableClasses(
                    searchTerm,
                    selectedPeriod?.academicYear,
                    selectedPeriod?.semester
                  );
                }}
                className="relative w-full lg:w-80"
              >
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm mã môn, tên môn, mã lớp..."
                  className="w-full pl-9 pr-16 py-1.5 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="absolute right-1 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 cursor-pointer"
                >
                  Tìm
                </button>
              </form>
            </div>

            {!isAdmin && curriculumCourseMap.size > 0 && (
              <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                <span className="text-gray-500">
                  Mặc định hiển thị học phần thuộc <strong>Chương trình khung</strong> và ẩn các môn bạn đang theo học.
                </span>
                <label className="inline-flex items-center gap-2 font-semibold text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeOutsideCurriculum}
                    onChange={(e) => {
                      setIncludeOutsideCurriculum(e.target.checked);
                      setSelectedCourseId('');
                    }}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  Xem thêm môn ngoài CTĐT
                </label>
              </div>
            )}

            {!isAdmin && selectedPeriod && !isSelectedPeriodOpen && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Đợt <strong>HK{selectedPeriod.semester} ({selectedPeriod.academicYear})</strong> hiện ở trạng thái{' '}
                  <strong>{selectedPeriod.status === 'UPCOMING' ? 'Sắp mở' : 'Đã đóng'}</strong>. Bạn chỉ có thể xem danh sách dự kiến; thao tác Đăng ký / Hủy môn chỉ mở trong đợt đang hoạt động.
                </span>
              </div>
            )}
          </div>

          {/* Bảng 1: MÔN HỌC PHẦN ĐANG CHỜ ĐĂNG KÝ (Mỗi môn chỉ hiện 1 dòng) */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3 bg-sky-600 text-white flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Môn Học Phần Đang Chờ Đăng Ký
              </h3>
              <span className="text-xs font-semibold text-sky-100">
                {waitingCourseRows.length} môn học phần
              </span>
            </div>
            {loadingClasses ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải danh sách môn học phần...</div>
            ) : waitingCourseRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                {registrationMode === 'RETAKE'
                  ? 'Không có môn học phần nào cần học lại đang mở lớp trong đợt này.'
                  : registrationMode === 'IMPROVE'
                  ? 'Không có môn học phần nào đã đạt để đăng ký học cải thiện trong đợt này.'
                  : 'Hiện chưa có môn học phần phù hợp đang mở lớp trong đợt đã chọn.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sky-700 text-white font-semibold">
                      <th className="py-2.5 px-3 text-center w-10">Chọn</th>
                      <th className="py-2.5 px-3 text-center w-12">STT</th>
                      <th className="py-2.5 px-3">Mã HP</th>
                      <th className="py-2.5 px-3">Tên Môn Học</th>
                      <th className="py-2.5 px-3 text-center">TC</th>
                      <th className="py-2.5 px-3 text-center">Bắt Buộc</th>
                      <th className="py-2.5 px-3">Học Phần Tiên Quyết</th>
                      <th className="py-2.5 px-3 text-center">Số Lớp Mở</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {waitingCourseRows.map((row, idx) => {
                      const isSelected = selectedCourseId === row.courseId;
                      return (
                        <tr
                          key={row.courseId}
                          onClick={() => setSelectedCourseId(row.courseId)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-amber-50/90 hover:bg-amber-50' : 'hover:bg-gray-50/70'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="radio"
                              name="selectedWaitingCourse"
                              checked={isSelected}
                              onChange={() => setSelectedCourseId(row.courseId)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-3.5 w-3.5 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center text-gray-500">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                            {row.courseCode}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-gray-900">{row.courseName}</div>
                            {row.curriculumSemester && (
                              <span className="inline-block mt-0.5 text-[10px] font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded">
                                HK{row.curriculumSemester} (CTĐT)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="font-bold text-gray-800">{row.credits}</div>
                            {(row.theoryCredits !== undefined || row.practiceCredits !== undefined) && (
                              <div className="text-[10px] text-gray-400">
                                {row.theoryCredits ?? row.credits} LT • {row.practiceCredits ?? 0} TH
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {row.isRequired === true ? (
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"
                                title="Học phần bắt buộc"
                              >
                                <CheckCircle className="h-3.5 w-3.5" />
                              </span>
                            ) : row.isRequired === false ? (
                              <span
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white"
                                title="Học phần tự chọn"
                              >
                                <X className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {row.prerequisites.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {row.prerequisites.map((pre) => {
                                  const met =
                                    passedCourseIds.has(pre) ||
                                    passedCourseCodes.has(String(pre).toUpperCase());
                                  return (
                                    <span
                                      key={pre}
                                      className={`font-mono px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                        met
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : 'bg-rose-50 text-rose-700'
                                      }`}
                                      title={met ? 'Đã đạt môn tiên quyết' : 'Chưa đạt môn tiên quyết'}
                                    >
                                      {pre}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                              {row.classes.length} lớp
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Bảng 2: LỚP HỌC PHẦN CHỜ ĐĂNG KÝ (Chỉ hiện khi click chọn 1 môn ở Bảng 1) */}
          {selectedCourseRow && (
            <div className="bg-white rounded-2xl border border-sky-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 bg-sky-700 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Lớp Học Phần Chờ Đăng Ký — {selectedCourseRow.courseCode} ({selectedCourseRow.courseName})
                </h3>
                {!isAdmin && (
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hideConflicts}
                      onChange={(e) => setHideConflicts(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white text-blue-600 focus:ring-blue-500"
                    />
                    HIỂN THỊ LỚP HỌC PHẦN KHÔNG TRÙNG LỊCH
                  </label>
                )}
              </div>

              {selectedCourseOpenClasses.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  Không còn lớp học phần nào của môn này không trùng lịch với các lớp bạn đã đăng ký.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 font-semibold">
                        <th className="py-3 px-3 text-center w-12">STT</th>
                        <th className="py-3 px-3">Mã LHP</th>
                        <th className="py-3 px-3">Giảng Viên & Lịch Lý Thuyết</th>
                        <th className="py-3 px-3">Chọn Nhóm Thực Hành (Nếu có)</th>
                        <th className="py-3 px-3 text-center">Sĩ Số Lớp</th>
                        <th className="py-3 px-3 text-center">Trạng Thái</th>
                        <th className="py-3 px-3 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {selectedCourseOpenClasses.map((item, idx) => {
                        const isFull = item.enrolledCount >= item.maxCapacity;
                        const isConflict = isScheduleConflicting(item);
                        const isBusy = enrollingClassId === item.id;
                        const practiceGroups = item.practiceGroups || [];
                        const hasPracticeGroups = Boolean(item.requiresPracticeGroup && practiceGroups.length > 0);
                        const visibleGroups = hideConflicts
                          ? practiceGroups.filter((pg) => !isPracticeGroupConflicting(pg))
                          : practiceGroups;
                        const selectedPgId = selectedPracticeGroupByClass[item.id] || '';
                        const selectedPg = practiceGroups.find((pg) => pg.id === selectedPgId) || null;
                        const isSelectedPgInvalid = hasPracticeGroups
                          ? !selectedPg ||
                            selectedPg.enrolledCount >= selectedPg.maxCapacity ||
                            selectedPg.canEnroll === false
                          : false;
                        const isDisabled =
                          !isSelectedPeriodOpen ||
                          (!item.isEnrolled &&
                            (item.canEnroll === false ||
                              isFull ||
                              tuitionDebtBlocked ||
                              isSelectedPgInvalid));
                        const theorySchedules = (item.schedules || []).filter(
                          (s) => s.sessionType !== 'PRACTICE'
                        );

                        return (
                          <tr key={item.id} className="hover:bg-gray-50/60 transition align-top">
                            <td className="py-3 px-3 text-center text-gray-500">{idx + 1}</td>
                            <td className="py-3 px-3 font-mono font-bold text-blue-700">{item.code}</td>
                            <td className="py-3 px-3 text-gray-700 space-y-1.5">
                              <div className="font-semibold text-gray-900">GV LT: {getTeacherName(item)}</div>
                              {theorySchedules.length > 0 ? (
                                <div className="space-y-1">
                                  {theorySchedules.map((s, sIdx) => (
                                    <div key={sIdx} className="flex flex-wrap items-center gap-1">
                                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                                        {s.type === 'ONLINE' ? 'LT Online' : 'Lý thuyết'}
                                      </span>
                                      <span>
                                        {s.dayOfWeek !== undefined
                                          ? `Thứ ${s.dayOfWeek === 0 ? 'CN' : s.dayOfWeek + 1} • `
                                          : ''}
                                        {s.shift} ({s.room})
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-gray-600">
                                  {item.theoryScheduleSummary ||
                                    item.scheduleSummary ||
                                    'Chưa xếp lịch lý thuyết cụ thể'}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 min-w-[260px]">
                              {!hasPracticeGroups ? (
                                <span className="text-gray-400">Không chia nhóm thực hành</span>
                              ) : visibleGroups.length === 0 ? (
                                <span className="text-rose-600 font-medium">
                                  Tất cả nhóm TH đều bị trùng lịch
                                </span>
                              ) : (
                                <div className="space-y-1.5">
                                  {visibleGroups.map((pg) => {
                                    const pgFull = pg.enrolledCount >= pg.maxCapacity;
                                    const pgConflict = isPracticeGroupConflicting(pg);
                                    const pgDisabled = pgFull || pg.canEnroll === false;
                                    const pgTeacher =
                                      pg.teacher?.fullName || pg.teacher?.user?.profile?.fullName;
                                    const checked = selectedPgId === pg.id;

                                    return (
                                      <label
                                        key={pg.id}
                                        className={`flex items-start gap-2 rounded-lg border p-2 text-[11px] transition ${
                                          checked
                                            ? 'border-blue-500 bg-blue-50/70'
                                            : pgDisabled
                                            ? 'border-gray-200 bg-gray-50 opacity-65 cursor-not-allowed'
                                            : 'border-gray-200 bg-white hover:border-blue-300 cursor-pointer'
                                        }`}
                                      >
                                        <input
                                          type="radio"
                                          name={`pg-${item.id}`}
                                          checked={checked}
                                          disabled={pgDisabled}
                                          onChange={() =>
                                            setSelectedPracticeGroupByClass((prev) => ({
                                              ...prev,
                                              [item.id]: pg.id,
                                            }))
                                          }
                                          className="mt-0.5 h-3.5 w-3.5 text-blue-600 focus:ring-blue-500"
                                        />
                                        <div className="flex-1 space-y-0.5">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-gray-900">
                                              {pg.code} — {pg.name}
                                            </span>
                                            <span
                                              className={`font-semibold ${
                                                pgFull ? 'text-rose-600' : 'text-emerald-700'
                                              }`}
                                            >
                                              {pg.enrolledCount}/{pg.maxCapacity}
                                            </span>
                                          </div>
                                          <div className="text-gray-600">
                                            {pg.scheduleSummary ||
                                              (pg.schedules && pg.schedules.length > 0
                                                ? pg.schedules
                                                    .map((s) => `${s.shift} (${s.room})`)
                                                    .join('; ')
                                                : 'Chưa xếp lịch thực hành')}
                                          </div>
                                          {pgTeacher && (
                                            <div className="text-gray-400">GV TH: {pgTeacher}</div>
                                          )}
                                          {(pgConflict || pg.disabledReason) && (
                                            <div className="text-[10px] font-semibold text-rose-600">
                                              {pg.disabledReason || 'Trùng lịch học'}
                                            </div>
                                          )}
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-semibold">
                              <span
                                className={`font-bold ${
                                  isFull ? 'text-rose-600' : 'text-blue-700'
                                }`}
                              >
                                {item.enrolledCount} / {item.maxCapacity}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center">
                              {isConflict ? (
                                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                  Trùng lịch
                                </span>
                              ) : isFull ? (
                                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                  Hết chỗ
                                </span>
                              ) : item.canEnroll === false || item.disabledReason ? (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                  Không đủ ĐK
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                  Chờ đăng ký
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              {isAdmin ? (
                                <span className="text-gray-400 italic">Chỉ SV tự đăng ký</span>
                              ) : (
                                <div className="flex flex-col items-end gap-1">
                                  <button
                                    disabled={isDisabled || isBusy}
                                    onClick={() => handleEnroll(item, selectedPgId || undefined)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                      isDisabled || isBusy
                                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                        : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                                    }`}
                                  >
                                    {isBusy ? 'Đang xử lý...' : isFull ? 'Đã Hết Chỗ' : 'Đăng Ký'}
                                  </button>
                                  {isFull && !item.isEnrolled && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleWaitlistToggle(item)}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                                        (item as any).isWaitlisted
                                          ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                          : 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                                      }`}
                                    >
                                      {(item as any).isWaitlisted
                                        ? `Rời hàng chờ${(item as any).waitlistPosition ? ` (#${(item as any).waitlistPosition})` : ''}`
                                        : 'Vào Hàng Chờ'}
                                    </button>
                                  )}
                                  {hasPracticeGroups && !selectedPg && (
                                    <span className="text-[11px] text-amber-700 text-right">
                                      Chọn nhóm TH1 hoặc TH2
                                    </span>
                                  )}
                                  {item.disabledReason && (
                                    <span className="text-[11px] text-rose-600 max-w-[200px] text-right">
                                      {item.disabledReason}
                                    </span>
                                  )}
                                </div>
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
          )}

          {/* Bảng 3: LỚP HỌC PHẦN ĐÃ ĐĂNG KÝ TRONG HỌC KỲ NÀY (Hình 3) */}
          {!isAdmin && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-3 bg-emerald-600 text-white flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Lớp Học Phần Đã Đăng Ký Trong Học Kỳ Này
                </h3>
                <span className="text-xs font-semibold text-emerald-100">
                  {enrolledClasses.length} lớp • {currentEnrolledCredits} Tín chỉ
                </span>
              </div>

              {enrolledClasses.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  Bạn chưa đăng ký lớp học phần nào trong học kỳ này.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-sky-700 text-white font-semibold">
                        <th className="py-2.5 px-3 text-center">Thao Tác</th>
                        <th className="py-2.5 px-3 text-center w-12">STT</th>
                        <th className="py-2.5 px-3">Mã LHP</th>
                        <th className="py-2.5 px-3">Tên Môn Học</th>
                        <th className="py-2.5 px-3 text-center">Số TC</th>
                        <th className="py-2.5 px-3 text-center">Nhóm TH</th>
                        <th className="py-2.5 px-3 text-center">Tính Chất</th>
                        <th className="py-2.5 px-3">Lịch Học</th>
                        <th className="py-2.5 px-3 text-center">Trạng Thái ĐK</th>
                        <th className="py-2.5 px-3 text-center">Trạng Thái LHP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {enrolledClasses.map((item, idx) => {
                        const isBusy = enrollingClassId === item.id;
                        const isSwitching = switchingGroupClassId === item.id;
                        const courseId = item.course?.id || '';
                        const curMeta = curriculumCourseMap.get(courseId);
                        const practiceGroups = item.practiceGroups || [];
                        const myGroup = practiceGroups.find(
                          (pg) => pg.id === item.myPracticeGroupId || pg.isMyGroup
                        );
                        const regStatusLabel = passedCourseIds.has(courseId)
                          ? 'Học cải thiện'
                          : failedCourseIds.has(courseId)
                          ? 'Học lại'
                          : 'Đăng ký mới';

                        return (
                          <tr key={item.id} className="hover:bg-gray-50/50 transition">
                            <td className="py-3 px-3 text-center">
                              {isSelectedPeriodOpen ? (
                                <button
                                  disabled={isBusy}
                                  onClick={() => handleUnenroll(item)}
                                  title="Hủy lớp học phần này (có thể đăng ký lại lớp khác còn chỗ)"
                                  className="bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border border-rose-200 disabled:opacity-50 cursor-pointer"
                                >
                                  {isBusy ? 'Đang hủy...' : 'Hủy'}
                                </button>
                              ) : (
                                <button
                                  disabled={isBusy}
                                  onClick={() => handleWithdraw(item)}
                                  title="Rút học phần (ghi nhận điểm W sau khi đóng đợt)"
                                  className="bg-amber-50 hover:bg-amber-100 text-amber-800 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border border-amber-200 disabled:opacity-50 cursor-pointer"
                                >
                                  {isBusy ? 'Đang rút...' : 'Rút môn (W)'}
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center text-gray-500">{idx + 1}</td>
                            <td className="py-3 px-3 font-mono font-bold text-emerald-700">{item.code}</td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-gray-900">
                                {item.course?.name || item.code}
                              </div>
                              <div className="text-[11px] text-gray-400">
                                {item.course?.code ? `${item.course.code} • ` : ''}GV: {getTeacherName(item)}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-center font-bold text-gray-800">
                              {item.course?.credits ?? 0}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {practiceGroups.length === 0 ? (
                                <span className="text-gray-400">—</span>
                              ) : isSelectedPeriodOpen && practiceGroups.length > 1 ? (
                                <select
                                  disabled={isSwitching}
                                  value={myGroup?.id || item.myPracticeGroupId || ''}
                                  onChange={(e) => handleSwitchPracticeGroup(item, e.target.value)}
                                  className="rounded-lg border border-purple-200 bg-purple-50/60 px-2 py-1 text-[11px] font-bold text-purple-800 outline-none focus:border-purple-500 disabled:opacity-50"
                                >
                                  {practiceGroups.map((pg) => {
                                    const full = pg.id !== myGroup?.id && pg.enrolledCount >= pg.maxCapacity;
                                    const conflict =
                                      pg.id !== myGroup?.id &&
                                      (pg.canEnroll === false || isPracticeGroupConflicting(pg));
                                    return (
                                      <option key={pg.id} value={pg.id} disabled={full || conflict}>
                                        {pg.code} ({pg.enrolledCount}/{pg.maxCapacity})
                                        {conflict ? ' - Trùng lịch' : full ? ' - Đầy' : ''}
                                      </option>
                                    );
                                  })}
                                </select>
                              ) : (
                                <span className="font-bold text-purple-700">
                                  {myGroup?.code || 'TH'}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {curMeta ? (
                                curMeta.isRequired ? (
                                  <span className="text-[11px] font-semibold text-blue-700">Bắt buộc</span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-amber-700">Tự chọn</span>
                                )
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-gray-600 space-y-0.5">
                              <div>
                                {item.theoryScheduleSummary ||
                                  item.scheduleSummary ||
                                  (item.schedules && item.schedules.length > 0
                                    ? item.schedules.map((s) => `${s.shift} (${s.room})`).join('; ')
                                    : 'Chưa xếp lịch cụ thể')}
                              </div>
                              {myGroup?.scheduleSummary && (
                                <div className="text-[11px] font-medium text-purple-700">
                                  {myGroup.code}: {myGroup.scheduleSummary}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center font-medium text-gray-700">
                              {regStatusLabel}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {(() => {
                                const clsStatus = String((item as any).classStatus || 'OPEN').toUpperCase();
                                return (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      clsStatus === 'CANCELLED'
                                        ? 'bg-rose-50 text-rose-700'
                                        : clsStatus === 'CONFIRMED' || clsStatus === 'COMPLETED'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-blue-50 text-blue-700'
                                    }`}
                                  >
                                    {clsStatus === 'CANCELLED'
                                      ? 'Hủy do thiếu sĩ số'
                                      : clsStatus === 'CONFIRMED'
                                      ? 'Đã chốt mở lớp'
                                      : clsStatus === 'COMPLETED'
                                      ? 'Đã kết thúc'
                                      : 'Đang mở lớp'}
                                  </span>
                                );
                              })()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtab 2: Periods View */}
      {activeSubTab === 'periods' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loadingPeriods ? (
            <div className="col-span-full bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-500">
              Đang tải danh sách đợt đăng ký...
            </div>
          ) : periods.length === 0 ? (
            <div className="col-span-full bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-400">
              Chưa có đợt đăng ký tín chỉ nào được tạo.
            </div>
          ) : (
            periods.map((p) => (
              <div key={p.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">{p.name}</h3>
                    <span className="text-xs text-gray-500 font-medium">
                      Năm học: {p.academicYear} • Học kỳ {p.semester}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                        p.status === 'OPEN'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.status === 'UPCOMING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {p.status}
                    </span>
                    {isAdmin && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePeriodStatus(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                          title={p.status === 'OPEN' ? 'Đóng đợt đăng ký' : 'Mở đợt đăng ký'}
                        >
                          {p.status === 'OPEN' ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-rose-600" />
                              <span>Đóng</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Mở</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPeriodId(p.id);
                            setPeriodForm({
                              name: p.name,
                              academicYear: p.academicYear,
                              semester: p.semester,
                              startTime: p.startTime ? p.startTime.split('T')[0] : '',
                              endTime: p.endTime ? p.endTime.split('T')[0] : '',
                              minCredits: p.minCredits,
                              maxCredits: p.maxCredits,
                            });
                            setShowPeriodModal(true);
                          }}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                        >
                          Sửa
                        </button>
                        {p.status !== 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => handleDeletePeriod(p)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-xs text-gray-600 space-y-1 bg-gray-50 p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Thời gian bắt đầu:</span>
                    <strong>{new Date(p.startTime).toLocaleDateString('vi-VN')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Thời gian kết thúc:</span>
                    <strong>{new Date(p.endTime).toLocaleDateString('vi-VN')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Giới hạn tín chỉ:</span>
                    <strong>
                      {p.minCredits} - {p.maxCredits} TC
                    </strong>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Subtab 3: Auto Enroll Batch (Admin) */}
      {activeSubTab === 'auto_batch' && isAdmin && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm max-w-2xl space-y-4">
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              Ghi Danh Tự Động Theo Lớp Sinh Hoạt (Auto-Enroll Batch)
            </h3>
            <p className="text-xs text-gray-500">
              Tự động đưa toàn bộ sinh viên của 1 Lớp Sinh Hoạt vào các Lớp Học Phần đã chọn.
            </p>
          </div>

          <form onSubmit={handleBatchSubmit} className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lớp Sinh Hoạt *</label>
              <SearchableSelect
                options={homerooms.map((h) => ({
                  value: h.id,
                  label: `${h.code} - ${h.name}`,
                  subLabel: h.cohort ? `Khóa ${h.cohort}` : undefined,
                }))}
                value={batchHomeroomId}
                onChange={setBatchHomeroomId}
                placeholder="-- Chọn Lớp Sinh Hoạt --"
                searchPlaceholder="Tìm theo mã hoặc tên lớp..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">
                Chọn các Lớp Học Phần ({batchClassIds.length} đã chọn) *
              </label>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-gray-200 divide-y divide-gray-100">
                {approvedClasses.length === 0 ? (
                  <div className="p-4 text-xs text-gray-400 text-center">Chưa có lớp học phần nào.</div>
                ) : (
                  approvedClasses.map((cls) => (
                    <label
                      key={cls.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-gray-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={batchClassIds.includes(cls.id)}
                          onChange={() => toggleBatchClass(cls.id)}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600"
                        />
                        <span className="font-mono font-semibold text-blue-700">{cls.code}</span>
                        <span className="text-gray-700">{cls.course?.name || ''}</span>
                      </div>
                      <span className="text-gray-400">
                        HK{cls.semester} ({cls.academicYear})
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={batchLoading || !batchHomeroomId || batchClassIds.length === 0}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-sm cursor-pointer"
            >
              {batchLoading ? 'Đang xử lý...' : 'Tiến Hành Ghi Danh Tự Động'}
            </button>
          </form>

          {batchReport && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2 text-xs">
              <div className="flex gap-4 font-semibold">
                <span className="text-emerald-700">Thành công: {batchReport.enrolledCount ?? 0} lượt</span>
                <span className="text-amber-700">Bỏ qua: {batchReport.skippedCount ?? 0} lượt</span>
              </div>
              {Array.isArray(batchReport.skippedDetails) && batchReport.skippedDetails.length > 0 && (
                <div className="max-h-36 overflow-y-auto divide-y divide-gray-200 bg-white rounded-lg border border-gray-200">
                  {batchReport.skippedDetails.map((d, idx) => (
                    <div key={idx} className="px-3 py-1.5 flex justify-between gap-2">
                      <span className="font-mono font-semibold">
                        {d.studentCode} → {d.classCode}
                      </span>
                      <span className="text-rose-600">{d.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtab 4: Manual Override (Admin) */}
      {activeSubTab === 'override' && isAdmin && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm max-w-xl space-y-4">
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              Can Thiệp Đăng Ký Hộ (Manual Override)
            </h3>
            <p className="text-xs text-gray-500">
              Đặc quyền quản trị viên: Ghi danh sinh viên vào lớp học phần, bỏ qua giới hạn sĩ số và thời gian đợt.
            </p>
          </div>

          <form onSubmit={handleOverrideSubmit} className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Sinh Viên *</label>
              <SearchableSelect
                options={allStudents.map((st) => ({
                  value: st.id,
                  label: `${st.studentCode || st.code || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                  subLabel: st.user?.email || st.email || '',
                }))}
                value={overrideForm.studentId}
                onChange={(val) => setOverrideForm({ ...overrideForm, studentId: val })}
                placeholder="-- Chọn Sinh Viên --"
                searchPlaceholder="Gõ MSSV hoặc họ tên..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lớp Học Phần *</label>
              <SearchableSelect
                options={allClasses.map((cls) => ({
                  value: cls.id,
                  label: `${cls.code} - ${cls.course?.name || ''}`,
                  subLabel: `HK${cls.semester} (${cls.academicYear})`,
                }))}
                value={overrideForm.classId}
                onChange={(val) => setOverrideForm({ ...overrideForm, classId: val })}
                placeholder="-- Chọn Lớp Học Phần --"
                searchPlaceholder="Gõ mã lớp hoặc tên môn..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lý do can thiệp (tuỳ chọn)</label>
              <input
                type="text"
                placeholder="Vd: Bổ sung theo đơn xin học ghép..."
                value={overrideForm.reason}
                onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={overrideLoading || !overrideForm.studentId || !overrideForm.classId}
              className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-sm cursor-pointer"
            >
              {overrideLoading ? 'Đang xử lý...' : 'Xác Nhận Can Thiệp Đăng Ký'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Tạo Đợt Đăng Ký Mới */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Tạo Đợt Đăng Ký Tín Chỉ</h3>
              <button onClick={() => setShowPeriodModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePeriodSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Tên đợt đăng ký</label>
                <input
                  required
                  type="text"
                  placeholder="Vd: Đợt 1 HK1 2026-2027"
                  value={periodForm.name}
                  onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Năm học</label>
                  <input
                    required
                    type="text"
                    value={periodForm.academicYear}
                    onChange={(e) => setPeriodForm({ ...periodForm, academicYear: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Học kỳ</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={3}
                    value={periodForm.semester}
                    onChange={(e) => setPeriodForm({ ...periodForm, semester: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Bắt đầu</label>
                  <input
                    required
                    type="date"
                    value={periodForm.startTime}
                    onChange={(e) => setPeriodForm({ ...periodForm, startTime: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Kết thúc</label>
                  <input
                    required
                    type="date"
                    value={periodForm.endTime}
                    onChange={(e) => setPeriodForm({ ...periodForm, endTime: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Min tín chỉ</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={periodForm.minCredits}
                    onChange={(e) => setPeriodForm({ ...periodForm, minCredits: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Max tín chỉ</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={periodForm.maxCredits}
                    onChange={(e) => setPeriodForm({ ...periodForm, maxCredits: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPeriodModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingPeriod}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {creatingPeriod ? 'Đang lưu...' : 'Lưu Đợt Đăng Ký'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
