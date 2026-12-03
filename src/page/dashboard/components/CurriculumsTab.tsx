import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  academicService,
  type Course,
  type Curriculum,
  type CurriculumCourseItem,
  type Department,
  type HomeroomClass,
  type Major,
  type MyCurriculumResponse,
} from '../../../services/academic.service';
import { examinationService } from '../../../services/examination.service';
import { registrationService } from '../../../services/registration.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import { SearchableSelect, type SearchableOption } from '../../../components/common/SearchableSelect';
import {
  AlertCircle,
  BookOpen,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

interface CurriculumsTabProps {
  user?: any;
}

const getItemSemester = (item: CurriculumCourseItem): number =>
  Number(item.semester ?? item.semesterNumber ?? 1) || 1;

const isItemRequired = (item: CurriculumCourseItem): boolean =>
  item.isRequired !== undefined ? Boolean(item.isRequired) : item.isCompulsory !== false;

const serializeCourses = (items: CurriculumCourseItem[]) =>
  items.map((it) => ({
    courseId: it.courseId,
    semester: getItemSemester(it),
    isRequired: isItemRequired(it),
  }));

export default function CurriculumsTab({ user: propUser }: CurriculumsTabProps = {}) {
  const user =
    propUser ||
    (() => {
      try {
        const raw = localStorage.getItem('user');
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    })();

  const isAdmin = user?.role === 'ADMIN';
  const isStudent = user?.role === 'STUDENT';

  // Admin / Teacher states
  const [majors, setMajors] = useState<Major[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [homerooms, setHomerooms] = useState<HomeroomClass[]>([]);
  const [curriculums, setCurriculums] = useState<Curriculum[]>([]);
  const [selectedMajorId, setSelectedMajorId] = useState<string>('');
  const [selectedCohort, setSelectedCohort] = useState<string>('');

  // Student states from GET /v1/academic/curriculums/my
  const [myCurriculumData, setMyCurriculumData] = useState<MyCurriculumResponse | null>(null);
  const [passedGradeKeys, setPassedGradeKeys] = useState<Set<string>>(new Set());
  const [failedCourseKeys, setFailedCourseKeys] = useState<Set<string>>(new Set());
  const [inProgressCourseKeys, setInProgressCourseKeys] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PASSED' | 'FAILED' | 'IN_PROGRESS' | 'NOT_STARTED'
  >('ALL');

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [expandedSemesters, setExpandedSemesters] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
    6: true,
    7: true,
    8: true,
  });

  // Add Course to Semester Modal (Admin)
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [targetSemester, setTargetSemester] = useState<number>(1);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [isRequired, setIsRequired] = useState<boolean>(true);
  const [includeOtherFaculties, setIncludeOtherFaculties] = useState<boolean>(false);
  const [submitLoading, setSubmitLoading] = useState(false);

  // Create Curriculum Modal (Admin Upsert)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newCurriculumForm, setNewCurriculumForm] = useState({
    name: '',
    majorId: '',
    cohort: '',
  });
  const [showCloneModal, setShowCloneModal] = useState(false);
  const [cloneForm, setCloneForm] = useState({ targetCohort: '', name: '' });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (isStudent) {
        const [res, gradesRes, schedRes, attRes, regRes] = await Promise.all([
          academicService.getMyCurriculum(),
          examinationService.getMyGrades().catch(() => null),
          academicService.getStudentMySchedule().catch(() => null),
          academicService.getMyAttendanceStats().catch(() => null),
          registrationService.getAvailableClasses().catch(() => null),
        ]);
        const payload = ((res as any)?.data ?? res) as MyCurriculumResponse;
        const myPassedIds = Array.isArray(payload?.passedCourseIds) ? payload.passedCourseIds : [];
        setMyCurriculumData({
          student: payload?.student ?? user?.student ?? null,
          curriculum: payload?.curriculum ?? null,
          earnedCredits: Number(payload?.earnedCredits ?? 0),
          passedCourseIds: myPassedIds,
        });

        const passed = new Set<string>(myPassedIds.map((id) => String(id)));
        const failed = new Set<string>();
        const inProgress = new Set<string>();

        const curriculumCourses = payload?.curriculum?.courses || [];
        const courseByName = new Map<string, { id: string; code: string }>();
        curriculumCourses.forEach((item) => {
          if (passed.has(item.courseId) && item.course?.code) {
            passed.add(String(item.course.code).toUpperCase());
          }
          if (item.course?.name) {
            courseByName.set(item.course.name.trim().toLowerCase(), {
              id: item.courseId,
              code: String(item.course.code || '').toUpperCase(),
            });
          }
        });

        const addInProgress = (cid?: string | null, ccode?: string | null, cname?: string | null) => {
          const cleanId = cid ? String(cid) : '';
          const cleanCode = ccode ? String(ccode).trim().toUpperCase() : '';
          if (cleanId && !passed.has(cleanId) && !failed.has(cleanId)) {
            inProgress.add(cleanId);
          }
          if (cleanCode && !passed.has(cleanCode) && !failed.has(cleanCode)) {
            inProgress.add(cleanCode);
          }
          if (cname) {
            const matched = courseByName.get(cname.trim().toLowerCase());
            if (matched) {
              if (!passed.has(matched.id) && !failed.has(matched.id)) inProgress.add(matched.id);
              if (matched.code && !passed.has(matched.code) && !failed.has(matched.code)) {
                inProgress.add(matched.code);
              }
            }
          }
        };

        const gradesRaw = gradesRes?.data?.data ?? gradesRes?.data;
        const gradeItems: any[] = Array.isArray(gradesRaw)
          ? gradesRaw
          : Array.isArray(gradesRaw?.grades)
          ? gradesRaw.grades
          : Array.isArray(gradesRaw?.items)
          ? gradesRaw.items
          : Array.isArray(gradesRaw?.classes)
          ? gradesRaw.classes
          : [];

        gradeItems.forEach((g: any) => {
          const cid = g.courseId || g.class?.courseId || g.class?.course?.id;
          const ccode = g.courseCode || g.class?.course?.code;
          const letter = String(g.letterGrade || '').toUpperCase();
          const score =
            g.totalScore !== undefined && g.totalScore !== null ? Number(g.totalScore) : null;
          const isPass =
            g.isPassed !== undefined
              ? Boolean(g.isPassed)
              : letter
              ? letter !== 'F'
              : score !== null
              ? score >= 4.0
              : false;

          if (isPass) {
            if (cid) passed.add(String(cid));
            if (ccode) passed.add(String(ccode).toUpperCase());
          } else {
            if (cid && !passed.has(String(cid))) failed.add(String(cid));
            if (ccode && !passed.has(String(ccode).toUpperCase())) {
              failed.add(String(ccode).toUpperCase());
            }
          }
        });

        // Nguồn 1: Thời khóa biểu chính thức
        const schedList = Array.isArray(schedRes?.data) ? schedRes.data : [];
        schedList.forEach((s: any) => {
          const c = s.classInfo?.course || s.class?.course;
          const cid = s.classInfo?.courseId || s.class?.courseId || c?.id;
          addInProgress(cid, c?.code, c?.name);
        });

        // Nguồn 2: Lớp đang theo dõi điểm danh (/attendance/my-stats)
        const attByClass = Array.isArray(attRes?.data?.byClass) ? attRes.data.byClass : [];
        attByClass.forEach((cls) => {
          const prefixCode = String(cls.classCode || '').split('_')[0];
          addInProgress(null, prefixCode, cls.courseName);
        });

        // Nguồn 3: Lớp đã ghi danh trong đợt đăng ký (/registration/available-classes)
        const regPayload = regRes?.data?.data ?? (regRes?.data as any);
        const regClasses: any[] = Array.isArray(regPayload?.classes) ? regPayload.classes : [];
        regClasses.forEach((cls: any) => {
          if (cls.isEnrolled) {
            addInProgress(cls.course?.id, cls.course?.code, cls.course?.name);
          }
        });

        setPassedGradeKeys(passed);
        setFailedCourseKeys(failed);
        setInProgressCourseKeys(inProgress);
      } else {
        const [majorsRes, coursesRes, curRes, deptsRes, homeroomsRes] = await Promise.all([
          academicService.getMajors(),
          academicService.getCourses(),
          academicService.getCurriculums(),
          academicService.getDepartments().catch(() => ({ data: [] as Department[] })),
          academicService.getHomerooms().catch(() => ({ data: [] as HomeroomClass[] })),
        ]);

        const loadedMajors = Array.isArray(majorsRes?.data) ? majorsRes.data : [];
        const loadedCourses = Array.isArray(coursesRes?.data) ? coursesRes.data : [];
        const loadedCurriculums = Array.isArray(curRes?.data) ? curRes.data : [];
        const loadedDepartments = Array.isArray(deptsRes?.data) ? deptsRes.data : [];
        const loadedHomerooms = Array.isArray(homeroomsRes?.data) ? homeroomsRes.data : [];

        setMajors(loadedMajors);
        setCourses(loadedCourses);
        setCurriculums(loadedCurriculums);
        setDepartments(loadedDepartments);
        setHomerooms(loadedHomerooms);

        setSelectedMajorId((prevMajor) => {
          const validMajor =
            prevMajor && loadedMajors.some((m) => m.id === prevMajor)
              ? prevMajor
              : loadedMajors.find((m) => loadedCurriculums.some((c) => c.majorId === m.id))?.id ||
                loadedMajors[0]?.id ||
                '';

          const cohortsForMajor = loadedCurriculums
            .filter((c) => c.majorId === validMajor && c.cohort)
            .map((c) => String(c.cohort));

          setSelectedCohort((prevCohort) =>
            prevCohort && cohortsForMajor.includes(prevCohort)
              ? prevCohort
              : cohortsForMajor[0] || ''
          );

          return validMajor;
        });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải dữ liệu khung chương trình đào tạo.'),
      });
    } finally {
      setLoading(false);
    }
  }, [isStudent, user?.student]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const availableCohorts = useMemo(() => {
    if (isStudent || !selectedMajorId) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    curriculums
      .filter((c) => c.majorId === selectedMajorId)
      .forEach((c) => {
        const ch = c.cohort ? String(c.cohort) : '';
        if (ch && !seen.has(ch)) {
          seen.add(ch);
          result.push(ch);
        }
      });
    return result;
  }, [isStudent, curriculums, selectedMajorId]);

  const handleMajorChange = (majorId: string) => {
    setSelectedMajorId(majorId);
    const firstCohort =
      curriculums.find((c) => c.majorId === majorId && c.cohort)?.cohort || '';
    setSelectedCohort(String(firstCohort));
  };

  const currentCurriculum = useMemo(() => {
    if (isStudent) return myCurriculumData?.curriculum || null;
    if (!curriculums.length) return null;
    if (selectedMajorId && selectedCohort) {
      const exact = curriculums.find(
        (c) => c.majorId === selectedMajorId && String(c.cohort || '') === selectedCohort
      );
      if (exact) return exact;
    }
    if (selectedMajorId) {
      return curriculums.find((c) => c.majorId === selectedMajorId) || null;
    }
    return curriculums[0] || null;
  }, [isStudent, myCurriculumData, curriculums, selectedMajorId, selectedCohort]);

  const studentInfo = myCurriculumData?.student || user?.student || null;

  const passedCourseIdSet = useMemo(() => {
    const merged = new Set<string>(myCurriculumData?.passedCourseIds || []);
    passedGradeKeys.forEach((k) => merged.add(k));
    return merged;
  }, [myCurriculumData, passedGradeKeys]);

  const getCourseProgressStatus = useCallback(
    (item: CurriculumCourseItem): 'PASSED' | 'FAILED' | 'IN_PROGRESS' | 'NOT_STARTED' => {
      const code = item.course?.code ? String(item.course.code).toUpperCase() : '';
      if (passedCourseIdSet.has(item.courseId) || (code && passedCourseIdSet.has(code))) {
        return 'PASSED';
      }
      if (failedCourseKeys.has(item.courseId) || (code && failedCourseKeys.has(code))) {
        return 'FAILED';
      }
      if (inProgressCourseKeys.has(item.courseId) || (code && inProgressCourseKeys.has(code))) {
        return 'IN_PROGRESS';
      }
      return 'NOT_STARTED';
    },
    [passedCourseIdSet, failedCourseKeys, inProgressCourseKeys]
  );

  const studentProgressCounts = useMemo(() => {
    const items = currentCurriculum?.courses || [];
    let passed = 0;
    let failed = 0;
    let inProgress = 0;
    let notStarted = 0;
    items.forEach((it) => {
      const matchedCourse = it.course || courses.find((c) => c.id === it.courseId);
      const st = getCourseProgressStatus({ ...it, course: matchedCourse });
      if (st === 'PASSED') passed += 1;
      else if (st === 'FAILED') failed += 1;
      else if (st === 'IN_PROGRESS') inProgress += 1;
      else notStarted += 1;
    });
    return {
      total: items.length,
      passed,
      failed,
      inProgress,
      notStarted,
    };
  }, [currentCurriculum?.courses, courses, getCourseProgressStatus]);

  const currentMajor = useMemo(() => {
    if (isStudent) {
      return currentCurriculum?.major || studentInfo?.major || null;
    }
    return currentCurriculum?.major || majors.find((m) => m.id === selectedMajorId) || null;
  }, [isStudent, currentCurriculum?.major, studentInfo?.major, majors, selectedMajorId]);

  const departmentFacultyMap = useMemo(() => {
    const map = new Map<string, { facultyId: string; facultyName?: string; deptName?: string }>();
    departments.forEach((d) => {
      map.set(d.id, {
        facultyId: d.facultyId,
        facultyName: d.faculty?.name,
        deptName: d.name,
      });
    });
    return map;
  }, [departments]);

  const currentMajorFacultyId = useMemo(
    () => currentMajor?.facultyId || currentMajor?.faculty?.id || '',
    [currentMajor]
  );

  const existingCohorts = useMemo(() => {
    const set = new Set<string>();
    homerooms.forEach((h) => {
      const ch = String(h.cohort || '').trim();
      if (ch) set.add(ch);
    });
    curriculums.forEach((c) => {
      const ch = String(c.cohort || '').trim();
      if (ch) set.add(ch);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [homerooms, curriculums]);

  const majorOptions: SearchableOption[] = useMemo(
    () =>
      majors.map((m) => ({
        value: m.id,
        label: `${m.name} (${m.code})`,
        subLabel: m.faculty?.name ? `Khoa: ${m.faculty.name}` : undefined,
      })),
    [majors]
  );

  const existingCurriculumCourseIds = useMemo(
    () => new Set((currentCurriculum?.courses || []).map((it) => it.courseId)),
    [currentCurriculum?.courses]
  );

  const filteredAddCourses = useMemo(() => {
    return courses.filter((c) => {
      if (includeOtherFaculties || !currentMajorFacultyId) return true;
      const deptMeta = c.departmentId ? departmentFacultyMap.get(c.departmentId) : undefined;
      const courseFacultyId = c.department?.facultyId || deptMeta?.facultyId || '';
      return courseFacultyId === currentMajorFacultyId;
    });
  }, [courses, includeOtherFaculties, currentMajorFacultyId, departmentFacultyMap]);

  const addCourseOptions: SearchableOption[] = useMemo(
    () =>
      filteredAddCourses.map((c) => {
        const deptMeta = c.departmentId ? departmentFacultyMap.get(c.departmentId) : undefined;
        const deptName = c.department?.name || deptMeta?.deptName;
        const facName = c.department?.faculty?.name || deptMeta?.facultyName;
        const alreadyInCurriculum = existingCurriculumCourseIds.has(c.id);
        return {
          value: c.id,
          label: `${c.code} - ${c.name} (${c.credits} TC)`,
          subLabel: [deptName ? `BM ${deptName}` : null, facName ? `Khoa ${facName}` : null]
            .filter(Boolean)
            .join(' • ') || undefined,
          disabled: alreadyInCurriculum,
          disabledReason: alreadyInCurriculum ? 'Đã có trong khung' : undefined,
        };
      }),
    [filteredAddCourses, departmentFacultyMap, existingCurriculumCourseIds]
  );

  const semesterCoursesMap = useMemo(() => {
    const map: Record<number, CurriculumCourseItem[]> = {};
    for (let i = 1; i <= 8; i++) map[i] = [];

    if (currentCurriculum?.courses) {
      currentCurriculum.courses.forEach((item) => {
        const sem = getItemSemester(item);
        if (!map[sem]) map[sem] = [];
        const matchedCourse = item.course || courses.find((c) => c.id === item.courseId);
        map[sem].push({
          ...item,
          course: matchedCourse,
        });
      });
    }
    return map;
  }, [currentCurriculum, courses]);

  const totalCreditsAllocated = useMemo(() => {
    if (!currentCurriculum?.courses) return 0;
    return currentCurriculum.courses.reduce((sum, item) => {
      const c = item.course || courses.find((x) => x.id === item.courseId);
      return sum + Number(c?.credits ?? 0);
    }, 0);
  }, [currentCurriculum, courses]);

  const totalCurriculumCredits = currentCurriculum?.totalCredits ?? totalCreditsAllocated;
  const totalCurriculumCourses =
    currentCurriculum?.totalCourses ?? currentCurriculum?.courses?.length ?? 0;

  const toggleSemester = (sem: number) => {
    setExpandedSemesters((prev) => ({ ...prev, [sem]: !prev[sem] }));
  };

  const openAddCourseModal = (sem: number) => {
    if (!isAdmin) return;
    setIncludeOtherFaculties(false);
    const eligibleInFaculty = courses.filter((c) => {
      if (existingCurriculumCourseIds.has(c.id)) return false;
      if (!currentMajorFacultyId) return true;
      const deptMeta = c.departmentId ? departmentFacultyMap.get(c.departmentId) : undefined;
      const courseFacultyId = c.department?.facultyId || deptMeta?.facultyId || '';
      return courseFacultyId === currentMajorFacultyId;
    });
    const firstAvailable =
      eligibleInFaculty[0] ||
      courses.find((c) => !existingCurriculumCourseIds.has(c.id)) ||
      courses[0];
    setTargetSemester(sem);
    setSelectedCourseId(firstAvailable?.id || '');
    setIsRequired(true);
    setShowAddCourseModal(true);
  };

  useEffect(() => {
    if (!showAddCourseModal) return;
    const enabledOptions = addCourseOptions.filter((opt) => !opt.disabled);
    if (!enabledOptions.some((opt) => opt.value === selectedCourseId)) {
      setSelectedCourseId(enabledOptions[0]?.value || '');
    }
  }, [showAddCourseModal, addCourseOptions, selectedCourseId]);

  const handleCreateCurriculum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const trimmedName = newCurriculumForm.name.trim();
    const trimmedCohort = newCurriculumForm.cohort.trim();
    if (!newCurriculumForm.majorId || !trimmedCohort || !trimmedName) {
      setMessage({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Tên khung chương trình, Ngành đào tạo và Khóa áp dụng.',
      });
      return;
    }

    const duplicateCur = curriculums.find(
      (c) =>
        c.majorId === newCurriculumForm.majorId &&
        String(c.cohort || '').trim().toUpperCase() === trimmedCohort.toUpperCase()
    );
    if (
      duplicateCur &&
      !window.confirm(
        `Khung đào tạo "${duplicateCur.name}" đã tồn tại cho Ngành & Khóa ${trimmedCohort} (${duplicateCur.courses?.length || 0} môn). Bạn có chắc chắn muốn tạo lại khung rỗng đè lên không?`
      )
    ) {
      return;
    }

    setSubmitLoading(true);
    setMessage(null);
    try {
      const res = await academicService.upsertCurriculum({
        majorId: newCurriculumForm.majorId,
        cohort: trimmedCohort,
        name: trimmedName,
        courses: [],
      });
      setShowCreateModal(false);
      setSelectedMajorId(newCurriculumForm.majorId);
      setSelectedCohort(res?.data?.cohort || trimmedCohort);
      setMessage({
        type: 'success',
        text: res?.message || `Đã lưu khung đào tạo "${trimmedName}" cho khóa ${trimmedCohort}!`,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tạo khung đào tạo mới.'),
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleCloneCurriculum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !currentCurriculum) return;
    const targetCohort = cloneForm.targetCohort.trim();
    const name = cloneForm.name.trim();
    if (!targetCohort || !name) return;

    setSubmitLoading(true);
    setMessage(null);
    try {
      const res = await academicService.cloneCurriculum(currentCurriculum.id, {
        targetMajorId: currentCurriculum.majorId,
        targetCohort,
        name,
      });
      setShowCloneModal(false);
      setSelectedCohort(res?.data?.cohort || targetCohort);
      setMessage({
        type: 'success',
        text: res?.message || `Đã nhân bản khung chương trình sang khóa ${targetCohort}!`,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể nhân bản khung đào tạo.'),
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleDeleteCurriculum = async () => {
    if (!isAdmin || !currentCurriculum) return;
    if (
      !window.confirm(
        `Xóa toàn bộ khung đào tạo "${currentCurriculum.name}" (Khóa ${currentCurriculum.cohort})?`
      )
    ) {
      return;
    }
    setSubmitLoading(true);
    setMessage(null);
    try {
      await academicService.deleteCurriculum(currentCurriculum.id);
      setMessage({ type: 'success', text: 'Đã xóa khung chương trình đào tạo.' });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa khung chương trình đào tạo.'),
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !currentCurriculum || !selectedCourseId) return;

    const existingCourses = currentCurriculum.courses || [];
    if (existingCourses.some((item) => item.courseId === selectedCourseId)) {
      setMessage({
        type: 'error',
        text: 'Môn học này đã tồn tại trong khung chương trình đào tạo hiện tại.',
      });
      return;
    }

    const cohort = String(currentCurriculum.cohort || selectedCohort || '').trim();
    if (!cohort) {
      setMessage({
        type: 'error',
        text: 'Khung chương trình chưa có thông tin Khóa (cohort) để cập nhật.',
      });
      return;
    }

    setSubmitLoading(true);
    setMessage(null);
    try {
      const nextCourses = [
        ...serializeCourses(existingCourses),
        {
          courseId: selectedCourseId,
          semester: Number(targetSemester),
          isRequired,
        },
      ];
      const res = await academicService.upsertCurriculum({
        majorId: currentCurriculum.majorId,
        cohort,
        name: currentCurriculum.name,
        courses: nextCourses,
      });
      setShowAddCourseModal(false);
      setMessage({
        type: 'success',
        text: res?.message || `Đã thêm môn học vào Học kỳ ${targetSemester}!`,
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể thêm môn học vào khung chương trình.'),
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleRemoveCourse = async (courseItem: CurriculumCourseItem) => {
    if (!isAdmin || !currentCurriculum) return;
    if (
      !window.confirm(
        `Bạn có chắc muốn xóa môn "${courseItem.course?.name || courseItem.courseId}" khỏi khung chương trình?`
      )
    ) {
      return;
    }

    const cohort = String(currentCurriculum.cohort || selectedCohort || '').trim();
    if (!cohort) {
      setMessage({
        type: 'error',
        text: 'Khung chương trình chưa có thông tin Khóa (cohort) để cập nhật.',
      });
      return;
    }

    setMessage(null);
    try {
      const remaining = serializeCourses(
        (currentCurriculum.courses || []).filter((item) => item.courseId !== courseItem.courseId)
      );
      const res = await academicService.upsertCurriculum({
        majorId: currentCurriculum.majorId,
        cohort,
        name: currentCurriculum.name,
        courses: remaining,
      });
      setMessage({
        type: 'success',
        text: res?.message || 'Đã xóa môn học khỏi khung chương trình!',
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa môn học khỏi khung chương trình.'),
      });
    }
  };

  const renderGroupRows = (
    groupTitle: string,
    items: CurriculumCourseItem[],
    startIndex: number
  ) => {
    if (items.length === 0) return null;
    const groupCredits = items.reduce((sum, it) => sum + Number(it.course?.credits ?? 0), 0);

    return (
      <>
        <tr className="bg-sky-50/70 border-y border-sky-100">
          <td colSpan={isStudent ? 5 : 4} className="py-2 px-3 text-xs font-bold text-sky-900 uppercase">
            {groupTitle}
          </td>
          <td className="py-2 px-3 text-center text-xs font-bold text-sky-900">
            Tổng TC: {groupCredits}
          </td>
          {isStudent && <td />}
          {isAdmin && <td />}
        </tr>
        {items.map((item, idx) => {
          const course = item.course;
          const required = isItemRequired(item);
          const progressStatus = isStudent ? getCourseProgressStatus(item) : 'NOT_STARTED';
          const rowClass = !isStudent
            ? 'hover:bg-gray-50/60 transition'
            : progressStatus === 'PASSED'
            ? 'bg-emerald-50/75 hover:bg-emerald-100/60 border-l-4 border-l-emerald-500 transition'
            : progressStatus === 'FAILED'
            ? 'bg-rose-50/85 hover:bg-rose-100/70 border-l-4 border-l-rose-500 transition'
            : progressStatus === 'IN_PROGRESS'
            ? 'bg-sky-50/75 hover:bg-sky-100/60 border-l-4 border-l-sky-500 transition'
            : 'bg-white hover:bg-gray-50/70 border-l-4 border-l-transparent transition';

          return (
            <tr key={item.id || `${item.courseId}-${idx}`} className={rowClass}>
              <td className="py-2.5 px-3 text-center text-gray-500">{startIndex + idx + 1}</td>
              <td className="py-2.5 px-3 font-mono font-bold text-blue-600">
                {course?.code || item.courseId}
              </td>
              <td className="py-2.5 px-3">
                <div className="font-medium text-gray-900">
                  {course?.name || 'Môn học chưa xác định'}
                </div>
                {course?.department?.name && (
                  <div className="text-[11px] text-gray-400">
                    Bộ môn: {course.department.name}
                  </div>
                )}
              </td>
              <td className="py-2.5 px-3 text-gray-500">
                {course?.prerequisites && course.prerequisites.length > 0 ? (
                  <span className="font-mono text-gray-700">{course.prerequisites.join(', ')}</span>
                ) : (
                  <span className="text-gray-400">—</span>
                )}
              </td>
              <td className="py-2.5 px-3 text-center">
                <span className="font-bold text-emerald-700">
                  {course?.credits ?? 0}
                </span>
              </td>
              <td className="py-2.5 px-3 text-center">
                {required ? (
                  <span className="text-[11px] font-semibold text-blue-700">Bắt buộc</span>
                ) : (
                  <span className="text-[11px] font-semibold text-amber-700">Tự chọn</span>
                )}
              </td>
              {isStudent && (
                <td className="py-2.5 px-3 text-center">
                  {progressStatus === 'PASSED' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <CheckCircle className="h-3.5 w-3.5" /> Đã đạt
                    </span>
                  ) : progressStatus === 'FAILED' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                      <X className="h-3.5 w-3.5" /> Đang nợ
                    </span>
                  ) : progressStatus === 'IN_PROGRESS' ? (
                    <span className="text-xs font-semibold text-sky-700">Đang học</span>
                  ) : (
                    <span className="text-xs text-gray-400">Chưa học</span>
                  )}
                </td>
              )}
              {isAdmin && (
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleRemoveCourse(item)}
                    className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                    title="Xóa môn khỏi kỳ này"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              )}
            </tr>
          );
        })}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={isStudent ? 'Tra Cứu Chương Trình Khung' : 'Khung Chương Trình Đào Tạo'}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Curriculums' },
        ]}
        actionLabel={isAdmin ? 'Thêm Khung Đào Tạo Mới' : undefined}
        onActionClick={
          isAdmin
            ? () => {
                const defaultMajorId = selectedMajorId || majors[0]?.id || '';
                const defaultMajorName =
                  majors.find((m) => m.id === defaultMajorId)?.name || 'Ngành';
                const defaultCohort = selectedCohort || 'K2026';
                setNewCurriculumForm({
                  name: `Khung Đào Tạo ${defaultCohort} - ${defaultMajorName}`,
                  majorId: defaultMajorId,
                  cohort: defaultCohort,
                });
                setShowCreateModal(true);
              }
            : undefined
        }
      />

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button
            onClick={() => setMessage(null)}
            className="text-gray-400 hover:text-gray-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-gray-100 bg-white p-12 text-center text-xs text-gray-400">
          <div className="inline-flex items-center gap-2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span>Đang tải khung chương trình đào tạo...</span>
          </div>
        </div>
      ) : (
        <>
          {/* Student Academic Banner OR Major & Cohort Filter Header */}
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-xs space-y-5">
            {isStudent ? (
              <div className="space-y-4">
                <div className="border-l-4 border-amber-500 pl-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-600">
                    Sinh viên: {user?.profile?.fullName || user?.username}
                    {studentInfo?.studentCode ? ` (${studentInfo.studentCode})` : ''}
                  </div>
                  <h3 className="text-base font-bold text-gray-900 mt-0.5">
                    {currentCurriculum?.name || 'Khung Chương Trình Đào Tạo Theo Ngành'}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-gray-700 bg-slate-50/80 border border-slate-100 rounded-xl p-3.5">
                  <div>
                    <span className="text-gray-400 block">Chuyên ngành đào tạo</span>
                    <span className="font-bold text-blue-700">
                      {currentMajor ? `${currentMajor.name} (${currentMajor.code})` : 'Chưa gán ngành'}
                    </span>
                    {currentCurriculum?.major?.faculty?.name && (
                      <span className="block text-[11px] text-gray-500 mt-0.5">
                        Khoa: {currentCurriculum.major.faculty.name}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-400 block">Khóa đào tạo</span>
                    <span className="font-semibold text-gray-900">
                      {currentCurriculum?.cohort || studentInfo?.cohort || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Lớp sinh hoạt</span>
                    <span className="font-semibold text-gray-900">
                      {studentInfo?.homeroomClass
                        ? `${studentInfo.homeroomClass.code} (${studentInfo.homeroomClass.name})`
                        : 'Chưa xếp lớp'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Tiến độ hoàn thành</span>
                    <span className="font-bold text-emerald-700">
                      {myCurriculumData?.earnedCredits ?? 0} / {totalCurriculumCredits} Tín chỉ
                    </span>
                    <span className="block text-[11px] text-gray-500 mt-0.5">
                      {studentProgressCounts.passed} / {totalCurriculumCourses} học phần đạt
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 shrink-0">
                    <GraduationCap className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-gray-900">
                      {currentCurriculum?.name || 'Chưa có khung đào tạo cho ngành / khóa đã chọn'}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {currentCurriculum?.major?.faculty?.name
                        ? `Khoa ${currentCurriculum.major.faculty.name} • `
                        : ''}
                      Phân bổ danh mục môn học bắt buộc & tự chọn theo 8 học kỳ chuẩn đại học.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                      Ngành:
                    </label>
                    <div className="min-w-[250px]">
                      <SearchableSelect
                        options={majorOptions}
                        value={selectedMajorId}
                        onChange={handleMajorChange}
                        placeholder="Chọn ngành đào tạo..."
                        searchPlaceholder="Tìm theo tên hoặc mã ngành..."
                        minItemsForSearch={0}
                        className="rounded-lg py-1.5"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                      Khóa:
                    </label>
                    <select
                      value={selectedCohort}
                      onChange={(e) => setSelectedCohort(e.target.value)}
                      disabled={availableCohorts.length === 0}
                      className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-800 outline-none focus:border-blue-500 focus:bg-white disabled:opacity-60"
                    >
                      {availableCohorts.length === 0 ? (
                        <option value="">Chưa có khóa</option>
                      ) : (
                        availableCohorts.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {isAdmin && currentCurriculum && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCloneForm({
                            targetCohort: '',
                            name: `${currentCurriculum.name} (Bản sao)`,
                          });
                          setShowCloneModal(true);
                        }}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                      >
                        Nhân bản
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteCurriculum}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                      >
                        Xóa khung
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-gray-100 pt-4">
              <div className="rounded-lg bg-gray-50/70 p-3">
                <p className="text-[11px] font-semibold text-gray-500 uppercase">Khóa Áp Dụng</p>
                <p className="text-lg font-bold text-gray-900 mt-0.5">
                  {currentCurriculum?.cohort || (isStudent ? studentInfo?.cohort : selectedCohort) || '—'}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50/50 p-3">
                <p className="text-[11px] font-semibold text-blue-600 uppercase">Tổng Tín Chỉ Khung</p>
                <p className="text-lg font-bold text-blue-700 mt-0.5">
                  {totalCurriculumCredits} Tín chỉ
                </p>
              </div>
              <div className="rounded-lg bg-emerald-50/50 p-3">
                <p className="text-[11px] font-semibold text-emerald-600 uppercase">
                  {isStudent ? 'Tín Chỉ Đã Đạt' : 'Đã Phân Bổ'}
                </p>
                <p className="text-lg font-bold text-emerald-700 mt-0.5">
                  {isStudent ? myCurriculumData?.earnedCredits ?? 0 : totalCreditsAllocated} Tín chỉ
                </p>
              </div>
              <div className="rounded-lg bg-purple-50/50 p-3">
                <p className="text-[11px] font-semibold text-purple-600 uppercase">Số Học Phần</p>
                <p className="text-lg font-bold text-purple-700 mt-0.5">
                  {totalCurriculumCourses} Môn học
                </p>
              </div>
            </div>

            {isStudent && currentCurriculum && (
              <div className="border-t border-gray-100 pt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-gray-700">Chú thích & Lọc trạng thái:</span>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(
                    [
                      {
                        key: 'ALL',
                        label: `Tất cả (${studentProgressCounts.total})`,
                        dotCls: 'bg-gray-700',
                        activeCls: 'bg-gray-100 text-gray-900 border-gray-400',
                      },
                      {
                        key: 'PASSED',
                        label: `Đã đạt (${studentProgressCounts.passed})`,
                        dotCls: 'bg-emerald-500',
                        activeCls: 'bg-emerald-50 text-emerald-800 border-emerald-400',
                      },
                      {
                        key: 'IN_PROGRESS',
                        label: `Đang học (${studentProgressCounts.inProgress})`,
                        dotCls: 'bg-sky-500',
                        activeCls: 'bg-sky-50 text-sky-800 border-sky-400',
                      },
                      {
                        key: 'FAILED',
                        label: `Đang nợ (${studentProgressCounts.failed})`,
                        dotCls: 'bg-rose-500',
                        activeCls: 'bg-rose-50 text-rose-800 border-rose-400',
                      },
                      {
                        key: 'NOT_STARTED',
                        label: `Chưa học (${studentProgressCounts.notStarted})`,
                        dotCls: 'bg-gray-300',
                        activeCls: 'bg-gray-100 text-gray-700 border-gray-400',
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setStatusFilter(item.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition cursor-pointer ${
                        statusFilter === item.key
                          ? item.activeCls
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-sm ${item.dotCls}`} />
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!currentCurriculum ? (
            <div className="rounded-xl border border-gray-100 bg-white p-12 text-center space-y-3">
              <BookOpen className="h-10 w-10 mx-auto text-gray-300" />
              <h4 className="text-sm font-bold text-gray-800">
                Chưa có khung chương trình đào tạo cho ngành {currentMajor?.name || 'này'}
                {!isStudent && selectedCohort ? ` (Khóa ${selectedCohort})` : ''}
              </h4>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                {isAdmin
                  ? 'Nhấn "Thêm Khung Đào Tạo Mới" để khởi tạo khung chương trình theo Ngành và Khóa học.'
                  : 'Phòng Đào tạo chưa công bố khung chương trình chuẩn cho ngành và khóa học của bạn.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => {
                const rawSemesterCourses = semesterCoursesMap[sem] || [];
                const semesterCourses =
                  isStudent && statusFilter !== 'ALL'
                    ? rawSemesterCourses.filter((i) => getCourseProgressStatus(i) === statusFilter)
                    : rawSemesterCourses;
                const requiredCourses = semesterCourses.filter((i) => isItemRequired(i));
                const electiveCourses = semesterCourses.filter((i) => !isItemRequired(i));
                const semesterCredits = rawSemesterCourses.reduce(
                  (sum, item) => sum + Number(item.course?.credits ?? 0),
                  0
                );
                const isExpanded = !!expandedSemesters[sem];

                if (isStudent && semesterCourses.length === 0) return null;

                return (
                  <div
                    key={sem}
                    className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden transition"
                  >
                    <div
                      onClick={() => toggleSemester(sem)}
                      className="flex items-center justify-between p-4 cursor-pointer bg-sky-600 text-white hover:bg-sky-700/95 select-none transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 text-white font-bold text-xs">
                          K{sem}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold">
                            HỌC KỲ {sem} (Năm thứ {Math.ceil(sem / 2)})
                          </h4>
                          <p className="text-[11px] text-sky-100">
                            {semesterCourses.length} học phần
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="rounded-md bg-white/20 px-2.5 py-1 text-xs font-bold">
                          Tổng số TC: {semesterCredits}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openAddCourseModal(sem);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-white text-sky-700 px-2.5 py-1 text-xs font-semibold hover:bg-sky-50 transition cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Thêm Môn Kỳ {sem}
                          </button>
                        )}
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-white" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-white" />
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-gray-100">
                        {semesterCourses.length === 0 ? (
                          <div className="py-8 text-center text-xs text-gray-400">
                            <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
                            Chưa có môn học nào được gắn vào Học kỳ {sem}.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 uppercase text-[10px] tracking-wider font-semibold">
                                  <th className="py-2.5 px-3 text-center w-12">STT</th>
                                  <th className="py-2.5 px-3">Mã Môn Học</th>
                                  <th className="py-2.5 px-3">Tên Môn Học / Học Phần</th>
                                  <th className="py-2.5 px-3">Tiên Quyết / Học Trước</th>
                                  <th className="py-2.5 px-3 text-center">Số TC</th>
                                  <th className="py-2.5 px-3 text-center">Tính Chất</th>
                                  {isStudent && <th className="py-2.5 px-3 text-center">Trạng Thái</th>}
                                  {isAdmin && <th className="py-2.5 px-3 text-right">Thao Tác</th>}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-50">
                                {renderGroupRows('Học phần bắt buộc', requiredCourses, 0)}
                                {renderGroupRows(
                                  'Học phần tự chọn',
                                  electiveCourses,
                                  requiredCourses.length
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal Add Course to Semester (Admin Only -> Upsert) */}
      {isAdmin && showAddCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                Thêm Môn Vào Học Kỳ {targetSemester}
              </h3>
              <button
                onClick={() => setShowAddCourseModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddCourse} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-gray-700">
                    Chọn Môn Học Trong Danh Mục
                  </label>
                  <span className="text-[11px] font-medium text-gray-500">
                    {addCourseOptions.filter((o) => !o.disabled).length} môn khả dụng
                  </span>
                </div>
                <SearchableSelect
                  options={addCourseOptions}
                  value={selectedCourseId}
                  onChange={setSelectedCourseId}
                  placeholder={
                    addCourseOptions.length === 0
                      ? 'Không có môn thuộc khoa hiện tại...'
                      : 'Chọn hoặc gõ tìm mã / tên môn học...'
                  }
                  searchPlaceholder="Gõ mã môn (VD: CS101) hoặc tên môn..."
                  emptyMessage="Không tìm thấy môn học phù hợp"
                  minItemsForSearch={0}
                  required
                />
                <div className="flex items-start justify-between gap-2 pt-1">
                  <label
                    htmlFor="include-other-faculties"
                    className="inline-flex items-center gap-2 text-[11px] font-medium text-gray-600 cursor-pointer select-none"
                  >
                    <input
                      id="include-other-faculties"
                      type="checkbox"
                      checked={includeOtherFaculties}
                      onChange={(e) => setIncludeOtherFaculties(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    Mở rộng môn đại cương / khoa khác
                  </label>
                  {!includeOtherFaculties && currentMajorFacultyId && (
                    <span className="text-[11px] text-blue-600 font-medium text-right">
                      Đang lọc theo khoa{currentMajor?.faculty?.name ? ` ${currentMajor.faculty.name}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Thuộc Học Kỳ</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={targetSemester}
                  onChange={(e) => setTargetSemester(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  required
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="required-check"
                  checked={isRequired}
                  onChange={(e) => setIsRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <label
                  htmlFor="required-check"
                  className="text-xs font-medium text-gray-700 cursor-pointer"
                >
                  Môn học bắt buộc (Required Course)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-gray-100">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setShowAddCourseModal(false)}
                >
                  Hủy
                </Button>
                <Button size="sm" type="submit" isLoading={submitLoading}>
                  Lưu Vào Khung
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Create Curriculum (Admin Upsert by majorId + cohort) */}
      {isAdmin && showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                Khởi Tạo Khung Chương Trình Đào Tạo
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCurriculum} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Khung Chương Trình</label>
                <input
                  type="text"
                  value={newCurriculumForm.name}
                  onChange={(e) =>
                    setNewCurriculumForm({ ...newCurriculumForm, name: e.target.value })
                  }
                  placeholder="Ví dụ: Khung Đào Tạo K2026 - Công Nghệ Thông Tin"
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Áp Dụng Cho Ngành</label>
                <SearchableSelect
                  options={majorOptions}
                  value={newCurriculumForm.majorId}
                  onChange={(val) => setNewCurriculumForm({ ...newCurriculumForm, majorId: val })}
                  placeholder="Chọn ngành đào tạo..."
                  searchPlaceholder="Tìm theo tên hoặc mã ngành..."
                  minItemsForSearch={0}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Khóa Đào Tạo (Cohort)</label>
                <input
                  type="text"
                  list="curriculum-cohort-suggestions"
                  value={newCurriculumForm.cohort}
                  onChange={(e) =>
                    setNewCurriculumForm({ ...newCurriculumForm, cohort: e.target.value })
                  }
                  placeholder="Ví dụ: K2026, K18 hoặc K1"
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  required
                />
                <datalist id="curriculum-cohort-suggestions">
                  {existingCohorts.map((ch) => (
                    <option key={ch} value={ch} />
                  ))}
                </datalist>
                {existingCohorts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] text-gray-400">Khóa đang có trong hệ thống:</span>
                    {existingCohorts.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() =>
                          setNewCurriculumForm({ ...newCurriculumForm, cohort: ch })
                        }
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                          newCurriculumForm.cohort === ch
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-gray-400">
                  Khóa (cohort) được đối chiếu trực tiếp với Sinh viên, Lớp sinh hoạt & Biểu phí (VD: nhập K1 hoặc 1 đều khớp với khóa K1). Tổng tín chỉ tự động tính theo môn cấu hình.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-gray-100">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                >
                  Hủy
                </Button>
                <Button size="sm" type="submit" isLoading={submitLoading}>
                  Lưu Khung Chương Trình
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Clone Curriculum */}
      {isAdmin && showCloneModal && currentCurriculum && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                Nhân Bản Khung Đào Tạo ({currentCurriculum.cohort})
              </h3>
              <button
                onClick={() => setShowCloneModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCloneCurriculum} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Khóa Đào Tạo Mới (Cohort) *</label>
                <input
                  type="text"
                  required
                  value={cloneForm.targetCohort}
                  onChange={(e) => setCloneForm({ ...cloneForm, targetCohort: e.target.value })}
                  placeholder="Ví dụ: K2027"
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Khung Đào Tạo Mới *</label>
                <input
                  type="text"
                  required
                  value={cloneForm.name}
                  onChange={(e) => setCloneForm({ ...cloneForm, name: e.target.value })}
                  placeholder="Khung Đào Tạo K2027 - ..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-4 border-t border-gray-100">
                <Button variant="outline" size="sm" type="button" onClick={() => setShowCloneModal(false)}>
                  Hủy
                </Button>
                <Button size="sm" type="submit" isLoading={submitLoading}>
                  Nhân Bản Khung
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
