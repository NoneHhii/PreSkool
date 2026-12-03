import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  examinationService,
  type ExamData,
  type ExamRoomConfig,
  type GradeInputData,
  type AdminGradeEditData,
  type QuestionData,
  type RescoreRequestData,
  type ReviewRescoreData,
} from '../../../services/examination.service';
import { academicService, type Class, type Course } from '../../../services/academic.service';
import { teacherService } from '../../../services/teacher.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  ShieldAlert,
  Calculator,
  Lock,
  Globe,
  AlertTriangle,
  FileCheck,
  Calendar,
} from 'lucide-react';

export default function ExaminationTab({ user }: { user: any }) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';

  const [activeSubTab, setActiveSubTab] = useState<
    'grade_entry' | 'exam_schedules' | 'rescore' | 'question_bank'
  >('grade_entry');

  // Shared banner message
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Teacher / Admin Gradebook states
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [classGradeInfo, setClassGradeInfo] = useState<any>(null);
  const [classWeights, setClassWeights] = useState<{
    processWeight: number;
    midtermWeight: number;
    finalWeight: number;
  } | null>(null);
  const [gradeStatus, setGradeStatus] = useState<'DRAFT' | 'LOCKED' | 'PUBLISHED' | string>('DRAFT');
  const [studentGrades, setStudentGrades] = useState<any[]>([]);
  const [loadingGrades, setLoadingGrades] = useState(false);

  // Student personal grades states
  const [myGradesSummary, setMyGradesSummary] = useState<{
    semesterGpa?: number;
    cumulativeGpa?: number;
    totalAccumulatedCredits?: number;
    grades: any[];
  }>({ grades: [] });

  // Exams & Rooms
  const [exams, setExams] = useState<any[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [showCreateExamModal, setShowCreateExamModal] = useState(false);
  const [newExamForm, setNewExamForm] = useState<ExamData>({
    classId: '',
    examDate: '',
    examType: 'MULTIPLE_CHOICE',
  });
  const [showRoomsModal, setShowRoomsModal] = useState(false);
  const [selectedExamForRooms, setSelectedExamForRooms] = useState<any>(null);
  const [roomConfigs, setRoomConfigs] = useState<ExamRoomConfig[]>([
    { roomName: 'A101', capacity: 35 },
  ]);
  const [showSeatingModal, setShowSeatingModal] = useState(false);
  const [seatingData, setSeatingData] = useState<any>(null);
  const [loadingSeating, setLoadingSeating] = useState(false);

  // Weights, Batch Grades & Teacher Rescore
  const [showWeightsModal, setShowWeightsModal] = useState(false);
  const [weightsForm, setWeightsForm] = useState({ processWeight: 20, midtermWeight: 30, finalWeight: 50 });
  const [showBatchGradeModal, setShowBatchGradeModal] = useState(false);
  const [batchGradeRows, setBatchGradeRows] = useState<
    Array<{ studentId: string; studentCode: string; fullName: string; isExamBanned: boolean; processScore: number; midtermScore: number; finalScore: number }>
  >([]);
  const [batchSaving, setBatchSaving] = useState(false);
  const [showTeacherRescoreModal, setShowTeacherRescoreModal] = useState(false);
  const [teacherRescoreForm, setTeacherRescoreForm] = useState({ teacherReviewScore: 0, teacherReviewNote: '' });

  // Rescore Requests
  const [rescoreList, setRescoreList] = useState<any[]>([]);
  const [loadingRescore, setLoadingRescore] = useState(false);
  const [showCreateRescoreModal, setShowCreateRescoreModal] = useState(false);
  const [rescoreForm, setRescoreForm] = useState<RescoreRequestData>({
    gradeId: '',
    classId: '',
    reason: '',
    requestedScoreComponent: 'FINAL',
  });
  const [showReviewRescoreModal, setShowReviewRescoreModal] = useState(false);
  const [selectedRescore, setSelectedRescore] = useState<any>(null);
  const [reviewForm, setReviewForm] = useState<ReviewRescoreData>({
    status: 'APPROVED',
    newScore: undefined,
    resolutionNote: '',
  });

  // Question Bank
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [questionForm, setQuestionForm] = useState<QuestionData>({
    courseId: '',
    title: '',
    type: 'MULTIPLE_CHOICE',
    content: '',
    options: ['', '', '', ''],
    correctAnswer: '',
    difficulty: 'MEDIUM',
  });

  // Grade entry & Admin audit modals
  const [showGradeModal, setShowGradeModal] = useState(false);
  const [selectedStudentGrade, setSelectedStudentGrade] = useState<any>(null);
  const [gradeForm, setGradeForm] = useState<GradeInputData>({
    processScore: 0,
    midtermScore: 0,
    finalScore: 0,
  });

  const [showAdminAuditModal, setShowAdminAuditModal] = useState(false);
  const [auditForm, setAuditForm] = useState<AdminGradeEditData>({
    processScore: undefined,
    midtermScore: undefined,
    finalScore: undefined,
    reason: '',
  });

  const fetchClassGrades = useCallback(async (classId: string) => {
    if (!classId) {
      setStudentGrades([]);
      return;
    }
    setLoadingGrades(true);
    try {
      const res = await examinationService.getClassGrades(classId);
      const data = res?.data?.data ?? res?.data;
      setClassGradeInfo(data?.classInfo || null);
      setClassWeights(data?.weights || null);
      setGradeStatus(data?.gradeStatus || 'DRAFT');
      setStudentGrades(Array.isArray(data?.students) ? data.students : []);
    } catch (err: any) {
      setStudentGrades([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải bảng điểm của lớp học phần này.'),
      });
    } finally {
      setLoadingGrades(false);
    }
  }, []);

  const fetchMyGrades = useCallback(async () => {
    setLoadingGrades(true);
    try {
      const res = await examinationService.getMyGrades();
      const data = res?.data?.data ?? res?.data;
      if (Array.isArray(data)) {
        setMyGradesSummary({ grades: data });
      } else {
        setMyGradesSummary({
          semesterGpa: data?.semesterGpa,
          cumulativeGpa: data?.cumulativeGpa,
          totalAccumulatedCredits: data?.totalAccumulatedCredits,
          grades: Array.isArray(data?.grades)
            ? data.grades
            : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.classes)
            ? data.classes
            : [],
        });
      }
    } catch (err: any) {
      setMyGradesSummary({ grades: [] });
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải bảng điểm cá nhân.'),
      });
    } finally {
      setLoadingGrades(false);
    }
  }, []);

  const fetchExams = useCallback(async () => {
    setLoadingExams(true);
    try {
      const res = isStudent
        ? await examinationService.getMyExams().catch(() => examinationService.getExams())
        : await examinationService.getExams();
      const raw = res?.data?.data ?? res?.data;
      setExams(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setExams([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách lịch thi.'),
      });
    } finally {
      setLoadingExams(false);
    }
  }, [isStudent]);

  const fetchRescoreRequests = useCallback(async () => {
    setLoadingRescore(true);
    try {
      const res = await examinationService.getRescoreRequests();
      const raw = res?.data?.data ?? res?.data;
      setRescoreList(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setRescoreList([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách đơn phúc khảo.'),
      });
    } finally {
      setLoadingRescore(false);
    }
  }, []);

  const fetchQuestions = useCallback(async (courseId: string) => {
    if (!courseId) {
      setQuestions([]);
      return;
    }
    setLoadingQuestions(true);
    try {
      const res = await examinationService.getQuestions(courseId);
      const raw = res?.data?.data ?? res?.data;
      setQuestions(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setQuestions([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải ngân hàng câu hỏi.'),
      });
    } finally {
      setLoadingQuestions(false);
    }
  }, []);

  useEffect(() => {
    if (isStudent) {
      fetchMyGrades();
    } else {
      const initTeacherAdmin = async () => {
        try {
          let classList: Class[] = [];
          if (isTeacher) {
            try {
              const tRes = await teacherService.getAssignedClasses();
              const tRaw = tRes?.data?.data ?? tRes?.data;
              if (Array.isArray(tRaw)) classList = tRaw;
            } catch {
              const allRes = await academicService.getClasses();
              const teacherId = user?.teacher?.id || user?.id;
              classList = (allRes?.data || []).filter(
                (c) => c.teacherId === teacherId || c.teacher?.userId === user?.id
              );
            }
          } else {
            const cRes = await academicService.getClasses();
            classList = cRes?.data || [];
          }
          setClasses(classList);
          if (classList.length > 0) {
            setSelectedClassId(classList[0].id);
            fetchClassGrades(classList[0].id);
          }

          const coursesRes = await academicService.getCourses().catch(() => ({ data: [] }));
          const courseList = coursesRes?.data || [];
          setCourses(courseList);
          if (courseList.length > 0) {
            setSelectedCourseId(courseList[0].id);
            fetchQuestions(courseList[0].id);
          }
        } catch (err: any) {
          setMessage({
            type: 'error',
            text: getApiErrorMessage(err, 'Không thể tải danh sách lớp/môn học.'),
          });
        }
      };
      initTeacherAdmin();
    }

    fetchExams();
    fetchRescoreRequests();
  }, [
    isStudent,
    isTeacher,
    user?.id,
    user?.teacher?.id,
    fetchMyGrades,
    fetchClassGrades,
    fetchQuestions,
    fetchExams,
    fetchRescoreRequests,
  ]);

  const openGradeModal = (st: any) => {
    setSelectedStudentGrade(st);
    setGradeForm({
      processScore: Number(st.processScore ?? 0),
      midtermScore: Number(st.midtermScore ?? 0),
      finalScore: Number(st.finalScore ?? 0),
    });
    setShowGradeModal(true);
  };

  const handleGradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentGrade || !selectedClassId) return;
    setMessage(null);

    const payload: GradeInputData = {
      ...gradeForm,
      finalScore: selectedStudentGrade.isExamBanned ? 0 : Number(gradeForm.finalScore),
    };

    try {
      const res = await examinationService.submitGrades(
        selectedClassId,
        selectedStudentGrade.studentId || selectedStudentGrade.id,
        payload
      );
      setMessage({
        type: 'success',
        text: res?.data?.message || `Đã lưu điểm cho ${selectedStudentGrade.fullName}!`,
      });
      setShowGradeModal(false);
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu điểm cho sinh viên này.'),
      });
    }
  };

  const handleUnlockGrades = async () => {
    if (!selectedClassId) return;
    if (!window.confirm('Mở khóa bảng điểm về trạng thái Nháp (DRAFT) để giảng viên chỉnh sửa?')) return;
    setMessage(null);
    try {
      const res = await examinationService.unlockClassGrades(selectedClassId);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã mở khóa bảng điểm về trạng thái Nháp!',
      });
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể mở khóa bảng điểm.'),
      });
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    const sum =
      Number(weightsForm.processWeight) +
      Number(weightsForm.midtermWeight) +
      Number(weightsForm.finalWeight);
    if (sum !== 100) {
      setMessage({ type: 'error', text: `Tổng 3 trọng số phải bằng 100% (hiện tại: ${sum}%).` });
      return;
    }
    setMessage(null);
    try {
      const res = await examinationService.updateClassWeights(selectedClassId, {
        processWeight: Number(weightsForm.processWeight),
        midtermWeight: Number(weightsForm.midtermWeight),
        finalWeight: Number(weightsForm.finalWeight),
      });
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã cập nhật trọng số điểm thành công!',
      });
      setShowWeightsModal(false);
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể cập nhật trọng số.'),
      });
    }
  };

  const openBatchGradeModal = () => {
    setBatchGradeRows(
      studentGrades.map((st) => ({
        studentId: st.studentId || st.id,
        studentCode: st.studentCode || '—',
        fullName: st.fullName || 'Sinh viên',
        isExamBanned: Boolean(st.isExamBanned),
        processScore: Number(st.processScore ?? 0),
        midtermScore: Number(st.midtermScore ?? 0),
        finalScore: st.isExamBanned ? 0 : Number(st.finalScore ?? 0),
      }))
    );
    setShowBatchGradeModal(true);
  };

  const handleBatchGradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || batchGradeRows.length === 0) return;
    setBatchSaving(true);
    setMessage(null);
    try {
      const res = await examinationService.batchSubmitGrades(
        selectedClassId,
        batchGradeRows.map((r) => ({
          studentId: r.studentId,
          processScore: Number(r.processScore),
          midtermScore: Number(r.midtermScore),
          finalScore: r.isExamBanned ? 0 : Number(r.finalScore),
        }))
      );
      setMessage({
        type: 'success',
        text: res?.data?.message || `Đã lưu điểm hàng loạt cho ${batchGradeRows.length} sinh viên!`,
      });
      setShowBatchGradeModal(false);
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu điểm hàng loạt.'),
      });
    } finally {
      setBatchSaving(false);
    }
  };

  const handleOpenSeatingModal = async (examItem: any) => {
    setShowSeatingModal(true);
    setLoadingSeating(true);
    setSeatingData(null);
    try {
      const res = await examinationService.getExamSeating(examItem.id);
      setSeatingData(res?.data?.data ?? res?.data ?? null);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách phòng thi & SBD.'),
      });
      setShowSeatingModal(false);
    } finally {
      setLoadingSeating(false);
    }
  };

  const handleDeleteExam = async (examItem: any) => {
    if (!window.confirm('Xóa lịch thi này?')) return;
    setMessage(null);
    try {
      await examinationService.deleteExam(examItem.id);
      setMessage({ type: 'success', text: 'Đã xóa ca thi thành công.' });
      await fetchExams();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa ca thi.'),
      });
    }
  };

  const handleLockGrades = async () => {
    if (!selectedClassId) return;
    if (!window.confirm('Khóa bảng điểm sẽ không cho giảng viên sửa tiếp. Tiếp tục?')) return;
    setMessage(null);
    try {
      const res = await examinationService.lockClassGrades(selectedClassId);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã khóa bảng điểm và gửi Phòng Khảo thí!',
      });
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể khóa bảng điểm.'),
      });
    }
  };

  const handlePublishGrades = async () => {
    if (!selectedClassId) return;
    if (!window.confirm('Công bố điểm chính thức cho sinh viên?')) return;
    setMessage(null);
    try {
      const res = await examinationService.publishClassGrades(selectedClassId);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã công bố điểm chính thức cho sinh viên!',
      });
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể công bố điểm.'),
      });
    }
  };

  const openAdminAuditModal = (st: any) => {
    setSelectedStudentGrade(st);
    setAuditForm({
      processScore: st.processScore ?? 0,
      midtermScore: st.midtermScore ?? 0,
      finalScore: st.finalScore ?? 0,
      reason: '',
    });
    setShowAdminAuditModal(true);
  };

  const handleAdminAuditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentGrade || !selectedClassId) return;
    setMessage(null);

    try {
      const res = await examinationService.auditEditGrades(
        selectedClassId,
        selectedStudentGrade.studentId || selectedStudentGrade.id,
        auditForm
      );
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          `Admin sửa điểm kiểm toán thành công (Lý do: "${auditForm.reason}")!`,
      });
      setShowAdminAuditModal(false);
      await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể sửa điểm kiểm toán.'),
      });
    }
  };

  const handleCreateExamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExamForm.classId || !newExamForm.examDate) return;
    setMessage(null);
    try {
      const res = await examinationService.createExam({
        ...newExamForm,
        examDate: new Date(newExamForm.examDate).toISOString(),
      });
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã tạo lịch thi chính thức!',
      });
      setShowCreateExamModal(false);
      setNewExamForm({ classId: '', examDate: '', examType: 'MULTIPLE_CHOICE' });
      await fetchExams();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tạo lịch thi.'),
      });
    }
  };

  const openAssignRoomsModal = (exam: any) => {
    setSelectedExamForRooms(exam);
    setRoomConfigs([{ roomName: 'A101', capacity: 35 }]);
    setShowRoomsModal(true);
  };

  const handleAssignRoomsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamForRooms) return;
    setMessage(null);
    const validRooms = roomConfigs.filter((r) => r.roomName.trim() && r.capacity > 0);
    if (validRooms.length === 0) {
      setMessage({ type: 'error', text: 'Vui lòng nhập ít nhất 1 phòng thi hợp lệ.' });
      return;
    }

    try {
      const res = await examinationService.assignRooms(selectedExamForRooms.id, validRooms);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã phân phòng thi và sinh SBD tự động cho thí sinh đủ điều kiện!',
      });
      setShowRoomsModal(false);
      await fetchExams();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xếp phòng thi.'),
      });
    }
  };

  const handleCreateRescoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescoreForm.gradeId) {
      setMessage({ type: 'error', text: 'Chưa xác định được đầu điểm cần phúc khảo. Vui lòng tải lại bảng điểm.' });
      return;
    }
    if (rescoreForm.reason.trim().length < 10) {
      setMessage({ type: 'error', text: 'Lý do phúc khảo phải có ít nhất 10 ký tự.' });
      return;
    }
    setMessage(null);
    try {
      const res = await examinationService.createRescoreRequest(rescoreForm);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã gửi đơn phúc khảo điểm thành công!',
      });
      setShowCreateRescoreModal(false);
      setRescoreForm({ gradeId: '', classId: '', reason: '', requestedScoreComponent: 'FINAL' });
      await fetchRescoreRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể gửi đơn phúc khảo.'),
      });
    }
  };

  const openReviewRescoreModal = (reqItem: any) => {
    setSelectedRescore(reqItem);
    setReviewForm({
      status: 'APPROVED',
      newScore: reqItem.currentScore ?? undefined,
      resolutionNote: '',
    });
    setShowReviewRescoreModal(true);
  };

  const handleReviewRescoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRescore) return;
    if (
      reviewForm.status === 'APPROVED' &&
      (reviewForm.newScore === undefined || Number.isNaN(Number(reviewForm.newScore)))
    ) {
      setMessage({
        type: 'error',
        text: 'Khi chấp nhận phúc khảo (APPROVED), bắt buộc phải nhập điểm mới sau chấm lại.',
      });
      return;
    }
    setMessage(null);
    try {
      const payload: ReviewRescoreData = {
        status: reviewForm.status,
        resolutionNote: reviewForm.resolutionNote,
        ...(reviewForm.status === 'APPROVED' && reviewForm.newScore !== undefined
          ? { newScore: Number(reviewForm.newScore) }
          : {}),
      };
      const res = await examinationService.reviewRescoreRequest(selectedRescore.id, payload);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã xử lý đơn phúc khảo!',
      });
      setShowReviewRescoreModal(false);
      await fetchRescoreRequests();
      if (selectedClassId) await fetchClassGrades(selectedClassId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xử lý đơn phúc khảo.'),
      });
    }
  };

  const handleTeacherReviewRescoreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRescore) return;
    setMessage(null);
    try {
      const res = await examinationService.teacherReviewRescore(selectedRescore.id, {
        teacherReviewScore: Number(teacherRescoreForm.teacherReviewScore),
        teacherReviewNote: teacherRescoreForm.teacherReviewNote.trim(),
      });
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã gửi kết quả chấm lại bước 1 lên Phòng Khảo thí!',
      });
      setShowTeacherRescoreModal(false);
      await fetchRescoreRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể gửi kết quả chấm lại.'),
      });
    }
  };

  const handleCreateQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const courseId = questionForm.courseId || selectedCourseId;
    if (!courseId || !questionForm.content.trim()) return;
    if (!questionForm.correctAnswer?.trim()) {
      setMessage({ type: 'error', text: 'Vui lòng nhập đáp án đúng cho câu hỏi.' });
      return;
    }
    setMessage(null);
    try {
      const cleanedOptions = (questionForm.options || []).map((o) => o.trim()).filter(Boolean);
      await examinationService.createQuestion({
        courseId,
        title: questionForm.title?.trim(),
        type: questionForm.type,
        content: questionForm.content,
        options: cleanedOptions.length > 0 ? cleanedOptions : undefined,
        correctAnswer: questionForm.correctAnswer.trim(),
        difficulty: questionForm.difficulty,
      });
      setMessage({ type: 'success', text: 'Đã thêm câu hỏi vào ngân hàng đề!' });
      setShowQuestionModal(false);
      setQuestionForm({
        courseId,
        title: '',
        type: 'MULTIPLE_CHOICE',
        content: '',
        options: ['', '', '', ''],
        correctAnswer: '',
        difficulty: 'MEDIUM',
      });
      await fetchQuestions(courseId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể thêm câu hỏi mới.'),
      });
    }
  };

  const toScale4 = (letter?: string, score10?: number | null): number | null => {
    const l = String(letter || '').toUpperCase().trim();
    if (l === 'A+' || l === 'A') return 4.0;
    if (l === 'B+') return 3.5;
    if (l === 'B') return 3.0;
    if (l === 'C+') return 2.5;
    if (l === 'C') return 2.0;
    if (l === 'D+') return 1.5;
    if (l === 'D') return 1.0;
    if (l === 'F') return 0.0;
    if (score10 === null || score10 === undefined || Number.isNaN(Number(score10))) return null;
    const s = Number(score10);
    if (s >= 8.5) return 4.0;
    if (s >= 8.0) return 3.5;
    if (s >= 7.0) return 3.0;
    if (s >= 6.5) return 2.5;
    if (s >= 5.5) return 2.0;
    if (s >= 5.0) return 1.5;
    if (s >= 4.0) return 1.0;
    return 0.0;
  };

  const getAcademicStanding = (gpa4: number | null) => {
    if (gpa4 === null) return 'Chưa xếp loại';
    if (gpa4 >= 3.6) return 'Xuất sắc';
    if (gpa4 >= 3.2) return 'Giỏi';
    if (gpa4 >= 2.5) return 'Khá';
    if (gpa4 >= 2.0) return 'Trung bình';
    return 'Yếu / Cảnh báo';
  };

  const groupedStudentGrades = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        academicYear: string;
        semester: number;
        label: string;
        items: any[];
      }
    >();

    (myGradesSummary.grades || []).forEach((g: any) => {
      const academicYear = String(g.academicYear || g.class?.academicYear || 'Chưa xác định');
      const semester = Number(g.semester || g.class?.semester || 0);
      const key = `${academicYear}__${semester}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          academicYear,
          semester,
          label: semester > 0 ? `HK${semester} (${academicYear})` : `Học kỳ (${academicYear})`,
          items: [],
        });
      }
      groups.get(key)!.items.push(g);
    });

    return Array.from(groups.values())
      .sort((a, b) => {
        if (a.academicYear !== b.academicYear) return a.academicYear.localeCompare(b.academicYear);
        return a.semester - b.semester;
      })
      .map((grp) => {
        let totalCredits = 0;
        let passedCredits = 0;
        let debtCredits = 0;
        let weightedScore10 = 0;
        let creditsForAvg10 = 0;
        let weightedScore4 = 0;
        let creditsForAvg4 = 0;

        grp.items.forEach((g) => {
          const credits = Number(g.credits ?? g.class?.course?.credits ?? 0);
          totalCredits += credits;
          const totalScore =
            g.totalScore !== undefined && g.totalScore !== null ? Number(g.totalScore) : null;
          const letter = String(g.letterGrade || '').toUpperCase();
          const isPass = letter ? letter !== 'F' : totalScore !== null ? totalScore >= 4.0 : false;
          if (totalScore !== null || letter) {
            if (isPass) passedCredits += credits;
            else debtCredits += credits;
          }
          if (totalScore !== null && credits > 0) {
            weightedScore10 += totalScore * credits;
            creditsForAvg10 += credits;
          }
          const g4 = g.gpa4 !== undefined && g.gpa4 !== null ? Number(g.gpa4) : toScale4(letter, totalScore);
          if (g4 !== null && credits > 0) {
            weightedScore4 += g4 * credits;
            creditsForAvg4 += credits;
          }
        });

        const avg10 = creditsForAvg10 > 0 ? Number((weightedScore10 / creditsForAvg10).toFixed(2)) : null;
        const avg4 = creditsForAvg4 > 0 ? Number((weightedScore4 / creditsForAvg4).toFixed(2)) : null;

        return {
          ...grp,
          totalCredits,
          passedCredits,
          debtCredits,
          avg10,
          avg4,
          standing: getAcademicStanding(avg4),
        };
      });
  }, [myGradesSummary.grades]);

  const renderGradeBadge = (letter?: string) => {
    if (!letter) return <span className="text-gray-400">—</span>;
    const isGood = letter.startsWith('A') || letter.startsWith('B');
    const isPass = letter.startsWith('C') || letter.startsWith('D');
    return (
      <span
        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
          letter.startsWith('A')
            ? 'bg-emerald-100 text-emerald-800'
            : isGood
            ? 'bg-blue-100 text-blue-800'
            : isPass
            ? 'bg-amber-100 text-amber-800'
            : 'bg-rose-100 text-rose-800'
        }`}
      >
        {letter}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-gray-900">Phân Hệ Khảo Thí & Điểm Số (Examination & Grading)</h2>
            <span className="text-xs bg-gray-100 text-gray-700 px-2.5 py-0.5 rounded-full font-medium">
              {isAdmin
                ? 'Quyền: Quản Trị Viên (Phân phòng, công bố điểm & audit)'
                : isTeacher
                ? 'Quyền: Giảng Viên (Nhập/chốt điểm & Ngân hàng đề)'
                : 'Quyền: Sinh Viên (Bảng điểm công bố, Lịch thi & Phúc khảo)'}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Điểm tổng kết, điểm chữ và xét cấm thi theo chuyên cần được tính và kiểm soát trực tiếp từ hệ thống.
          </p>
        </div>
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

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          onClick={() => setActiveSubTab('grade_entry')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'grade_entry'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          {isStudent ? 'Bảng Điểm Cá Nhân' : 'Nhập & Quản Lý Điểm Số'}
        </button>

        <button
          onClick={() => setActiveSubTab('exam_schedules')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'exam_schedules'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          {isStudent ? 'Lịch Thi & Phòng Thi' : 'Lịch Thi & Xếp Phòng'}
        </button>

        <button
          onClick={() => setActiveSubTab('rescore')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'rescore'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Đơn Phúc Khảo ({rescoreList.length})
        </button>

        {!isStudent && (
          <button
            onClick={() => setActiveSubTab('question_bank')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              activeSubTab === 'question_bank'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
            }`}
          >
            Ngân Hàng Câu Hỏi
          </button>
        )}
      </div>

      {/* Subtab 1: Grades */}
      {activeSubTab === 'grade_entry' && isStudent && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs">
              <span className="text-xs text-gray-500">GPA Học Kỳ Gần Nhất</span>
              <div className="text-2xl font-extrabold text-blue-600 mt-1">
                {myGradesSummary.semesterGpa ?? '—'}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs">
              <span className="text-xs text-gray-500">GPA Tích Lũy (Hệ 4)</span>
              <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                {myGradesSummary.cumulativeGpa ?? '—'}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs">
              <span className="text-xs text-gray-500">Tín Chỉ Tích Lũy</span>
              <div className="text-2xl font-extrabold text-gray-900 mt-1">
                {myGradesSummary.totalAccumulatedCredits ?? 0} TC
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingGrades ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải bảng điểm công bố...</div>
            ) : groupedStudentGrades.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Chưa có học phần nào được công bố điểm chính thức.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sky-600 text-white font-semibold">
                      <th className="py-3 px-3 text-center w-12">STT</th>
                      <th className="py-3 px-3">Mã Lớp HP</th>
                      <th className="py-3 px-3">Tên Môn Học / Học Phần</th>
                      <th className="py-3 px-3 text-center">Số TC</th>
                      <th className="py-3 px-3 text-center">Quá Trình</th>
                      <th className="py-3 px-3 text-center">Giữa Kỳ</th>
                      <th className="py-3 px-3 text-center">Cuối Kỳ</th>
                      <th className="py-3 px-3 text-center">Tổng (10)</th>
                      <th className="py-3 px-3 text-center">Thang 4</th>
                      <th className="py-3 px-3 text-center">Điểm Chữ</th>
                      <th className="py-3 px-3 text-right">Phúc Khảo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupedStudentGrades.map((grp) => (
                      <React.Fragment key={grp.key}>
                        <tr className="bg-sky-50 border-y border-sky-100">
                          <td colSpan={11} className="py-2.5 px-4 font-bold text-sky-900 text-xs">
                            {grp.label}
                          </td>
                        </tr>
                        {grp.items.map((g: any, idx: number) => {
                          const score4 =
                            g.gpa4 !== undefined && g.gpa4 !== null
                              ? Number(g.gpa4)
                              : toScale4(g.letterGrade, g.totalScore);
                          const isFail =
                            String(g.letterGrade || '').toUpperCase() === 'F' ||
                            (g.totalScore !== undefined && g.totalScore !== null && Number(g.totalScore) < 4);

                          return (
                            <tr
                              key={g.classId || g.id || `${grp.key}-${idx}`}
                              className="border-b border-gray-100 hover:bg-gray-50/70 transition"
                            >
                              <td className="py-3 px-3 text-center text-gray-500">{idx + 1}</td>
                              <td className="py-3 px-3 font-mono font-semibold text-blue-600">
                                {g.classCode || g.class?.code}
                              </td>
                              <td className="py-3 px-3 font-medium text-gray-900">
                                <span>{g.courseName || g.class?.course?.name || 'Môn học'}</span>
                                {g.isExamBanned && (
                                  <span className="ml-2 inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                    Cấm thi
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center font-semibold">
                                {g.credits ?? g.class?.course?.credits ?? '—'}
                              </td>
                              <td className="py-3 px-3 text-center">{g.processScore ?? '—'}</td>
                              <td className="py-3 px-3 text-center">{g.midtermScore ?? '—'}</td>
                              <td className="py-3 px-3 text-center font-semibold">{g.finalScore ?? '—'}</td>
                              <td
                                className={`py-3 px-3 text-center font-extrabold ${
                                  isFail ? 'text-rose-600' : 'text-blue-700'
                                }`}
                              >
                                {g.totalScore ?? '—'}
                              </td>
                              <td className="py-3 px-3 text-center font-semibold text-gray-700">
                                {score4 !== null ? score4.toFixed(1) : '—'}
                              </td>
                              <td className="py-3 px-3 text-center">{renderGradeBadge(g.letterGrade)}</td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!g.gradeId) {
                                      setMessage({
                                        type: 'error',
                                        text: 'Đầu điểm này chưa được công bố nên chưa thể gửi phúc khảo.',
                                      });
                                      return;
                                    }
                                    setRescoreForm({
                                      gradeId: String(g.gradeId),
                                      classId: g.classId || g.class?.id || '',
                                      reason: '',
                                      requestedScoreComponent: 'FINAL',
                                    });
                                    setShowCreateRescoreModal(true);
                                  }}
                                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                                >
                                  Gửi phúc khảo
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {/* Semester Summary Footer Rows */}
                        <tr className="bg-slate-50/90 border-b border-gray-200 text-[11px] text-gray-700">
                          <td colSpan={11} className="p-3">
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                              <div>
                                <span className="text-gray-500">ĐTB HK hệ 10: </span>
                                <strong className="text-gray-900">{grp.avg10 ?? '—'}</strong>
                              </div>
                              <div>
                                <span className="text-gray-500">ĐTB HK hệ 4: </span>
                                <strong className="text-blue-700">{grp.avg4 ?? '—'}</strong>
                              </div>
                              <div>
                                <span className="text-gray-500">TC đã đăng ký: </span>
                                <strong className="text-gray-900">{grp.totalCredits}</strong>
                              </div>
                              <div>
                                <span className="text-gray-500">TC đạt: </span>
                                <strong className="text-emerald-700">{grp.passedCredits}</strong>
                              </div>
                              <div>
                                <span className="text-gray-500">TC nợ: </span>
                                <strong className={grp.debtCredits > 0 ? 'text-rose-600' : 'text-gray-900'}>
                                  {grp.debtCredits}
                                </strong>
                              </div>
                              <div>
                                <span className="text-gray-500">Xếp loại HK: </span>
                                <strong className="text-indigo-700">{grp.standing}</strong>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'grade_entry' && !isStudent && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            <div className="w-full lg:w-96 space-y-1">
              <span className="text-xs font-bold text-gray-700 block">Chọn Lớp Học Phần:</span>
              <SearchableSelect
                options={classes.map((c) => ({
                  value: c.id,
                  label: `${c.code} - ${c.course?.name || 'Môn học'}`,
                  subLabel: `HK${c.semester} (${c.academicYear})`,
                }))}
                value={selectedClassId}
                onChange={(val) => {
                  setSelectedClassId(val);
                  fetchClassGrades(val);
                }}
                placeholder="-- Chọn Lớp Học Phần --"
                searchPlaceholder="Tìm mã lớp hoặc môn học..."
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {classWeights && (
                <button
                  type="button"
                  disabled={!selectedClassId || (gradeStatus !== 'DRAFT' && !isAdmin)}
                  onClick={() => {
                    setWeightsForm({
                      processWeight: Math.round(classWeights.processWeight * 100),
                      midtermWeight: Math.round(classWeights.midtermWeight * 100),
                      finalWeight: Math.round(classWeights.finalWeight * 100),
                    });
                    setShowWeightsModal(true);
                  }}
                  className="text-xs text-gray-600 bg-gray-50 hover:bg-blue-50 px-3 py-1.5 rounded-lg border border-gray-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="Cấu hình trọng số điểm lớp học phần"
                >
                  <Calculator className="w-4 h-4 text-blue-600" />
                  <span>
                    Trọng số: QT {Math.round(classWeights.processWeight * 100)}% • GK{' '}
                    {Math.round(classWeights.midtermWeight * 100)}% • CK{' '}
                    {Math.round(classWeights.finalWeight * 100)}%
                  </span>
                </button>
              )}

              {selectedClassId && studentGrades.length > 0 && (gradeStatus === 'DRAFT' || isAdmin) && (
                <button
                  type="button"
                  onClick={openBatchGradeModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Nhập Điểm Hàng Loạt
                </button>
              )}

              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  gradeStatus === 'PUBLISHED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : gradeStatus === 'LOCKED'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                {gradeStatus === 'PUBLISHED'
                  ? 'Đã công bố'
                  : gradeStatus === 'LOCKED'
                  ? 'Đã khóa điểm'
                  : 'Đang nhập (Nháp)'}
              </span>

              {isTeacher && gradeStatus === 'DRAFT' && selectedClassId && (
                <button
                  type="button"
                  onClick={handleLockGrades}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" /> Chốt & Khóa Điểm
                </button>
              )}

              {isAdmin && gradeStatus === 'LOCKED' && selectedClassId && (
                <button
                  type="button"
                  onClick={handleUnlockGrades}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  Mở Khóa Điểm
                </button>
              )}

              {isAdmin && gradeStatus !== 'PUBLISHED' && selectedClassId && (
                <button
                  type="button"
                  onClick={handlePublishGrades}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" /> Công Bố Điểm
                </button>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingGrades ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải bảng điểm lớp học phần...</div>
            ) : !selectedClassId ? (
              <div className="p-10 text-center text-sm text-gray-400">Vui lòng chọn lớp học phần để xem và nhập điểm.</div>
            ) : studentGrades.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Lớp {classGradeInfo?.code || ''} chưa có sinh viên ghi danh.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                      <th className="py-3.5 px-4">MSSV</th>
                      <th className="py-3.5 px-4">Họ và Tên</th>
                      <th className="py-3.5 px-4 text-center">Chuyên Cần</th>
                      <th className="py-3.5 px-4 text-center">Quá Trình</th>
                      <th className="py-3.5 px-4 text-center">Giữa Kỳ</th>
                      <th className="py-3.5 px-4 text-center">Cuối Kỳ</th>
                      <th className="py-3.5 px-4 text-center">Tổng (10)</th>
                      <th className="py-3.5 px-4 text-center">Điểm Chữ</th>
                      <th className="py-3.5 px-4 text-right">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {studentGrades.map((st) => (
                      <tr key={st.studentId || st.id} className="hover:bg-gray-50/50 transition">
                        <td className="py-3.5 px-4 font-mono font-medium text-blue-600">{st.studentCode}</td>
                        <td className="py-3.5 px-4 font-bold text-gray-900">{st.fullName}</td>
                        <td className="py-3.5 px-4 text-center text-xs">
                          {st.isExamBanned ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700">
                              <AlertTriangle className="w-3 h-3" /> Cấm thi ({st.absenceRate ?? 0}%)
                            </span>
                          ) : (
                            <span className="text-gray-500">Vắng {st.absenceRate ?? 0}%</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center text-gray-700">{st.processScore ?? '—'}</td>
                        <td className="py-3.5 px-4 text-center text-gray-700">{st.midtermScore ?? '—'}</td>
                        <td className="py-3.5 px-4 text-center text-gray-700 font-semibold">{st.finalScore ?? '—'}</td>
                        <td className="py-3.5 px-4 text-center font-extrabold text-blue-600">{st.totalScore ?? '—'}</td>
                        <td className="py-3.5 px-4 text-center">{renderGradeBadge(st.letterGrade)}</td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {gradeStatus === 'DRAFT' && (
                              <button
                                onClick={() => openGradeModal(st)}
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                              >
                                Nhập / Sửa Điểm
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                onClick={() => openAdminAuditModal(st)}
                                title="Sửa điểm có kiểm toán (Admin)"
                                className="bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition border border-rose-200 flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" /> Audit Edit
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 2: Exam Schedules & Rooms */}
      {activeSubTab === 'exam_schedules' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowCreateExamModal(true)}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
              >
                <Calendar className="w-4 h-4" /> Tạo Ca Thi Mới
              </button>
            </div>
          )}

          {loadingExams ? (
            <div className="bg-white p-10 rounded-2xl border border-gray-100 text-center text-sm text-gray-500">
              Đang tải danh sách lịch thi...
            </div>
          ) : exams.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-gray-100 text-center text-sm text-gray-400">
              Chưa có ca thi nào được lên lịch.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {exams.map((ex) => {
                const roomsCount = ex.rooms?.length ?? ex.totalRooms ?? 0;
                const isAssigned = Boolean(ex.roomsAssigned || roomsCount > 0 || ex.roomName);
                return (
                  <div key={ex.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <h3 className="text-base font-bold text-gray-900">
                          {ex.classCode || ex.class?.code || ex.className || 'Ca thi'}
                          {(ex.courseName || ex.class?.course?.name) ? ` - ${ex.courseName || ex.class?.course?.name}` : ''}
                        </h3>
                        <span className="text-xs text-gray-400">
                          Hình thức: {ex.examType}
                          {ex.durationMinutes ? ` • ${ex.durationMinutes} phút` : ''}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                          isAssigned ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ex.room || ex.roomName
                          ? `Phòng ${ex.room || ex.roomName}`
                          : roomsCount > 0
                          ? `Đã xếp ${roomsCount} phòng`
                          : 'Chưa xếp phòng'}
                      </span>
                    </div>

                    <div className="text-xs text-gray-600 bg-gray-50 p-3 rounded-xl space-y-1.5">
                      <div className="flex justify-between">
                        <span>Ngày & Giờ thi:</span>
                        <strong>{new Date(ex.examDate).toLocaleString('vi-VN')}</strong>
                      </div>
                      {ex.shift && (
                        <div className="flex justify-between">
                          <span>Ca thi:</span>
                          <strong>{ex.shift}</strong>
                        </div>
                      )}
                      {isStudent && (
                        <>
                          <div className="flex justify-between">
                            <span>Phòng thi:</span>
                            <strong className="text-blue-700">
                              {ex.room || ex.roomName || 'Đang sắp xếp'}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Số báo danh (SBD) / Ghế:</span>
                            <strong className="font-mono text-emerald-700">
                              {ex.candidateNumber || '—'}
                              {ex.seatNumber ? ` (Ghế ${ex.seatNumber})` : ''}
                            </strong>
                          </div>
                          {ex.isExamBanned && (
                            <div className="rounded bg-rose-100 text-rose-700 px-2 py-1 font-bold text-center">
                              Cảnh báo: Bạn đang bị CẤM THI môn này do nghỉ quá số buổi quy định!
                            </div>
                          )}
                          {ex.tuitionDebtBlocked && (
                            <div className="rounded bg-amber-100 text-amber-800 px-2 py-1 font-semibold text-center">
                              Lưu ý: Đang có công nợ học phí chưa hoàn tất.
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {!isStudent && (
                      <div className="flex items-center gap-2">
                        {isAdmin && !isAssigned && (
                          <button
                            onClick={() => openAssignRoomsModal(ex)}
                            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-xs font-semibold transition shadow-xs cursor-pointer"
                          >
                            Xếp Phòng Thi & Sinh SBD
                          </button>
                        )}
                        {isAssigned && (
                          <button
                            type="button"
                            onClick={() => handleOpenSeatingModal(ex)}
                            className="flex-1 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
                          >
                            Xem Phòng Thi & SBD
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExam(ex)}
                            className="border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtab 3: Rescore Requests */}
      {activeSubTab === 'rescore' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-bold text-gray-900 text-base">Đơn Phúc Khảo Điểm Thi</h3>
            {isStudent && (
              <button
                type="button"
                onClick={() => setShowCreateRescoreModal(true)}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Gửi Đơn Phúc Khảo
              </button>
            )}
          </div>

          {loadingRescore ? (
            <div className="py-8 text-center text-sm text-gray-500">Đang tải danh sách đơn phúc khảo...</div>
          ) : rescoreList.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-400">Chưa có đơn phúc khảo điểm nào.</div>
          ) : (
            <div className="space-y-3">
              {rescoreList.map((r) => (
                <div key={r.id} className="border border-gray-100 rounded-xl p-4 bg-gray-50/50 space-y-2">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span className="font-bold text-gray-900">
                        {r.student?.user?.profile?.fullName || r.studentName || 'Sinh viên'} (
                        {r.student?.studentCode || r.studentCode || '—'})
                      </span>
                      <span className="text-xs text-gray-500 block">
                        Lớp: {r.class?.code || r.className || '—'} • Phần điểm:{' '}
                        {r.requestedScoreComponent || r.component}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          r.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                      {isTeacher && r.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRescore(r);
                            setTeacherRescoreForm({
                              teacherReviewScore: Number(r.teacherReviewScore ?? r.currentScore ?? 0),
                              teacherReviewNote: r.teacherReviewNote || '',
                            });
                            setShowTeacherRescoreModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          Chấm Lại (B1)
                        </button>
                      )}
                      {isAdmin && r.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => openReviewRescoreModal(r)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <FileCheck className="w-3.5 h-3.5" /> Xử lý (B2)
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-gray-600 italic">"{r.reason}"</p>
                  {r.teacherReviewScore !== undefined && r.teacherReviewScore !== null && (
                    <p className="text-xs text-amber-800 font-medium">
                      GV chấm lại: <strong>{r.teacherReviewScore}</strong>
                      {r.teacherReviewNote ? ` — ${r.teacherReviewNote}` : ''}
                    </p>
                  )}
                  {r.resolutionNote && (
                    <p className="text-xs text-blue-700 font-medium">Kết quả xử lý: {r.resolutionNote}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Subtab 4: Question Bank */}
      {activeSubTab === 'question_bank' && !isStudent && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-80">
              <SearchableSelect
                options={courses.map((c) => ({
                  value: c.id,
                  label: `${c.code} - ${c.name}`,
                }))}
                value={selectedCourseId}
                onChange={(val) => {
                  setSelectedCourseId(val);
                  fetchQuestions(val);
                }}
                placeholder="-- Chọn Môn Học --"
                searchPlaceholder="Tìm môn học..."
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setQuestionForm((prev) => ({ ...prev, courseId: selectedCourseId }));
                setShowQuestionModal(true);
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-start"
            >
              <Plus className="w-4 h-4" /> Thêm Câu Hỏi
            </button>
          </div>

          {loadingQuestions ? (
            <div className="py-8 text-center text-sm text-gray-500">Đang tải ngân hàng câu hỏi...</div>
          ) : questions.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-400">
              Môn học này chưa có câu hỏi nào trong ngân hàng đề.
            </div>
          ) : (
            <div className="space-y-3">
              {questions.map((q: any, idx: number) => (
                <div key={q.id || idx} className="border border-gray-100 rounded-xl p-4 bg-gray-50/50 space-y-2">
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Câu {idx + 1}</span>
                    {q.difficulty && (
                      <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-semibold">
                        {q.difficulty}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-gray-800">{q.content}</p>
                  {Array.isArray(q.options) && q.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-700">
                      {q.options.map((opt: string, i: number) => (
                        <div
                          key={i}
                          className={`p-2 rounded-lg border ${
                            q.correctAnswer === opt
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold'
                              : 'border-gray-100 bg-white'
                          }`}
                        >
                          {opt}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Nhập điểm giảng viên */}
      {showGradeModal && selectedStudentGrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Nhập Điểm: {selectedStudentGrade.fullName}</h3>
              <button onClick={() => setShowGradeModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGradeSubmit} className="py-4 space-y-3 text-sm">
              {selectedStudentGrade.isExamBanned && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  Sinh viên này đang bị <strong>Cấm thi</strong> do vắng quá tỷ lệ quy định. Điểm thi cuối kỳ chỉ có thể là 0.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Điểm quá trình (0 - 10)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  required
                  value={gradeForm.processScore}
                  onChange={(e) => setGradeForm({ ...gradeForm, processScore: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Điểm giữa kỳ (0 - 10)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="10"
                  required
                  value={gradeForm.midtermScore}
                  onChange={(e) => setGradeForm({ ...gradeForm, midtermScore: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Điểm thi cuối kỳ (0 - 10)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max={selectedStudentGrade.isExamBanned ? 0 : 10}
                  required
                  value={gradeForm.finalScore}
                  onChange={(e) => setGradeForm({ ...gradeForm, finalScore: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGradeModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  Lưu Điểm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Admin Audit Edit Grades */}
      {showAdminAuditModal && selectedStudentGrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-rose-600 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5" /> Sửa Điểm Có Kiểm Toán (Audit)
              </h3>
              <button onClick={() => setShowAdminAuditModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdminAuditSubmit} className="py-4 space-y-3 text-sm">
              <p className="text-xs text-gray-500">
                Điều chỉnh điểm cho SV <strong>{selectedStudentGrade.fullName}</strong>. Mọi thay đổi đều được ghi vào GradeAuditLog.
              </p>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Quá trình</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={auditForm.processScore ?? ''}
                    onChange={(e) => setAuditForm({ ...auditForm, processScore: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Giữa kỳ</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={auditForm.midtermScore ?? ''}
                    onChange={(e) => setAuditForm({ ...auditForm, midtermScore: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Cuối kỳ</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={auditForm.finalScore ?? ''}
                    onChange={(e) => setAuditForm({ ...auditForm, finalScore: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Lý do điều chỉnh (bắt buộc)</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Vd: Phúc khảo điểm thi, quyết định hội đồng..."
                  value={auditForm.reason}
                  onChange={(e) => setAuditForm({ ...auditForm, reason: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminAuditModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  Xác Nhận & Lưu Audit Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tạo Lịch Thi Mới */}
      {showCreateExamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Tạo Ca Thi Mới</h3>
              <button onClick={() => setShowCreateExamModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateExamSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Lớp Học Phần *</label>
                <SearchableSelect
                  options={classes.map((c) => ({
                    value: c.id,
                    label: `${c.code} - ${c.course?.name || ''}`,
                  }))}
                  value={newExamForm.classId}
                  onChange={(val) => setNewExamForm({ ...newExamForm, classId: val })}
                  placeholder="-- Chọn Lớp Học Phần --"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ngày & Giờ Thi *</label>
                <input
                  required
                  type="datetime-local"
                  value={newExamForm.examDate}
                  onChange={(e) => setNewExamForm({ ...newExamForm, examDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Hình Thức Thi</label>
                <select
                  value={newExamForm.examType}
                  onChange={(e: any) => setNewExamForm({ ...newExamForm, examType: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                >
                  <option value="MULTIPLE_CHOICE">Trắc nghiệm</option>
                  <option value="ESSAY">Tự luận</option>
                  <option value="PRACTICAL">Thực hành</option>
                  <option value="ORAL">Vấn đáp</option>
                </select>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateExamModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium cursor-pointer"
                >
                  Tạo Ca Thi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Chia Phòng Thi */}
      {showRoomsModal && selectedExamForRooms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Phân Phòng Thi & Sinh SBD</h3>
              <button onClick={() => setShowRoomsModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAssignRoomsSubmit} className="py-4 space-y-3 text-sm">
              {roomConfigs.map((r, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    required
                    type="text"
                    placeholder="Tên phòng (A101)"
                    value={r.roomName}
                    onChange={(e) => {
                      const next = [...roomConfigs];
                      next[idx] = { ...next[idx], roomName: e.target.value };
                      setRoomConfigs(next);
                    }}
                    className="flex-1 px-3 py-2 border border-gray-200 rounded-xl"
                  />
                  <input
                    required
                    type="number"
                    min={1}
                    placeholder="Sức chứa"
                    value={r.capacity}
                    onChange={(e) => {
                      const next = [...roomConfigs];
                      next[idx] = { ...next[idx], capacity: Number(e.target.value) };
                      setRoomConfigs(next);
                    }}
                    className="w-24 px-3 py-2 border border-gray-200 rounded-xl"
                  />
                  {roomConfigs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRoomConfigs(roomConfigs.filter((_, i) => i !== idx))}
                      className="text-rose-600 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setRoomConfigs([...roomConfigs, { roomName: '', capacity: 30 }])}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                + Thêm phòng thi
              </button>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRoomsModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium cursor-pointer"
                >
                  Xếp Phòng & Sinh SBD
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tạo Đơn Phúc Khảo (SV) */}
      {showCreateRescoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Gửi Đơn Phúc Khảo Điểm</h3>
              <button onClick={() => setShowCreateRescoreModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateRescoreSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Lớp / Đầu điểm cần phúc khảo *
                </label>
                <SearchableSelect
                  options={myGradesSummary.grades
                    .filter((g: any) => Boolean(g.gradeId))
                    .map((g: any) => ({
                      value: String(g.gradeId),
                      label: `${g.classCode || g.class?.code || ''} - ${g.courseName || g.class?.course?.name || ''}`,
                    }))}
                  value={rescoreForm.gradeId}
                  onChange={(val) =>
                    setRescoreForm({
                      ...rescoreForm,
                      gradeId: val,
                      classId:
                        myGradesSummary.grades.find((g: any) => String(g.gradeId) === val)?.classId || '',
                    })
                  }
                  placeholder="-- Chọn Lớp Đã Công Bố Điểm --"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Thành phần điểm</label>
                <select
                  value={rescoreForm.requestedScoreComponent}
                  onChange={(e: any) =>
                    setRescoreForm({ ...rescoreForm, requestedScoreComponent: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                >
                  <option value="FINAL">Cuối kỳ (FINAL)</option>
                  <option value="MIDTERM">Giữa kỳ (MIDTERM)</option>
                  <option value="PROCESS">Quá trình (PROCESS)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Lý do phúc khảo *</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={rescoreForm.reason}
                  onChange={(e) => setRescoreForm({ ...rescoreForm, reason: e.target.value })}
                  placeholder="Mô tả rõ lý do yêu cầu kiểm tra lại điểm..."
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateRescoreModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium cursor-pointer"
                >
                  Gửi Đơn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Admin Xử lý Đơn Phúc Khảo */}
      {showReviewRescoreModal && selectedRescore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Xử Lý Đơn Phúc Khảo</h3>
              <button onClick={() => setShowReviewRescoreModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReviewRescoreSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Quyết định</label>
                <select
                  value={reviewForm.status}
                  onChange={(e: any) => setReviewForm({ ...reviewForm, status: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                >
                  <option value="APPROVED">Chấp nhận (APPROVED)</option>
                  <option value="REJECTED">Từ chối (REJECTED)</option>
                </select>
              </div>
              {reviewForm.status === 'APPROVED' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Điểm mới sau chấm lại (tuỳ chọn)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={reviewForm.newScore ?? ''}
                    onChange={(e) =>
                      setReviewForm({
                        ...reviewForm,
                        newScore: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ghi chú kết quả *</label>
                <textarea
                  required
                  rows={3}
                  value={reviewForm.resolutionNote}
                  onChange={(e) => setReviewForm({ ...reviewForm, resolutionNote: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReviewRescoreModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium cursor-pointer"
                >
                  Xác Nhận
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Thêm Câu Hỏi */}
      {showQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Thêm Câu Hỏi Ngân Hàng Đề</h3>
              <button onClick={() => setShowQuestionModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateQuestionSubmit} className="py-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tiêu đề câu hỏi *</label>
                  <input
                    required
                    type="text"
                    value={questionForm.title || ''}
                    onChange={(e) => setQuestionForm({ ...questionForm, title: e.target.value })}
                    placeholder="VD: Khái niệm cơ bản"
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Loại câu hỏi</label>
                  <select
                    value={questionForm.type || 'MULTIPLE_CHOICE'}
                    onChange={(e: any) => setQuestionForm({ ...questionForm, type: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
                  >
                    <option value="MULTIPLE_CHOICE">Trắc nghiệm</option>
                    <option value="ESSAY">Tự luận</option>
                    <option value="ORAL">Vấn đáp</option>
                    <option value="PROJECT">Đồ án</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nội dung câu hỏi *</label>
                <textarea
                  required
                  rows={3}
                  value={questionForm.content}
                  onChange={(e) => setQuestionForm({ ...questionForm, content: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(questionForm.options || ['', '', '', '']).map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    placeholder={`Phương án ${idx + 1}`}
                    value={opt}
                    onChange={(e) => {
                      const next = [...(questionForm.options || ['', '', '', ''])];
                      next[idx] = e.target.value;
                      setQuestionForm({ ...questionForm, options: next });
                    }}
                    className="px-3 py-2 border border-gray-200 rounded-xl text-xs"
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Đáp án đúng"
                  value={questionForm.correctAnswer || ''}
                  onChange={(e) => setQuestionForm({ ...questionForm, correctAnswer: e.target.value })}
                  className="px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
                <select
                  value={questionForm.difficulty || 'MEDIUM'}
                  onChange={(e: any) => setQuestionForm({ ...questionForm, difficulty: e.target.value })}
                  className="px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
                >
                  <option value="EASY">Dễ (EASY)</option>
                  <option value="MEDIUM">Trung bình (MEDIUM)</option>
                  <option value="HARD">Khó (HARD)</option>
                </select>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuestionModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl font-medium cursor-pointer"
                >
                  Lưu Câu Hỏi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Xem Danh Sách Phòng Thi & SBD */}
      {showSeatingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-xl border border-gray-100 max-h-[85vh] flex flex-col">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Danh Sách Phòng Thi & Số Báo Danh</h3>
              <button onClick={() => setShowSeatingModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {loadingSeating ? (
                <div className="py-10 text-center text-xs text-gray-500">Đang tải danh sách phòng thi...</div>
              ) : !seatingData ? (
                <div className="py-10 text-center text-xs text-gray-400">Chưa có dữ liệu xếp phòng.</div>
              ) : (
                (Array.isArray(seatingData?.rooms) ? seatingData.rooms : [seatingData]).map((rm: any, idx: number) => (
                  <div key={rm.id || idx} className="rounded-xl border border-gray-200 overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2 text-xs font-bold text-gray-800 flex justify-between">
                      <span>Phòng {rm.roomName || 'Thi'}</span>
                      <span>Sức chứa: {rm.capacity || rm.seatings?.length || 0}</span>
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white border-b border-gray-100 text-gray-500">
                        <tr>
                          <th className="py-2 px-3">SBD</th>
                          <th className="py-2 px-3">Ghế</th>
                          <th className="py-2 px-3">MSSV</th>
                          <th className="py-2 px-3">Họ Tên</th>
                          <th className="py-2 px-3 text-right">Tình Trạng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {(rm.seatings || rm.students || []).map((st: any, sIdx: number) => (
                          <tr key={st.id || sIdx}>
                            <td className="py-2 px-3 font-mono font-bold text-blue-700">{st.candidateNumber || '—'}</td>
                            <td className="py-2 px-3">{st.seatNumber ?? sIdx + 1}</td>
                            <td className="py-2 px-3 font-mono">{st.student?.studentCode || st.studentCode || '—'}</td>
                            <td className="py-2 px-3 font-medium">
                              {st.student?.user?.profile?.fullName || st.fullName || 'Sinh viên'}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {st.isEligible === false ? (
                                <span className="text-rose-600 font-semibold">{st.ineligibleNote || 'Cấm thi'}</span>
                              ) : (
                                <span className="text-emerald-700 font-semibold">Đủ ĐK</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cấu Hình Trọng Số Điểm */}
      {showWeightsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Cấu Hình Trọng Số (%)</h3>
              <button onClick={() => setShowWeightsModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveWeights} className="py-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-gray-700">Quá trình (%)</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  value={weightsForm.processWeight}
                  onChange={(e) => setWeightsForm({ ...weightsForm, processWeight: Number(e.target.value) })}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700">Giữa kỳ (%)</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  value={weightsForm.midtermWeight}
                  onChange={(e) => setWeightsForm({ ...weightsForm, midtermWeight: Number(e.target.value) })}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700">Cuối kỳ (%)</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  value={weightsForm.finalWeight}
                  onChange={(e) => setWeightsForm({ ...weightsForm, finalWeight: Number(e.target.value) })}
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowWeightsModal(false)} className="px-3 py-2 bg-gray-100 rounded-xl">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-xl font-semibold cursor-pointer">
                  Lưu Trọng Số
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nhập Điểm Hàng Loạt */}
      {showBatchGradeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-xl border border-gray-100 max-h-[88vh] flex flex-col">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Nhập Điểm Hàng Loạt</h3>
              <button onClick={() => setShowBatchGradeModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBatchGradeSubmit} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto py-3">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      <th className="py-2 px-3">MSSV</th>
                      <th className="py-2 px-3">Họ Tên</th>
                      <th className="py-2 px-3 text-center">Quá Trình</th>
                      <th className="py-2 px-3 text-center">Giữa Kỳ</th>
                      <th className="py-2 px-3 text-center">Cuối Kỳ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {batchGradeRows.map((row, idx) => (
                      <tr key={row.studentId}>
                        <td className="py-2 px-3 font-mono font-semibold text-blue-700">{row.studentCode}</td>
                        <td className="py-2 px-3 font-medium">
                          {row.fullName}
                          {row.isExamBanned && (
                            <span className="ml-1.5 text-[10px] font-bold text-rose-600">(Cấm thi)</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={10}
                            value={row.processScore}
                            onChange={(e) =>
                              setBatchGradeRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, processScore: Number(e.target.value) } : r))
                              )
                            }
                            className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-center"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={10}
                            value={row.midtermScore}
                            onChange={(e) =>
                              setBatchGradeRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, midtermScore: Number(e.target.value) } : r))
                              )
                            }
                            className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-center"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={row.isExamBanned ? 0 : 10}
                            disabled={row.isExamBanned}
                            value={row.isExamBanned ? 0 : row.finalScore}
                            onChange={(e) =>
                              setBatchGradeRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, finalScore: Number(e.target.value) } : r))
                              )
                            }
                            className="w-20 px-2 py-1 border border-gray-200 rounded-lg text-center disabled:bg-gray-100"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
                <button type="button" onClick={() => setShowBatchGradeModal(false)} className="px-4 py-2 bg-gray-100 rounded-xl text-xs">
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={batchSaving}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {batchSaving ? 'Đang lưu...' : 'Lưu Bảng Điểm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Giảng Viên Chấm Lại Phúc Khảo (Bước 1) */}
      {showTeacherRescoreModal && selectedRescore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">Giảng Viên Chấm Lại (Bước 1)</h3>
              <button onClick={() => setShowTeacherRescoreModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleTeacherReviewRescoreSubmit} className="py-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-gray-700">Điểm chấm lại đề xuất *</label>
                <input
                  required
                  type="number"
                  step="0.1"
                  min={0}
                  max={10}
                  value={teacherRescoreForm.teacherReviewScore}
                  onChange={(e) =>
                    setTeacherRescoreForm({
                      ...teacherRescoreForm,
                      teacherReviewScore: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700">Nhận xét chấm lại *</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={teacherRescoreForm.teacherReviewNote}
                  onChange={(e) =>
                    setTeacherRescoreForm({ ...teacherRescoreForm, teacherReviewNote: e.target.value })
                  }
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowTeacherRescoreModal(false)} className="px-4 py-2 bg-gray-100 rounded-xl">
                  Hủy
                </button>
                <button type="submit" className="px-4 py-2 bg-amber-600 text-white rounded-xl font-semibold cursor-pointer">
                  Gửi Lên Khảo Thí
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
