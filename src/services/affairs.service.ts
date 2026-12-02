import api from './api';

export interface TrainingPointData {
  score: number;
  level: 'SELF' | 'CLASS' | 'ADVISOR' | 'CTSV_FINAL';
  evidenceUrl?: string;
  note?: string;
}

export interface StudentRequestData {
  requestType:
    | 'CERTIFICATE'
    | 'MILITARY_DEFERRAL'
    | 'TRANSCRIPT'
    | 'LEAVE_OF_ABSENCE'
    | 'RESERVATION'
    | 'CLASS_LEAVE'
    | 'OTHER';
  note: string;
  scheduleId?: string;
}

export interface UpdateRequestStatusData {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  resultFileUrl?: string;
  feedback?: string;
  syncStudentStatus?: boolean;
}

export const affairsService = {
  submitTrainingPoint: (studentId: string, academicYear: string, semester: number, data: TrainingPointData) => {
    return api.post(`/v1/affairs/training-points/students/${studentId}/years/${academicYear}/semesters/${semester}`, data);
  },

  getTrainingPoints: (studentId: string) => {
    return api.get(`/v1/affairs/training-points/students/${studentId}`);
  },

  createRequest: (data: StudentRequestData) => {
    return api.post('/v1/affairs/requests', data);
  },

  getRequests: (params?: { studentId?: string; status?: string }) => {
    return api.get('/v1/affairs/requests', { params });
  },

  updateRequestStatus: (requestId: string, data: UpdateRequestStatusData) => {
    return api.put(`/v1/affairs/requests/${requestId}`, data);
  },

  getScholarships: (params?: { academicYear?: string; semester?: number }) => {
    return api.get('/v1/affairs/scholarships', { params });
  },

  createScholarship: (data: {
    code: string;
    name: string;
    academicYear: string;
    semester: number;
    amount: number;
    minGpa?: number;
    minTrainingPt?: number;
    quota?: number;
  }) => {
    return api.post('/v1/affairs/scholarships', data);
  },

  grantScholarship: (
    scholarshipId: string,
    data: { studentId: string; amount?: number; decisionNo?: string }
  ) => {
    return api.post(`/v1/affairs/scholarships/${scholarshipId}/grant`, data);
  },

  getDisciplineRecords: (params?: { studentId?: string; academicYear?: string; semester?: number }) => {
    return api.get('/v1/affairs/discipline-records', { params });
  },

  createDisciplineRecord: (data: {
    studentId: string;
    academicYear: string;
    semester: number;
    level: 'REPRIMAND' | 'WARNING' | 'SUSPENSION' | 'EXPULSION';
    decisionNumber: string;
    effectiveDate: string;
    reason: string;
  }) => {
    return api.post('/v1/affairs/discipline-records', data);
  },

  getEvaluationSurveys: (params?: { academicYear?: string; semester?: number }) => {
    return api.get('/v1/affairs/teacher-evaluations/surveys', { params });
  },

  createEvaluationSurvey: (data: {
    academicYear: string;
    semester: number;
    title: string;
    questions: Array<{ id: string; text: string; maxScore: number }>;
  }) => {
    return api.post('/v1/affairs/teacher-evaluations/surveys', data);
  },

  submitTeacherEvaluation: (data: {
    surveyId: string;
    classId: string;
    ratings: Array<{ questionId: string; score: number }>;
    comment?: string;
  }) => {
    return api.post('/v1/affairs/teacher-evaluations/submit', data);
  },
};
