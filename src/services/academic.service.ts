import api from './api';

export type AcademicDegree = 'BACHELOR' | 'MASTER' | 'PHD' | 'ASSOC_PROF' | 'PROFESSOR';
export type TeacherPosition = 'LECTURER' | 'HEAD_OF_DEPARTMENT' | 'VICE_DEAN' | 'DEAN';
export type ContractType = 'FULL_TIME' | 'VISITING';
export type AssignmentApprovalStatus = 'UNASSIGNED' | 'DRAFT' | 'PENDING_DEAN' | 'APPROVED' | 'REJECTED';

export interface Student {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: string;
  cohort?: string;
  majorId?: string;
  homeroomClassId?: string;
  homeroomClass?: { id: string; code: string; name: string };
  studentCode?: string;
  status?: string;
  user?: {
    id: string;
    email?: string;
    status?: string;
    profile?: { fullName?: string };
  };
}

export interface HomeroomClass {
  id: string;
  code: string;
  name: string;
  majorId: string;
  cohort: string;
  advisorId?: string;
  major?: Major;
  advisor?: any;
  students?: any[];
  _count?: {
    students: number;
  };
}

export interface Department {
  id: string;
  code: string;
  name: string;
  description?: string;
  facultyId: string;
  faculty?: Faculty;
  headId?: string | null;
  head?: Teacher | any;
  _count?: {
    teachers?: number;
    courses?: number;
    classes?: number;
  };
}

export interface Faculty {
  id: string;
  code: string;
  name: string;
  description?: string;
  deanId?: string | null;
  viceDeanId?: string | null;
  dean?: Teacher | any;
  viceDean?: Teacher | any;
  majors?: Major[];
  departments?: Department[];
  _count?: {
    departments?: number;
    teachers?: number;
    majors?: number;
  };
}

export interface Major {
  id: string;
  code: string;
  name: string;
  facultyId: string;
  faculty?: Faculty;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  credits: number;
  description?: string;
  departmentId?: string | null;
  department?: Department;
  prerequisites?: string[];
}

export interface Teacher {
  id: string;
  userId?: string;
  teacherCode?: string;
  specialization?: string;
  facultyId?: string;
  faculty?: Faculty;
  departmentId?: string;
  department?: Department | string;
  academicDegree?: AcademicDegree | string;
  position?: TeacherPosition | string;
  contractType?: ContractType | string;
  maxTeachingHours?: number;
  status?: string;
  assignedClassesCount?: number;
  assignedHours?: number;
  remainingHours?: number;
  isOverloaded?: boolean;
  qualifiedCourses?: Array<{
    id?: string;
    teacherId?: string;
    courseId?: string;
    course?: Course;
  }>;
  classes?: Array<{ id: string; code: string; course?: { credits?: number } }>;
  user?: {
    id: string;
    username?: string;
    email?: string;
    status?: string;
    profile?: {
      fullName?: string;
      phone?: string;
      dateOfBirth?: string;
    };
  };
}

export interface Class {
  id: string;
  code: string;
  courseId: string;
  teacherId?: string | null;
  departmentId?: string | null;
  department?: Department;
  academicYear: string;
  semester: number;
  assignmentStatus?: AssignmentApprovalStatus | string;
  rejectionReason?: string | null;
  course?: Course;
  teacher?: any;
  students?: any[];
  schedules?: Schedule[];
  _count?: {
    students?: number;
    schedules?: number;
  };
}

export interface Schedule {
  id: string;
  classId: string;
  date: string;
  shift: string;
  room: string;
  type?: 'OFFLINE' | 'ONLINE' | 'EXAM' | 'EVENT';
  status?: 'ACTIVE' | 'SUSPENDED' | 'RESCHEDULED' | 'MAKEUP';
  meetingUrl?: string;
  suspensionReason?: string;
  examFormat?: 'MULTIPLE_CHOICE' | 'ESSAY' | 'PRACTICAL' | 'ORAL';
  isOfficial?: boolean;
  scheduleLabel?: 'Chính thức' | 'Dự kiến' | string;
  classInfo?: Class;
  class?: Class;
}

export interface AttendanceStats {
  PRESENT: number;
  ABSENT: number;
  EXCUSED: number;
  LATE: number;
  total: number;
}

export interface AttendanceRecord {
  id: string;
  scheduleId: string;
  studentId: string;
  status: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE';
  notes?: string;
}

export interface AttendanceResponse {
  message: string;
  data: {
    stats: AttendanceStats;
    records: AttendanceRecord[];
  };
}

export const academicService = {
  // Faculties
  getFaculties: async () => {
    const response = await api.get<{ data: Faculty[] }>('/v1/academic/faculties');
    return response.data;
  },
  createFaculty: async (data: { code: string; name: string; description?: string }) => {
    const response = await api.post<{ message: string; data: Faculty }>('/v1/academic/faculties', data);
    return response.data;
  },
  assignFacultyLeadership: async (
    facultyId: string,
    data: { deanId?: string | null; viceDeanId?: string | null }
  ) => {
    const response = await api.put<{ message: string; data: Faculty }>(
      `/v1/academic/faculties/${facultyId}/leadership`,
      data
    );
    return response.data;
  },

  // Departments (Bộ môn)
  getDepartments: async (params?: { facultyId?: string }) => {
    const response = await api.get<{ data: Department[] }>('/v1/academic/departments', { params });
    return response.data;
  },
  createDepartment: async (data: {
    code: string;
    name: string;
    facultyId: string;
    description?: string;
    headId?: string;
  }) => {
    const response = await api.post<{ message: string; data: Department }>('/v1/academic/departments', data);
    return response.data;
  },
  updateDepartment: async (
    departmentId: string,
    data: Partial<{ code: string; name: string; description?: string; facultyId?: string }>
  ) => {
    const response = await api.put<{ message: string; data: Department }>(
      `/v1/academic/departments/${departmentId}`,
      data
    );
    return response.data;
  },
  deleteDepartment: async (departmentId: string) => {
    const response = await api.delete<{ message: string }>(`/v1/academic/departments/${departmentId}`);
    return response.data;
  },
  assignDepartmentHead: async (departmentId: string, headId: string | null) => {
    const response = await api.put<{ message: string; data: Department }>(
      `/v1/academic/departments/${departmentId}/head`,
      { headId }
    );
    return response.data;
  },

  // Majors
  getMajors: async () => {
    const response = await api.get<{ data: Major[] }>('/v1/academic/majors');
    return response.data;
  },
  createMajor: async (data: { code: string; name: string; facultyId: string }) => {
    const response = await api.post<{ message: string; data: Major }>('/v1/academic/majors', data);
    return response.data;
  },

  // Courses
  getCourses: async (params?: { facultyId?: string; departmentId?: string }) => {
    const response = await api.get<{ data: Course[] }>('/v1/academic/courses', { params });
    return response.data;
  },
  createCourse: async (data: {
    code: string;
    name: string;
    credits: number;
    description?: string;
    departmentId?: string | null;
    prerequisites?: string[];
  }) => {
    const response = await api.post<{ message: string; data: Course }>('/v1/academic/courses', data);
    return response.data;
  },
  updateCourse: async (
    courseId: string,
    data: Partial<{
      code: string;
      name: string;
      credits: number;
      description?: string;
      departmentId?: string | null;
      prerequisites?: string[];
    }>
  ) => {
    const response = await api.put<{ message: string; data: Course }>(
      `/v1/academic/courses/${courseId}`,
      data
    );
    return response.data;
  },

  // Teachers & Qualifications
  getTeachers: async (params?: {
    facultyId?: string;
    departmentId?: string;
    position?: string;
    contractType?: string;
    academicDegree?: string;
    search?: string;
    academicYear?: string;
    semester?: number;
  }) => {
    const response = await api.get<{ data: Teacher[] }>('/v1/academic/teachers', { params });
    return response.data;
  },
  updateTeacher: async (
    teacherId: string,
    data: Partial<{
      facultyId: string;
      departmentId: string;
      academicDegree: string;
      position: string;
      contractType: string;
      maxTeachingHours: number;
      specialization: string;
      status: string;
      fullName: string;
      phone: string;
    }>
  ) => {
    const response = await api.put<{ message: string; data: Teacher }>(
      `/v1/academic/teachers/${teacherId}`,
      data
    );
    return response.data;
  },
  assignTeacherQualifiedCourses: async (teacherId: string, courseIds: string[]) => {
    const response = await api.put<{ message: string; data: Teacher }>(
      `/v1/academic/teachers/${teacherId}/qualified-courses`,
      { courseIds }
    );
    return response.data;
  },

  // Classes (Tier 1: Admin)
  getClasses: async (params?: {
    departmentId?: string;
    facultyId?: string;
    academicYear?: string;
    semester?: number;
    assignmentStatus?: string;
  }) => {
    const response = await api.get<{ data: Class[] }>('/v1/academic/classes', { params });
    return response.data;
  },
  createClass: async (data: {
    code: string;
    courseId: string;
    teacherId?: string;
    departmentId?: string;
    academicYear: string;
    semester: number;
  }) => {
    const response = await api.post<{ message: string; data: Class }>('/v1/academic/classes', data);
    return response.data;
  },
  assignStudentsToClass: async (classId: string, studentIds: string[]) => {
    const response = await api.post<{ message: string }>(`/v1/academic/classes/${classId}/assign-students`, { studentIds });
    return response.data;
  },
  assignHomeroomToClass: async (classId: string, homeroomClassId: string) => {
    const response = await api.post<{ message: string }>(`/v1/academic/classes/${classId}/assign-homeroom`, { homeroomClassId });
    return response.data;
  },
  autoAssignClasses: async (data: {
    courseId: string;
    academicYear: string;
    semester: number;
    studentIds: string[];
    numberOfClasses: number;
    teacherId?: string;
  }) => {
    const response = await api.post<{ message: string; data: any }>('/v1/academic/classes/auto-assign', data);
    return response.data;
  },
  updateClassTeacher: async (classId: string, teacherId: string) => {
    const response = await api.put<{ message: string; data: Class }>(`/v1/academic/classes/${classId}/teacher`, {
      teacherId,
    });
    return response.data;
  },
  assignClassesToDepartment: async (classIds: string[], departmentId: string) => {
    const response = await api.put<{
      message: string;
      data: { message: string; updatedCount: number; department: Department };
    }>('/v1/academic/classes/assign-department', { classIds, departmentId });
    return response.data;
  },
  autoAssignTeachersToAllClasses: async (params?: {
    academicYear?: string;
    semester?: number;
    departmentId?: string;
  }) => {
    const response = await api.post<{ message: string; data: any }>(
      '/v1/academic/classes/auto-assign-teachers',
      params || {}
    );
    return response.data;
  },

  // Tier 2a: Head of Department (HEAD_OF_DEPARTMENT)
  getDepartmentClasses: async (params?: {
    academicYear?: string;
    semester?: number;
    assignmentStatus?: string;
  }) => {
    const response = await api.get<{ message: string; data: Class[] }>('/v1/academic/department/classes', {
      params,
    });
    return response.data;
  },
  assignDepartmentClassTeacher: async (classId: string, teacherId: string) => {
    const response = await api.put<{
      message: string;
      data: { class: Class; newTotalHours: number; maxTeachingHours: number; warning: string | null };
    }>(`/v1/academic/department/classes/${classId}/teacher`, { teacherId });
    return response.data;
  },
  bulkAssignDepartmentClasses: async (assignments: Array<{ classId: string; teacherId: string }>) => {
    const response = await api.post<{
      message: string;
      data: { successCount: number; failedCount: number; results: any[]; errors: any[] };
    }>('/v1/academic/department/classes/bulk-assign', { assignments });
    return response.data;
  },
  autoAssignDepartmentClasses: async (params?: { academicYear?: string; semester?: number }) => {
    const response = await api.post<{ message: string; data: any }>(
      '/v1/academic/department/classes/auto-assign',
      params || {}
    );
    return response.data;
  },
  submitDepartmentApproval: async (data?: {
    classIds?: string[];
    academicYear?: string;
    semester?: number;
  }) => {
    const response = await api.post<{
      message: string;
      data: { message: string; submittedCount: number };
    }>('/v1/academic/department/classes/submit-approval', data || {});
    return response.data;
  },

  // Tier 2b: Dean / Vice Dean (DEAN / VICE_DEAN)
  getFacultyTeachingPlans: async (params?: {
    departmentId?: string;
    academicYear?: string;
    semester?: number;
    assignmentStatus?: string;
  }) => {
    const response = await api.get<{
      message: string;
      data: {
        totalClasses: number;
        summaryByStatus: Record<AssignmentApprovalStatus, number>;
        classes: Class[];
      };
    }>('/v1/academic/faculty/teaching-plans', { params });
    return response.data;
  },
  approveFacultyTeachingPlans: async (data?: {
    classIds?: string[];
    departmentId?: string;
    academicYear?: string;
    semester?: number;
  }) => {
    const response = await api.post<{
      message: string;
      data: { message: string; approvedCount: number };
    }>('/v1/academic/faculty/teaching-plans/approve', data || {});
    return response.data;
  },
  rejectFacultyTeachingPlans: async (data: { classIds: string[]; reason: string }) => {
    const response = await api.post<{
      message: string;
      data: { message: string; rejectedCount: number };
    }>('/v1/academic/faculty/teaching-plans/reject', data);
    return response.data;
  },

  // Homerooms
  getHomerooms: async () => {
    const response = await api.get<{ data: HomeroomClass[] }>('/v1/academic/homerooms');
    return response.data;
  },
  createHomeroom: async (data: { code: string; name: string; majorId: string; cohort: string; advisorId?: string }) => {
    const response = await api.post<{ message: string; data: HomeroomClass }>('/v1/academic/homerooms', data);
    return response.data;
  },
  updateHomeroomAdvisor: async (homeroomId: string, advisorId: string) => {
    try {
      const response = await api.put<{ message: string; data: HomeroomClass }>(`/v1/academic/homerooms/${homeroomId}/advisor`, { advisorId });
      return response.data;
    } catch {
      try {
        const response = await api.put<{ message: string; data: HomeroomClass }>(`/v1/academic/homerooms/${homeroomId}`, { advisorId });
        return response.data;
      } catch {
        const response = await api.patch<{ message: string; data: HomeroomClass }>(`/v1/academic/homerooms/${homeroomId}`, { advisorId });
        return response.data;
      }
    }
  },
  autoAssignAdvisorsToAllHomerooms: async () => {
    const response = await api.post<{ message: string; data: any }>('/v1/academic/homerooms/auto-assign-advisors');
    return response.data;
  },
  autoAssignHomerooms: async (data: { majorId: string; cohort: string; studentIds: string[]; numberOfClasses: number; prefix: string; suffix?: string }) => {
    const response = await api.post<{ message: string; data: any }>('/v1/academic/homerooms/auto-assign', data);
    return response.data;
  },
  autoAssignAllFreshmen: async (data?: { cohort?: string }) => {
    const response = await api.post<{ message: string; data: any }>('/v1/academic/homerooms/auto-assign-all', data || {});
    return response.data;
  },

  // Lookups
  getUnassignedHomeroomStudents: async (params?: { cohort?: string; majorId?: string }) => {
    const response = await api.get<{ data: Student[] }>('/v1/academic/students/unassigned-homeroom', { params });
    return response.data;
  },
  getUnassignedStudents: async (params?: { cohort?: string; majorId?: string; courseId?: string }) => {
    const response = await api.get<{ data: Student[] }>('/v1/academic/students/unassigned', { params });
    return response.data;
  },
  getStudents: async (params?: { homeroomClassId?: string }) => {
    const response = await api.get<{ data: Student[] }>('/v1/academic/students', { params });
    return response.data;
  },

  // Schedule
  getSchedule: async (params?: { includeTentative?: boolean }) => {
    const response = await api.get<{ data: Schedule[] }>('/v1/academic/schedule', { params });
    return response.data;
  },
  createSchedule: async (data: {
    classId: string;
    date: string;
    shift: string;
    room: string;
    type?: 'OFFLINE' | 'ONLINE' | 'EXAM' | 'EVENT';
    meetingUrl?: string;
    status?: 'ACTIVE' | 'SUSPENDED' | 'RESCHEDULED' | 'MAKEUP';
    suspensionReason?: string;
    examFormat?: 'MULTIPLE_CHOICE' | 'ESSAY' | 'PRACTICAL' | 'ORAL';
  }) => {
    const response = await api.post<{ message: string; data: Schedule }>('/v1/academic/schedule', data);
    return response.data;
  },
  bulkCreateSchedule: async (data: {
    classId: string;
    startDate: string;
    endDate: string;
    daysOfWeek: number[];
    shift: string;
    room: string;
    type?: 'OFFLINE' | 'ONLINE' | 'EXAM' | 'EVENT';
    meetingUrl?: string;
  }) => {
    const response = await api.post<{ message: string; count?: number }>('/v1/academic/schedule/bulk', data);
    return response.data;
  },
  updateScheduleStatus: async (
    scheduleId: string,
    data: { status: 'ACTIVE' | 'SUSPENDED' | 'RESCHEDULED' | 'MAKEUP'; suspensionReason?: string }
  ) => {
    const response = await api.put<{ message: string; data: Schedule }>(`/v1/academic/schedule/${scheduleId}/status`, data);
    return response.data;
  },

  // Attendance
  markAttendance: async (data: { scheduleId: string; studentId: string; status: 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE'; notes?: string }) => {
    const response = await api.post<{ message: string; data: AttendanceRecord }>('/v1/academic/attendance', data);
    return response.data;
  },
  getStudentAttendanceStats: async (studentId: string): Promise<AttendanceResponse> => {
    const response = await api.get<AttendanceResponse>(`/v1/academic/attendance/student/${studentId}`);
    return response.data;
  },

  // Curriculums
  getCurriculums: async (params?: { majorId?: string }) => {
    try {
      const response = await api.get<{ data: Curriculum[] }>('/v1/academic/curriculums', { params });
      return response.data;
    } catch {
      return { data: [] };
    }
  },
  createCurriculum: async (data: { name: string; majorId: string; totalCredits?: number }) => {
    const response = await api.post<{ message: string; data: Curriculum }>('/v1/academic/curriculums', data);
    return response.data;
  },
  addCourseToCurriculum: async (curriculumId: string, data: { courseId: string; semesterNumber: number; isCompulsory?: boolean }) => {
    const response = await api.post<{ message: string; data: any }>(`/v1/academic/curriculums/${curriculumId}/courses`, data);
    return response.data;
  },
  removeCourseFromCurriculum: async (curriculumId: string, courseId: string) => {
    const response = await api.delete<{ message: string }>(`/v1/academic/curriculums/${curriculumId}/courses/${courseId}`);
    return response.data;
  }
};

export interface CurriculumCourseItem {
  id?: string;
  courseId: string;
  course?: Course;
  semesterNumber: number;
  isCompulsory?: boolean;
}

export interface Curriculum {
  id: string;
  name: string;
  majorId: string;
  major?: Major;
  totalCredits?: number;
  courses?: CurriculumCourseItem[];
}
