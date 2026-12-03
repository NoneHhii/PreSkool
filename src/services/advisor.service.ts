import api from './api';

export interface AdvisorHomeroomStats {
  homeroomClassId: string;
  totalStudents: number;
  averageGpa: number;
  academicWarningsCount: number;
  totalCompletedCredits: number;
}

export const advisorService = {
  getAdvisedClasses: () => {
    return api.get('/v1/advisor/classes');
  },

  getClassStats: (
    homeroomClassId: string,
    params?: { academicYear?: string; semester?: number }
  ) => {
    return api.get(`/v1/advisor/classes/${homeroomClassId}/stats`, { params });
  },

  reviewTrainingPoint: (data: {
    studentId: string;
    score: number;
    note?: string;
    status?: 'APPROVED' | 'ADJUSTED';
    academicYear?: string;
    semester?: number;
  }) => {
    // BE yêu cầu advisorScore + bộ (studentId, academicYear, semester)
    // (hoặc trainingPointId) để xác định phiếu điểm rèn luyện cần duyệt.
    return api.post('/v1/advisor/review-training-point', {
      studentId: data.studentId,
      advisorScore: data.score,
      ...(data.note ? { note: data.note } : {}),
      ...(data.academicYear ? { academicYear: data.academicYear } : {}),
      ...(data.semester ? { semester: data.semester } : {}),
    });
  },

  reviewRequest: (data: { requestId: string; approved: boolean; feedback?: string }) => {
    // BE nhận status APPROVED/REJECTED, không nhận cờ approved.
    return api.post('/v1/advisor/review-request', {
      requestId: data.requestId,
      status: data.approved ? 'APPROVED' : 'REJECTED',
      ...(data.feedback ? { feedback: data.feedback } : {}),
    });
  },
};
