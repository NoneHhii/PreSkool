import api from './api';

export interface ExamData {
  classId: string;
  examDate: string;
  examType: 'MULTIPLE_CHOICE' | 'ESSAY' | 'PRACTICAL' | 'ORAL';
}

export interface ExamRoomConfig {
  roomName: string;
  capacity: number;
}

export interface GradeInputData {
  processScore: number;
  midtermScore: number;
  finalScore: number;
}

export interface AdminGradeEditData {
  processScore?: number;
  midtermScore?: number;
  finalScore?: number;
  reason: string;
}

export interface QuestionData {
  courseId: string;
  title?: string;
  type?: 'MULTIPLE_CHOICE' | 'ESSAY' | 'ORAL' | 'PROJECT';
  content: string;
  options?: string[];
  correctAnswer?: string;
  answer?: string;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
}

export interface RescoreRequestData {
  gradeId: string;
  reason: string;
  // Giữ các trường cũ để tương thích call-site; BE chỉ cần gradeId + reason.
  classId?: string;
  examId?: string;
  requestedScoreComponent?: 'PROCESS' | 'MIDTERM' | 'FINAL';
}

export interface ReviewRescoreData {
  status: 'APPROVED' | 'REJECTED';
  newScore?: number;
  resolutionNote: string;
}

export const examinationService = {
  getClassGrades: (classId: string) => {
    return api.get(`/v1/examination/classes/${classId}/grades`);
  },

  getMyGrades: (params?: { academicYear?: string; semester?: number }) => {
    return api.get('/v1/examination/my-grades', { params });
  },

  lockClassGrades: (classId: string) => {
    return api.post(`/v1/examination/classes/${classId}/grades/lock`);
  },

  publishClassGrades: (classId: string) => {
    return api.post(`/v1/examination/classes/${classId}/grades/publish`);
  },

  getExams: () => {
    return api.get('/v1/examination/exams');
  },

  getMyExams: () => {
    return api.get('/v1/examination/my-exams');
  },

  getExamSeating: (examId: string) => {
    return api.get(`/v1/examination/exams/${examId}/seating`);
  },

  createExam: (data: ExamData) => {
    return api.post('/v1/examination/exams', data);
  },

  updateExam: (examId: string, data: Partial<ExamData & { durationMinutes?: number; shift?: string; proctorIds?: string[] }>) => {
    return api.put(`/v1/examination/exams/${examId}`, data);
  },

  deleteExam: (examId: string) => {
    return api.delete(`/v1/examination/exams/${examId}`);
  },

  assignRooms: (examId: string, rooms: ExamRoomConfig[]) => {
    return api.post(`/v1/examination/exams/${examId}/rooms`, { rooms });
  },

  updateClassWeights: (classId: string, weights: { processWeight: number; midtermWeight: number; finalWeight: number }) => {
    return api.put(`/v1/examination/classes/${classId}/weights`, weights);
  },

  submitGrades: (classId: string, studentId: string, data: GradeInputData) => {
    return api.put(`/v1/examination/classes/${classId}/students/${studentId}/grades`, data);
  },

  batchSubmitGrades: (
    classId: string,
    records: Array<{ studentId: string; processScore?: number; midtermScore?: number; finalScore?: number }>
  ) => {
    return api.post(`/v1/examination/classes/${classId}/grades/batch`, { records });
  },

  unlockClassGrades: (classId: string) => {
    return api.post(`/v1/examination/classes/${classId}/grades/unlock`);
  },

  auditEditGrades: (classId: string, studentId: string, data: AdminGradeEditData) => {
    return api.put(`/v1/examination/classes/${classId}/students/${studentId}/grades/admin-edit`, data);
  },

  createQuestion: (data: QuestionData) => {
    // BE yêu cầu title/type/answer; FE cũ chỉ có content/correctAnswer.
    return api.post('/v1/examination/questions', {
      courseId: data.courseId,
      title: data.title?.trim() || data.content.trim().slice(0, 120),
      type: data.type || 'MULTIPLE_CHOICE',
      difficulty: data.difficulty || 'MEDIUM',
      content: data.content,
      options: data.options,
      answer: data.answer ?? data.correctAnswer ?? '',
    });
  },

  getQuestions: (courseId: string) => {
    return api.get(`/v1/examination/courses/${courseId}/questions`);
  },

  createRescoreRequest: (data: RescoreRequestData) => {
    return api.post('/v1/examination/rescore-requests', {
      gradeId: data.gradeId,
      reason: data.reason,
    });
  },

  getRescoreRequests: () => {
    return api.get('/v1/examination/rescore-requests');
  },

  teacherReviewRescore: (
    requestId: string,
    data: { teacherReviewScore: number; teacherReviewNote: string }
  ) => {
    return api.put(`/v1/examination/rescore-requests/${requestId}/teacher-review`, {
      teacherReviewScore: data.teacherReviewScore,
      // BE bắt buộc tối thiểu 3 ký tự.
      teacherReviewNote: (data.teacherReviewNote || '').trim() || 'Đã chấm lại theo đơn phúc khảo.',
    });
  },

  reviewRescoreRequest: (requestId: string, data: ReviewRescoreData) => {
    return api.put(`/v1/examination/rescore-requests/${requestId}`, data);
  },
};
