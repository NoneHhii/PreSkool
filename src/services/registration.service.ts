import api from './api';

export interface RegistrationPeriodData {
  name: string;
  academicYear: string;
  semester: number;
  startTime: string;
  endTime: string;
  minCredits: number;
  maxCredits: number;
}

export interface RegistrationPeriod extends RegistrationPeriodData {
  id: string;
  status: 'UPCOMING' | 'OPEN' | 'CLOSED' | string;
}

export interface AvailableClassScheduleSummary {
  dayOfWeek?: number;
  shift?: string;
  room?: string;
  type?: string;
  sessionType?: 'THEORY' | 'PRACTICE' | string;
  practiceGroupId?: string | null;
}

export interface PracticeGroupItem {
  id: string;
  groupNumber: number;
  code: string;
  name: string;
  enrolledCount: number;
  maxCapacity: number;
  isMyGroup?: boolean;
  teacher?: {
    id: string;
    fullName?: string;
    user?: { profile?: { fullName?: string } };
  } | null;
  scheduleSummary?: string;
  schedules?: AvailableClassScheduleSummary[];
  canEnroll?: boolean;
  disabledReason?: string | null;
}

export interface AvailableClassItem {
  id: string;
  code: string;
  academicYear: string;
  semester: number;
  course?: {
    id: string;
    code: string;
    name: string;
    credits: number;
    theoryCredits?: number;
    practiceCredits?: number;
    prerequisites?: string[];
  };
  teacher?: {
    id: string;
    fullName?: string;
    user?: { profile?: { fullName?: string } };
  } | null;
  enrolledCount: number;
  maxCapacity: number;
  isEnrolled: boolean;
  requiresPracticeGroup?: boolean;
  myPracticeGroupId?: string | null;
  theoryScheduleSummary?: string;
  scheduleSummary?: string;
  schedules?: AvailableClassScheduleSummary[];
  practiceGroups?: PracticeGroupItem[];
  canEnroll?: boolean;
  disabledReason?: string | null;
}

export interface AvailableClassesResponse {
  activePeriod: RegistrationPeriod | null;
  currentEnrolledCredits: number;
  tuitionDebtBlocked: boolean;
  blockReason?: string | null;
  classes: AvailableClassItem[];
}

export interface AutoEnrollBatchData {
  homeroomClassId: string;
  classIds: string[];
  practiceGroupId?: string;
}

export interface ManualOverrideData {
  studentId: string;
  classId: string;
  practiceGroupId?: string;
  reason?: string;
}

export const registrationService = {
  getPeriods: () => {
    return api.get('/v1/registration/periods');
  },

  createPeriod: (data: RegistrationPeriodData) => {
    return api.post('/v1/registration/periods', data);
  },

  updatePeriod: (id: string, data: Partial<RegistrationPeriodData>) => {
    return api.put(`/v1/registration/periods/${id}`, data);
  },

  deletePeriod: (id: string) => {
    return api.delete(`/v1/registration/periods/${id}`);
  },

  updatePeriodStatus: (id: string, status: 'OPEN' | 'CLOSED') => {
    return api.patch(`/v1/registration/periods/${id}/status`, { status });
  },

  getAvailableClasses: (params?: {
    academicYear?: string;
    semester?: number;
    search?: string;
    courseId?: string;
  }) => {
    return api.get<{ data: AvailableClassesResponse }>('/v1/registration/available-classes', {
      params,
    });
  },

  autoEnrollBatch: (data: AutoEnrollBatchData) => {
    return api.post('/v1/registration/auto-enroll-batch', data);
  },

  selfEnroll: (classId: string, practiceGroupId?: string) => {
    return api.post(
      `/v1/registration/classes/${classId}/enroll`,
      practiceGroupId ? { practiceGroupId } : {}
    );
  },

  switchPracticeGroup: (classId: string, practiceGroupId: string) => {
    return api.patch(`/v1/registration/classes/${classId}/practice-group`, { practiceGroupId });
  },

  selfUnenroll: (classId: string) => {
    return api.delete(`/v1/registration/classes/${classId}/unenroll`);
  },

  withdrawClass: (classId: string) => {
    return api.post(`/v1/registration/classes/${classId}/withdraw`);
  },

  joinWaitlist: (classId: string) => {
    return api.post(`/v1/registration/classes/${classId}/waitlist`);
  },

  leaveWaitlist: (classId: string) => {
    return api.delete(`/v1/registration/classes/${classId}/waitlist`);
  },

  manualOverride: (data: ManualOverrideData) => {
    return api.post('/v1/registration/manual-override', data);
  },
};
