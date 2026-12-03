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
    // BE dùng tên resultAttachmentUrl; FE giữ resultFileUrl để tương thích call-site.
    return api.put(`/v1/affairs/requests/${requestId}`, {
      status: data.status,
      ...(data.feedback ? { feedback: data.feedback } : {}),
      ...(data.resultFileUrl ? { resultAttachmentUrl: data.resultFileUrl } : {}),
      ...(data.syncStudentStatus !== undefined ? { syncStudentStatus: data.syncStudentStatus } : {}),
    });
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
    // BE yêu cầu studentIds là mảng.
    return api.post(`/v1/affairs/scholarships/${scholarshipId}/grant`, {
      studentIds: [data.studentId],
      ...(data.amount !== undefined ? { amount: data.amount } : {}),
      ...(data.decisionNo ? { decisionNo: data.decisionNo } : {}),
    });
  },

  getDisciplineRecords: (params?: { studentId?: string; academicYear?: string; semester?: number }) => {
    return api.get('/v1/affairs/discipline', { params });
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
    return api.post('/v1/affairs/discipline', data);
  },

  getEvaluationSurveys: (params?: { academicYear?: string; semester?: number }) => {
    return api.get('/v1/affairs/evaluations/surveys', { params });
  },

  createEvaluationSurvey: (data: {
    academicYear: string;
    semester: number;
    title: string;
    questions: Array<{ id?: string; text: string; maxScore: number }>;
  }) => {
    // BE yêu cầu mỗi câu hỏi có trường `question`, không phải `text`.
    return api.post('/v1/affairs/evaluations/surveys', {
      academicYear: data.academicYear,
      semester: data.semester,
      title: data.title,
      questions: data.questions.map((q) => ({ question: q.text, maxScore: q.maxScore })),
    });
  },

  submitTeacherEvaluation: (data: {
    surveyId: string;
    classId: string;
    ratings: Array<{ questionId: string; score: number }>;
    comment?: string;
  }) => {
    // BE nhận ratings dạng record { [questionId]: score } và surveyId nằm trên path.
    const ratingsRecord = data.ratings.reduce<Record<string, number>>((acc, item) => {
      if (item?.questionId) acc[item.questionId] = Number(item.score) || 0;
      return acc;
    }, {});
    return api.post(`/v1/affairs/evaluations/surveys/${data.surveyId}/submit`, {
      classId: data.classId,
      ratings: ratingsRecord,
      ...(data.comment ? { comment: data.comment } : {}),
    });
  },
};
