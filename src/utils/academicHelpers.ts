import type { Class, Course, Department, Schedule, Teacher } from '../services/academic.service';

export const ACADEMIC_DEGREE_LABELS: Record<string, string> = {
  BACHELOR: 'Cử nhân',
  MASTER: 'Thạc sĩ',
  PHD: 'Tiến sĩ',
  ASSOC_PROF: 'Phó Giáo sư',
  PROFESSOR: 'Giáo sư',
};

export const ACADEMIC_DEGREE_SHORT: Record<string, string> = {
  BACHELOR: 'CN',
  MASTER: 'ThS',
  PHD: 'TS',
  ASSOC_PROF: 'PGS',
  PROFESSOR: 'GS',
};

/** @deprecated Backward-compatible alias for Vite HMR/stale modules */
export const ACADEMIC_TITLE_LABELS = ACADEMIC_DEGREE_LABELS;
/** @deprecated Backward-compatible alias for Vite HMR/stale modules */
export const ACADEMIC_TITLE_SHORT = ACADEMIC_DEGREE_SHORT;

export const POSITION_LABELS: Record<string, string> = {
  LECTURER: 'Giảng viên',
  HEAD_OF_DEPARTMENT: 'Trưởng Bộ môn',
  VICE_DEAN: 'Phó Khoa',
  DEAN: 'Trưởng Khoa',
};

export const CONTRACT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Cơ hữu',
  VISITING: 'Thỉnh giảng',
};

export const ASSIGNMENT_STATUS_META: Record<
  string,
  { label: string; badgeClass: string; dotClass: string }
> = {
  UNASSIGNED: {
    label: 'Chưa giao',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    dotClass: 'bg-gray-400',
  },
  DRAFT: {
    label: 'BM đang xếp (Nháp)',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
  },
  PENDING_DEAN: {
    label: 'Chờ Khoa duyệt',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  APPROVED: {
    label: 'Đã duyệt',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  REJECTED: {
    label: 'Yêu cầu sửa',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
  },
};

export function getAssignmentStatusMeta(status?: string, hasTeacher?: boolean) {
  if ((!status || status === 'UNASSIGNED') && hasTeacher) {
    return {
      label: 'Đã gán GV (Chưa duyệt)',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      dotClass: 'bg-sky-500',
    };
  }
  if (status && ASSIGNMENT_STATUS_META[status]) {
    return ASSIGNMENT_STATUS_META[status];
  }
  if (hasTeacher) {
    return ASSIGNMENT_STATUS_META.DRAFT;
  }
  return ASSIGNMENT_STATUS_META.UNASSIGNED;
}

export function getTeacherDisplayName(t: any): string {
  if (!t) return '';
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
}

export function getTeacherCode(t: any): string {
  return t?.teacherCode || t?.employeeCode || '';
}

export function getTeacherDepartmentName(t: any, departments: Department[] = []): string {
  if (typeof t?.department === 'object' && t?.department?.name) {
    return t.department.name;
  }
  if (t?.departmentId && departments.length > 0) {
    const matched = departments.find((d) => d.id === t.departmentId);
    if (matched) return matched.name;
  }
  if (typeof t?.department === 'string' && t.department.trim()) {
    return t.department;
  }
  return 'Chưa phân Bộ môn';
}

export function getTeacherQualifiedCourseIds(t: Teacher | any): string[] {
  if (!t) return [];
  if (Array.isArray(t.qualifiedCourses)) {
    return t.qualifiedCourses
      .map((q: any) => q.courseId || q.course?.id || q.id)
      .filter(Boolean);
  }
  return [];
}

export function resolveClassDepartment(
  cls: Class,
  departments: Department[],
  courses: Course[]
): Department | undefined {
  if (cls.department && typeof cls.department === 'object') return cls.department;
  const deptId = cls.departmentId || cls.course?.departmentId || courses.find((c) => c.id === cls.courseId)?.departmentId;
  if (!deptId) return undefined;
  return departments.find((d) => d.id === deptId);
}

/**
 * Checks whether assigning `teacherId` to `targetClass` causes a schedule slot clash
 * against active schedules held by that teacher in other classes.
 */
export function detectTeacherScheduleConflict(
  teacherId: string,
  targetClass: Class,
  allSchedules: Schedule[]
): Schedule | null {
  const targetSlots = (targetClass.schedules && targetClass.schedules.length > 0)
    ? targetClass.schedules
    : allSchedules.filter((s) => s.classId === targetClass.id && s.status !== 'SUSPENDED');

  if (targetSlots.length === 0) return null;

  const teacherOtherSlots = allSchedules.filter((s) => {
    if (s.classId === targetClass.id || s.status === 'SUSPENDED') return false;
    const sTeacherId = s.classInfo?.teacherId || s.classInfo?.teacher?.id || s.class?.teacherId || s.class?.teacher?.id;
    return sTeacherId === teacherId;
  });

  for (const ts of targetSlots) {
    const tDate = (ts.date || '').split('T')[0];
    const clash = teacherOtherSlots.find(
      (os) => (os.date || '').split('T')[0] === tDate && os.shift === ts.shift
    );
    if (clash) return clash;
  }

  return null;
}

export function estimateClassHours(cls: Class): number {
  const credits = cls.course?.credits ?? 0;
  return credits * 15;
}
