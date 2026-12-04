import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  lmsService,
  type QuizData,
  type QuestionBankData,
} from '../../../../services/lms.service';
import {
  Clock,
  ShieldAlert,
  AlertTriangle,
  Play,
  Plus,
  X,
  FileQuestion,
  Lock,
  Award,
  Timer,
  Edit2,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { LmsConfirmModal, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';

const toLocalDatetimeInput = (raw?: string): string => {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const normalizeMonitoringRow = (m: any, idx: number) => ({
  ...m,
  studentId: m.studentId || m.student?.id || m.id || `st-${idx}`,
  studentCode: m.student?.studentCode || m.studentCode || '—',
  fullName: m.student?.user?.profile?.fullName || m.fullName || 'Thí sinh',
  startTime: m.startTime ? new Date(m.startTime).toLocaleTimeString('vi-VN') : '—',
  progress: m.progress || (m.status === 'SUBMITTED' ? 'Đã nộp bài' : 'Đang làm bài'),
  tabSwitchCount: Number(m.tabSwitchCount ?? 0),
  status: m.status || 'IN_PROGRESS',
});

interface LmsQuizzesProps {
  classId: string;
  courseId?: string;
  user: any;
  isAdminAuditor?: boolean;
}

export const LmsQuizzes: React.FC<LmsQuizzesProps> = ({
  classId,
  courseId,
  user,
  isAdminAuditor = false,
}) => {
  const isAdmin = user?.role === 'ADMIN' || isAdminAuditor;
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const isStudent = user?.role === 'STUDENT' && !isAdminAuditor;
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmText?: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const [subTab, setSubTab] = useState<'quizzes' | 'question_bank' | 'monitoring'>('quizzes');

  // Quizzes, Question Bank & Real-time Monitoring (always fetched from API)
  const [quizzes, setQuizzes] = useState<QuizData[]>([]);
  const [questions, setQuestions] = useState<QuestionBankData[]>([]);
  const [monitoringList, setMonitoringList] = useState<any[]>([]);
  const [monitorQuizId, setMonitorQuizId] = useState<string>('');
  const lastCheatAtRef = useRef<number>(0);

  const updateQuizzesState = (updater: (prev: QuizData[]) => QuizData[]) => {
    setQuizzes(updater);
  };

  const updateQuestionsState = (updater: (prev: QuestionBankData[]) => QuestionBankData[]) => {
    setQuestions(updater);
  };

  const [loadingMonitoring, setLoadingMonitoring] = useState(false);
  const fetchMonitoring = useCallback(async (quizId: string) => {
    if (!quizId) {
      setMonitoringList([]);
      return;
    }
    setLoadingMonitoring(true);
    try {
      const res = await lmsService.getQuizMonitoring(quizId);
      const list = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.data)
        ? res.data.data
        : [];
      setMonitoringList(list.map(normalizeMonitoringRow));
    } catch {
      setMonitoringList([]);
    } finally {
      setLoadingMonitoring(false);
    }
  }, []);

  useEffect(() => {
    if (!classId) {
      setQuizzes([]);
      setQuestions([]);
      setMonitoringList([]);
      return;
    }

    let cancelled = false;
    lmsService
      .getQuizzes(classId)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.data?.data)
          ? res.data.data
          : [];
        setQuizzes(list);
        if (list.length > 0 && !monitorQuizId) {
          setMonitorQuizId(list[0].id || '');
        } else if (list.length === 0) {
          setMonitorQuizId('');
        }
      })
      .catch(() => {
        if (!cancelled) setQuizzes([]);
      });

    if (courseId && (isAdmin || isTeacher)) {
      lmsService
        .getQuestionBank(courseId)
        .then((res) => {
          if (cancelled) return;
          const qList = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res?.data?.data)
            ? res.data.data
            : [];
          setQuestions(qList);
        })
        .catch(() => {
          if (!cancelled) setQuestions([]);
        });
    } else {
      setQuestions([]);
    }

    return () => {
      cancelled = true;
    };
  }, [classId, courseId, isAdmin, isTeacher]);

  useEffect(() => {
    if (subTab !== 'monitoring' || !monitorQuizId || (!isAdmin && !isTeacher)) {
      return;
    }
    void fetchMonitoring(monitorQuizId);
  }, [subTab, monitorQuizId, isAdmin, isTeacher, fetchMonitoring]);

  // ACTIVE EXAM STATE (STUDENT & TEACHER PREVIEW)
  const [activeQuiz, setActiveQuiz] = useState<QuizData | null>(null);
  const [examAttemptId, setExamAttemptId] = useState<string>('');
  const [examQuestions, setExamQuestions] = useState<QuestionBankData[]>([]);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [quizPasswordInput, setQuizPasswordInput] = useState('');
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [isExamRunning, setIsExamRunning] = useState(false);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(15 * 60);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [studentAnswers, setStudentAnswers] = useState<Record<string, string>>({});
  const [autoSaveStatus, setAutoSaveStatus] = useState<string>('Đã kết nối');
  const [tabSwitchAlert, setTabSwitchAlert] = useState<{ show: boolean; count: number }>({ show: false, count: 0 });
  const [examResult, setExamResult] = useState<any | null>(null);
  const [showAnswerReview, setShowAnswerReview] = useState(false);

  // Teacher Modals
  const [showCreateQuizModal, setShowCreateQuizModal] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [showAddQuestionModal, setShowAddQuestionModal] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);

  const defaultQuizForm = (): QuizData => {
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    return {
      classId,
      title: '',
      description: '',
      durationMinutes: 15,
      openTime: toLocalDatetimeInput(now.toISOString()),
      closeTime: toLocalDatetimeInput(nextWeek.toISOString()),
      password: '',
      maxAttempts: 1,
      passingScore: 5.0,
      shuffleQuestions: true,
      shuffleOptions: true,
      questionMatrix: { difficulty: { EASY: 0, MEDIUM: 0, HARD: 0 } },
    };
  };

  const defaultQuestionForm = (): QuestionBankData => ({
    courseId: courseId || '',
    title: '',
    chapter: 'Chương 1',
    difficulty: 'MEDIUM',
    content: '',
    options: ['', '', '', ''],
    answer: '',
  });

  const [newQuizForm, setNewQuizForm] = useState<QuizData>(defaultQuizForm);
  const [newQuestionForm, setNewQuestionForm] = useState<QuestionBankData>(defaultQuestionForm);
  const [correctOptionIdx, setCorrectOptionIdx] = useState<number>(0);

  useEscapeKey(showPasswordModal, () => setShowPasswordModal(false));
  useEscapeKey(showCreateQuizModal, () => {
    setShowCreateQuizModal(false);
    setEditingQuizId(null);
  });
  useEscapeKey(showAddQuestionModal, () => {
    setShowAddQuestionModal(false);
    setEditingQuestionId(null);
  });
  useEscapeKey(Boolean(examResult), () => {
    setExamResult(null);
    setActiveQuiz(null);
    setShowAnswerReview(false);
  });

  const executeSubmitExam = useCallback(async () => {
    setIsExamRunning(false);

    if (!isPreviewMode && examAttemptId) {
      try {
        const res = await lmsService.submitQuiz(examAttemptId);
        const attempt = res?.data?.data || res?.data;
        const score = Number(attempt?.score ?? 0);
        const tabSwitches = Number(attempt?.tabSwitchCount ?? tabSwitchAlert.count);
        setExamResult({
          score,
          totalQuestions: examQuestions.length,
          passed: score >= (activeQuiz?.passingScore || 5.0),
          tabSwitches,
          isServerGraded: true,
        });
        showToast(`Đã nộp bài thi thành công! Điểm số: ${score}/10.`);
      } catch (err: any) {
        showToast(
          err?.response?.data?.message || 'Không thể nộp bài thi lên máy chủ. Vui lòng thử lại.',
          'error'
        );
      }
      return;
    }

    let correctCount = 0;
    examQuestions.forEach((q) => {
      if (q.answer && studentAnswers[q.id!] === q.answer) {
        correctCount++;
      }
    });

    const score = examQuestions.length > 0 ? Math.round((correctCount / examQuestions.length) * 100) / 10 : 0;
    setExamResult({
      score,
      totalQuestions: examQuestions.length,
      correctCount,
      passed: score >= (activeQuiz?.passingScore || 5.0),
      tabSwitches: tabSwitchAlert.count,
      isServerGraded: false,
    });
    showToast(`Hoàn tất xem trước đề thi! Điểm số: ${score}/10.`);
  }, [isPreviewMode, examAttemptId, examQuestions, studentAnswers, activeQuiz, tabSwitchAlert.count, showToast]);

  const handleSubmitExam = useCallback(
    (isTimeOut = false) => {
      if (isTimeOut) {
        void executeSubmitExam();
        return;
      }
      setConfirmState({
        open: true,
        title: 'Xác Nhận Nộp Bài Thi',
        message: 'Bạn có chắc chắn muốn nộp bài thi? Không thể thay đổi đáp án sau khi nộp.',
        confirmText: 'Nộp Bài Thi',
        danger: false,
        onConfirm: () => {
          setConfirmState((prev) => ({ ...prev, open: false }));
          void executeSubmitExam();
        },
      });
    },
    [executeSubmitExam]
  );

  const submitExamRef = useRef(handleSubmitExam);
  submitExamRef.current = handleSubmitExam;

  // Countdown timer effect (only depends on isExamRunning to avoid resetting interval per answer)
  useEffect(() => {
    if (!isExamRunning) return;
    const timer = setInterval(() => {
      setTimeLeftSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => submitExamRef.current(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isExamRunning]);

  const handleTriggerCheatingLog = useCallback(
    async (details: string) => {
      const now = Date.now();
      if (now - lastCheatAtRef.current < 1000) return;
      lastCheatAtRef.current = now;

      setTabSwitchAlert((prev) => ({
        show: true,
        count: prev.count + 1,
      }));

      try {
        if (examAttemptId) {
          await lmsService.logCheating(examAttemptId, {
            event: 'TAB_SWITCH',
            details,
          });
        }
      } catch {
        // fallback
      }
    },
    [examAttemptId]
  );

  // Anti-cheating listeners (Tab Switch & Blur Detection)
  useEffect(() => {
    if (!isExamRunning) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleTriggerCheatingLog('Sinh viên chuyển sang tab hoặc cửa sổ khác');
      }
    };

    const handleWindowBlur = () => {
      handleTriggerCheatingLog('Cửa sổ làm bài thi bị mất tiêu điểm (Window blur)');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isExamRunning, handleTriggerCheatingLog]);

  const handleStartExamPrompt = (quiz: QuizData) => {
    setActiveQuiz(quiz);
    if ((quiz.hasPassword || quiz.password) && isStudent) {
      setQuizPasswordInput('');
      setShowPasswordModal(true);
    } else {
      void startExamDirectly(quiz);
    }
  };

  const handleConfirmPassword = () => {
    void startExamDirectly(activeQuiz!, quizPasswordInput);
  };

  const startExamDirectly = async (quiz: QuizData, enteredPassword?: string) => {
    if (startingQuiz) return;

    if (!isStudent) {
      if (questions.length === 0) {
        showToast('Ngân hàng câu hỏi của môn học đang trống. Hãy thêm câu hỏi trước khi xem trước.', 'error');
        return;
      }
      setShowPasswordModal(false);
      setIsPreviewMode(true);
      setExamAttemptId('');
      setExamQuestions(questions);
      setTimeLeftSeconds((quiz.durationMinutes || 15) * 60);
      setStudentAnswers({});
      setCurrentQuestionIdx(0);
      setTabSwitchAlert({ show: false, count: 0 });
      setExamResult(null);
      setIsExamRunning(true);
      return;
    }

    setStartingQuiz(true);
    try {
      const res = await lmsService.startQuiz(quiz.id!, enteredPassword);
      const data = res?.data?.data || res?.data;
      const attemptId = data?.attemptId || data?.id || '';
      const startedQuestions: QuestionBankData[] = Array.isArray(data?.questions) ? data.questions : [];
      if (!attemptId || startedQuestions.length === 0) {
        showToast('Bài kiểm tra chưa có câu hỏi hoặc không thể khởi tạo lượt thi.', 'error');
        return;
      }
      setShowPasswordModal(false);
      setIsPreviewMode(false);
      setExamAttemptId(attemptId);
      setExamQuestions(startedQuestions);
      setTimeLeftSeconds((data?.durationMinutes || quiz.durationMinutes || 15) * 60);
      setStudentAnswers({});
      setCurrentQuestionIdx(0);
      setTabSwitchAlert({ show: false, count: 0 });
      setExamResult(null);
      setIsExamRunning(true);
    } catch (err: any) {
      if (err?.response?.data?.errorCode === 'QUIZ_PASSWORD_INVALID' && !showPasswordModal) {
        setQuizPasswordInput('');
        setShowPasswordModal(true);
      }
      showToast(
        err?.response?.data?.message || 'Không thể bắt đầu bài thi. Vui lòng kiểm tra mật khẩu hoặc thời gian mở đề.',
        'error'
      );
    } finally {
      setStartingQuiz(false);
    }
  };

  // Real-time auto save answer
  const handleSelectAnswer = async (questionId: string, answer: string) => {
    setStudentAnswers((prev) => ({ ...prev, [questionId]: answer }));
    setAutoSaveStatus('Đang lưu...');

    try {
      if (examAttemptId) {
        await lmsService.saveQuizAnswer(examAttemptId, {
          questionBankId: questionId,
          studentAnswer: answer,
        });
      }
      setTimeout(() => setAutoSaveStatus('Đã lưu đáp án ✓'), 300);
    } catch {
      setAutoSaveStatus('Đã lưu bộ nhớ tạm');
    }
  };

  const handleReopenAttempt = async (studentId: string) => {
    const targetQuizId = monitorQuizId || quizzes[0]?.id;
    if (!targetQuizId) {
      showToast('Vui lòng chọn bài thi cần mở lại lượt thi.', 'error');
      return;
    }
    try {
      await lmsService.reopenQuizAttempt(targetQuizId, studentId, 'Giảng viên mở lại lượt thi');
      setMonitoringList((prev) =>
        prev.map((s) => (s.studentId === studentId ? { ...s, status: 'REOPENED', tabSwitchCount: 0 } : s))
      );
      showToast('Đã mở lại lượt thi thành công cho sinh viên!');
    } catch (err: any) {
      showToast(
        err?.response?.data?.message || 'Không thể mở lại lượt thi. Vui lòng thử lại.',
        'error'
      );
    }
  };

  const handleOpenCreateQuizModal = () => {
    setEditingQuizId(null);
    setNewQuizForm(defaultQuizForm());
    setShowCreateQuizModal(true);
  };

  const handleOpenEditQuiz = (quiz: QuizData) => {
    setEditingQuizId(quiz.id || null);
    setNewQuizForm({
      classId,
      title: quiz.title || '',
      description: quiz.description || '',
      durationMinutes: quiz.durationMinutes || 15,
      openTime: toLocalDatetimeInput(quiz.openTime),
      closeTime: toLocalDatetimeInput(quiz.closeTime),
      password: quiz.password || '',
      maxAttempts: quiz.maxAttempts || 1,
      passingScore: quiz.passingScore || 5.0,
      shuffleQuestions: quiz.shuffleQuestions ?? true,
      shuffleOptions: quiz.shuffleOptions ?? true,
      questionMatrix: quiz.questionMatrix || { difficulty: { EASY: 0, MEDIUM: 0, HARD: 0 } },
    });
    setShowCreateQuizModal(true);
  };

  const handleDeleteQuiz = (quizId?: string) => {
    if (!quizId) return;
    setConfirmState({
      open: true,
      title: 'Xóa Đề Thi / Quiz',
      message: 'Bạn có chắc chắn muốn xóa đề thi này? Thao tác này không thể hoàn tác.',
      confirmText: 'Xóa',
      danger: true,
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await lmsService.deleteQuiz(quizId);
          updateQuizzesState((prev) => prev.filter((q) => q.id !== quizId));
          if (monitorQuizId === quizId) setMonitorQuizId('');
          showToast('Đã xóa đề thi thành công.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa đề thi trên máy chủ.', 'error');
        }
      },
    });
  };

  const handleCreateQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!newQuizForm.openTime || !newQuizForm.closeTime) {
      showToast('Vui lòng chọn thời gian mở và đóng đề thi.', 'error');
      return;
    }
    const openDate = new Date(newQuizForm.openTime);
    const closeDate = new Date(newQuizForm.closeTime);
    if (Number.isNaN(openDate.getTime()) || Number.isNaN(closeDate.getTime()) || closeDate <= openDate) {
      showToast('Thời gian đóng đề phải sau thời gian mở đề.', 'error');
      return;
    }

    const payload: QuizData = {
      ...newQuizForm,
      classId,
      openTime: openDate.toISOString(),
      closeTime: closeDate.toISOString(),
      password: newQuizForm.password?.trim() || undefined,
    };

    setSubmitting(true);
    try {
      if (editingQuizId) {
        const res = await lmsService.updateQuiz(editingQuizId, payload);
        const updated = res?.data?.data || res?.data;
        updateQuizzesState((prev) =>
          prev.map((q) => (q.id === editingQuizId ? { ...q, ...payload, ...(updated || {}), classId } : q))
        );
        setEditingQuizId(null);
        setNewQuizForm(defaultQuizForm());
        setShowCreateQuizModal(false);
        showToast('Đã cập nhật đề thi thành công.');
        return;
      }

      const res = await lmsService.createQuiz(payload);
      const createdData = res?.data?.data || res?.data;
      const created: QuizData = {
        ...payload,
        ...(createdData || {}),
        id: createdData?.id || `quiz-${Date.now()}`,
      };
      updateQuizzesState((prev) => [created, ...prev]);
      if (!monitorQuizId && created.id) setMonitorQuizId(created.id);
      setNewQuizForm(defaultQuizForm());
      setShowCreateQuizModal(false);
      showToast('Đã tạo đề thi mới thành công.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu đề thi lên máy chủ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAddQuestionModal = () => {
    if (!courseId) {
      showToast('Lớp học phần chưa có thông tin môn học (courseId) để thêm câu hỏi.', 'error');
      return;
    }
    setEditingQuestionId(null);
    setNewQuestionForm(defaultQuestionForm());
    setCorrectOptionIdx(0);
    setShowAddQuestionModal(true);
  };

  const handleOpenEditQuestion = (q: QuestionBankData) => {
    setEditingQuestionId(q.id || null);
    const paddedOpts = [0, 1, 2, 3].map((i) => q.options?.[i] || '');
    const foundIdx = paddedOpts.findIndex((o) => o === q.answer);
    setCorrectOptionIdx(foundIdx >= 0 ? foundIdx : 0);
    setNewQuestionForm({
      courseId: q.courseId || courseId || '',
      title: q.title || '',
      chapter: q.chapter || 'Chương 1',
      difficulty: q.difficulty || 'MEDIUM',
      content: q.content || '',
      options: paddedOpts,
      answer: q.answer || paddedOpts[0] || '',
    });
    setShowAddQuestionModal(true);
  };

  const handleDeleteQuestion = (questionId?: string) => {
    if (!questionId) return;
    setConfirmState({
      open: true,
      title: 'Xóa Câu Hỏi',
      message: 'Bạn có chắc chắn muốn xóa câu hỏi này khỏi ngân hàng?',
      confirmText: 'Xóa',
      danger: true,
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await lmsService.deleteQuestionBank(questionId);
          updateQuestionsState((prev) => prev.filter((q) => q.id !== questionId));
          showToast('Đã xóa câu hỏi khỏi ngân hàng.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa câu hỏi trên máy chủ.', 'error');
        }
      },
    });
  };

  const handleAddQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const targetCourseId = newQuestionForm.courseId || courseId || '';
    if (!targetCourseId) {
      showToast('Thiếu mã môn học (courseId) để lưu câu hỏi.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const opts = newQuestionForm.options || ['', '', '', ''];
      const selectedAnswer = opts[correctOptionIdx]?.trim() || newQuestionForm.answer.trim();
      const payload: QuestionBankData = {
        ...newQuestionForm,
        courseId: targetCourseId,
        title: newQuestionForm.title || newQuestionForm.content.slice(0, 40),
        options: opts,
        answer: selectedAnswer,
      };

      if (editingQuestionId) {
        const res = await lmsService.updateQuestionBank(editingQuestionId, payload);
        const updated = res?.data?.data || res?.data;
        updateQuestionsState((prev) =>
          prev.map((q) => (q.id === editingQuestionId ? { ...q, ...payload, ...(updated || {}) } : q))
        );
        setEditingQuestionId(null);
        setNewQuestionForm(defaultQuestionForm());
        setCorrectOptionIdx(0);
        setShowAddQuestionModal(false);
        showToast('Đã cập nhật câu hỏi thành công.');
        return;
      }

      const res = await lmsService.addQuestionBank(payload);
      const createdData = res?.data?.data || res?.data;
      const created: QuestionBankData = {
        ...payload,
        ...(createdData || {}),
        id: createdData?.id || `qb-${Date.now()}`,
      };
      updateQuestionsState((prev) => [...prev, created]);
      setNewQuestionForm(defaultQuestionForm());
      setCorrectOptionIdx(0);
      setShowAddQuestionModal(false);
      showToast('Đã thêm câu hỏi mới vào ngân hàng.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu câu hỏi lên máy chủ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="space-y-6">
      {/* FULLSCREEN EXAM RUNNER FOR STUDENT / PREVIEW */}
      {isExamRunning && activeQuiz && (
        <div className="fixed inset-0 z-50 bg-[#f8fafc] flex flex-col animate-in fade-in">
          {/* Exam Header */}
          <header className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-6 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 font-bold">
                <FileQuestion className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-gray-900">{activeQuiz.title}</h3>
                <span className="text-[11px] text-gray-400 font-medium">
                  {autoSaveStatus} • Thí sinh: {user?.profile?.fullName || user?.fullName || user?.username || 'Sinh viên'}
                </span>
              </div>
            </div>

            {/* Countdown Timer with warning styling */}
            <div className="flex items-center gap-4">
              <div
                className={`flex items-center gap-2 rounded-xl px-4 py-2 font-mono text-base font-bold transition shadow-xs ${
                  timeLeftSeconds < 120
                    ? 'bg-rose-500 text-white animate-pulse'
                    : 'bg-gray-100 text-gray-800 border border-gray-200'
                }`}
              >
                <Timer className="h-4 w-4" />
                <span>{formatTimer(timeLeftSeconds)}</span>
              </div>

              <button
                onClick={() => handleSubmitExam(false)}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition cursor-pointer shadow-xs"
              >
                Nộp Bài Thi
              </button>
            </div>
          </header>

          {/* Exam Content Body */}
          <div className="flex-1 flex overflow-hidden">
            {/* Left Question Area */}
            <main className="flex-1 overflow-y-auto p-6 md:p-10 max-w-4xl mx-auto w-full">
              {examQuestions[currentQuestionIdx] && (
                <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm space-y-6">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                    <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                      Câu Hỏi {currentQuestionIdx + 1} / {examQuestions.length}
                    </span>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                      Độ khó: {examQuestions[currentQuestionIdx].difficulty || 'MEDIUM'}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-gray-900 leading-relaxed">
                    {examQuestions[currentQuestionIdx].content}
                  </h4>

                  {/* Options */}
                  <div className="space-y-3 pt-2">
                    {examQuestions[currentQuestionIdx].options?.map((opt, oIdx) => {
                      const isSelected = studentAnswers[examQuestions[currentQuestionIdx].id!] === opt;
                      return (
                        <div
                          key={oIdx}
                          onClick={() => handleSelectAnswer(examQuestions[currentQuestionIdx].id!, opt)}
                          className={`flex items-center gap-3 rounded-xl border p-4 cursor-pointer transition ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/60 text-blue-900 font-semibold shadow-xs'
                              : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-700'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              isSelected ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {String.fromCharCode(65 + oIdx)}
                          </span>
                          <span className="text-xs">{opt}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Navigation prev/next */}
                  <div className="flex items-center justify-between pt-6 border-t border-gray-100">
                    <button
                      disabled={currentQuestionIdx === 0}
                      onClick={() => setCurrentQuestionIdx((p) => p - 1)}
                      className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                    >
                      ← Câu Trước
                    </button>
                    <button
                      disabled={currentQuestionIdx === examQuestions.length - 1}
                      onClick={() => setCurrentQuestionIdx((p) => p + 1)}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
                    >
                      Câu Tiếp Theo →
                    </button>
                  </div>
                </div>
              )}
            </main>

            {/* Right Question Palette */}
            <aside className="w-72 border-l border-gray-200 bg-white p-6 hidden lg:block overflow-y-auto">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-4">Danh Sách Câu Hỏi</h4>
              <div className="grid grid-cols-4 gap-2">
                {examQuestions.map((q, idx) => {
                  const isAnswered = Boolean(studentAnswers[q.id!]);
                  const isCurrent = currentQuestionIdx === idx;
                  return (
                    <button
                      key={idx}
                      onClick={() => setCurrentQuestionIdx(idx)}
                      className={`h-10 rounded-xl text-xs font-bold transition cursor-pointer ${
                        isCurrent
                          ? 'ring-2 ring-blue-600 bg-blue-50 text-blue-700'
                          : isAnswered
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 space-y-2 text-[11px] text-gray-500 border-t border-gray-100 pt-4">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-emerald-600" />
                  <span>Đã trả lời</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-gray-200" />
                  <span>Chưa trả lời</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border-2 border-blue-600" />
                  <span>Đang xem</span>
                </div>
              </div>
            </aside>
          </div>

          {/* ANTI-CHEATING ALERT MODAL */}
          {tabSwitchAlert.show && (
            <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl border-2 border-rose-500">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600 mb-3 animate-bounce">
                  <ShieldAlert className="h-8 w-8" />
                </div>
                <h3 className="text-base font-bold text-rose-900">CẢNH BÁO VI PHẠM PHÒNG THI!</h3>
                <p className="mt-2 text-xs text-gray-600 leading-relaxed">
                  Hệ thống phát hiện bạn vừa rời khỏi màn hình làm bài thi (Chuyển tab / Mất tiêu điểm).
                </p>
                <div className="my-3 rounded-lg bg-rose-50 p-2.5 text-xs font-bold text-rose-700">
                  Số lần vi phạm ghi nhận: {tabSwitchAlert.count} lần
                </div>
                <p className="text-[11px] text-gray-400">
                  Mọi hành vi đều được tự động lưu vào hệ thống giám sát và chuyển cho giảng viên xử lý.
                </p>
                <button
                  onClick={() => setTabSwitchAlert((prev) => ({ ...prev, show: false }))}
                  className="mt-4 w-full rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700 transition cursor-pointer shadow-sm"
                >
                  Tôi Đã Hiểu Và Quay Lại Làm Bài
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXAM RESULT MODAL */}
      {examResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in">
          <div
            className={`w-full rounded-2xl bg-white p-6 text-center shadow-2xl max-h-[90vh] overflow-y-auto transition-all ${
              showAnswerReview ? 'max-w-2xl' : 'max-w-md'
            }`}
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-3">
              <Award className="h-8 w-8" />
            </div>
            <h3 className="text-lg font-bold text-gray-900">Kết Quả Bài Thi Trắc Nghiệm</h3>
            <p className="text-xs text-gray-500 mt-1">{activeQuiz?.title}</p>

            <div className="my-5 rounded-2xl bg-gray-50 p-4 border border-gray-100 grid grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Điểm Tổng Kết</span>
                <p className="text-3xl font-extrabold text-blue-600 font-mono mt-0.5">{examResult.score}/10</p>
              </div>
              <div>
                <span className="text-[11px] text-gray-400 uppercase font-semibold">
                  {examResult.isServerGraded ? 'Tổng Số Câu' : 'Số Câu Đúng'}
                </span>
                <p className="text-3xl font-extrabold text-emerald-600 font-mono mt-0.5">
                  {examResult.isServerGraded
                    ? `${examResult.totalQuestions} câu`
                    : `${examResult.correctCount}/${examResult.totalQuestions}`}
                </p>
              </div>
            </div>

            <div className="text-xs space-y-1 mb-4">
              <p>
                Trạng thái:{' '}
                <strong className={examResult.passed ? 'text-emerald-600' : 'text-rose-600'}>
                  {examResult.passed ? 'ĐẠT YÊU CẦU' : 'KHÔNG ĐẠT'}
                </strong>
              </p>
              {examResult.tabSwitches > 0 && (
                <p className="text-amber-600 font-semibold">
                  Số lần cảnh báo chuyển tab ghi nhận: {examResult.tabSwitches} lần
                </p>
              )}
            </div>

            {showAnswerReview && !examResult.isServerGraded && (
              <div className="my-4 text-left space-y-2.5 max-h-72 overflow-y-auto border-t border-b border-gray-100 py-3">
                {examQuestions.map((q, idx) => {
                  const chosen = studentAnswers[q.id!] || '';
                  const isCorrect = chosen === q.answer;
                  return (
                    <div
                      key={q.id || idx}
                      className={`rounded-xl border p-3 text-xs space-y-1 ${
                        isCorrect
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-rose-200 bg-rose-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-gray-800">
                          Câu {idx + 1}: {q.content}
                        </span>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                            isCorrect
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {isCorrect ? 'Đúng' : 'Sai'}
                        </span>
                      </div>
                      <p className="text-gray-600">
                        Bạn chọn:{' '}
                        <strong className={isCorrect ? 'text-emerald-700' : 'text-rose-700'}>
                          {chosen || 'Chưa chọn'}
                        </strong>
                      </p>
                      {!isCorrect && (
                        <p className="text-emerald-700">
                          Đáp án đúng: <strong>{q.answer}</strong>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              {!examResult.isServerGraded && (
                <button
                  type="button"
                  onClick={() => setShowAnswerReview((prev) => !prev)}
                  className="flex-1 rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                >
                  {showAnswerReview ? 'Ẩn Chi Tiết Đáp Án' : 'Xem Chi Tiết Đáp Án'}
                </button>
              )}
              <button
                onClick={() => {
                  setExamResult(null);
                  setActiveQuiz(null);
                  setShowAnswerReview(false);
                }}
                className="flex-1 rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
              >
                Hoàn Tất & Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB NAV */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex rounded-xl bg-gray-100 p-1 self-start">
          <button
            onClick={() => setSubTab('quizzes')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              subTab === 'quizzes' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>Bài Thi & Quiz ({quizzes.length})</span>
          </button>

          {(isAdmin || isTeacher) && (
            <>
              <button
                onClick={() => setSubTab('question_bank')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  subTab === 'question_bank'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <FileQuestion className="h-4 w-4" />
                <span>Ngân Hàng Câu Hỏi ({questions.length})</span>
              </button>

              <button
                onClick={() => setSubTab('monitoring')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  subTab === 'monitoring' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <ShieldAlert className="h-4 w-4 text-rose-500" />
                <span>Giám Sát Phòng Thi Real-time</span>
              </button>
            </>
          )}
        </div>

        {/* Action Button */}
        {isAdminAuditor ? (
          <span className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 shadow-2xs">
            <Award className="h-4 w-4 text-indigo-600" />
            <span>Thanh Tra Khảo Thí (Auditor Mode)</span>
          </span>
        ) : isTeacher ? (
          <div>
            {subTab === 'quizzes' && (
              <button
                onClick={handleOpenCreateQuizModal}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo Đề Thi / Quiz</span>
              </button>
            )}
            {subTab === 'question_bank' && (
              <button
                onClick={handleOpenAddQuestionModal}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition shadow-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Câu Hỏi Mới</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* 1. QUIZZES LIST */}
      {subTab === 'quizzes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quizzes.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
              <FileQuestion className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Lớp học phần chưa có bài thi trắc nghiệm nào</p>
              <p className="text-xs text-gray-400 mt-1">
                {isTeacher
                  ? 'Bấm "Tạo Bài Thi / Kiểm Tra" để thiết lập đề thi cho lớp.'
                  : 'Giảng viên chưa phát hành bài kiểm tra cho lớp này.'}
              </p>
            </div>
          ) : (
            quizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="rounded-2xl border border-gray-100 bg-white p-6 shadow-xs space-y-4 hover:border-gray-200 transition"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                    Thời lượng: {quiz.durationMinutes} phút
                  </span>
                  {quiz.password && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      <Lock className="h-2.5 w-2.5" /> Có mật khẩu ca thi
                    </span>
                  )}
                </div>
                <h4 className="text-sm font-bold text-gray-900 leading-snug">{quiz.title}</h4>
                <p className="text-xs text-gray-500">{quiz.description}</p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 border-y border-gray-100 py-3">
                <div>
                  <span className="text-[10px] text-gray-400 block uppercase">Lượt làm tối đa:</span>
                  <strong>{quiz.maxAttempts || 1} lần</strong>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 block uppercase">Điểm qua môn:</span>
                  <strong>{quiz.passingScore || 5.0} / 10</strong>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="text-[11px] text-gray-500">
                  {quiz.openTime && quiz.closeTime ? (
                    <span>
                      Mở: {new Date(quiz.openTime).toLocaleDateString('vi-VN')} →{' '}
                      {new Date(quiz.closeTime).toLocaleDateString('vi-VN')}
                    </span>
                  ) : (
                    <span>{quiz.shuffleQuestions ? 'Đảo đề ngẫu nhiên ✓' : 'Đề cố định'}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isTeacher && (
                    <>
                      <button
                        onClick={() => handleOpenEditQuiz(quiz)}
                        className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition cursor-pointer"
                        title="Sửa đề thi"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        onClick={() => handleDeleteQuiz(quiz.id)}
                        className="flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer"
                        title="Xóa đề thi"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa</span>
                      </button>
                    </>
                  )}
                  {!isAdminAuditor && (
                    <button
                      onClick={() => handleStartExamPrompt(quiz)}
                      className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition cursor-pointer shadow-xs"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{isStudent ? 'Bắt Đầu Làm Bài' : 'Thi Thử / Xem Trước'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
          )}
        </div>
      )}

      {/* 2. QUESTION BANK */}
      {subTab === 'question_bank' && (
        <div className="space-y-4">
          {questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
              <FileQuestion className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Ngân hàng câu hỏi chưa có dữ liệu</p>
              <p className="text-xs text-gray-400 mt-1">
                {isTeacher
                  ? 'Bấm "+ Thêm Câu Hỏi" để xây dựng ngân hàng câu hỏi cho môn học này.'
                  : 'Chưa có câu hỏi nào trong ngân hàng môn học.'}
              </p>
            </div>
          ) : (
            questions.map((q, idx) => (
            <div key={q.id || idx} className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs text-blue-600">Câu {idx + 1}</span>
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                    {q.chapter}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      q.difficulty === 'EASY'
                        ? 'bg-emerald-50 text-emerald-700'
                        : q.difficulty === 'HARD'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {q.difficulty}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-600">Đáp án: {q.answer}</span>
                  {isTeacher && (
                    <>
                      <button
                        onClick={() => handleOpenEditQuestion(q)}
                        className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition cursor-pointer"
                        title="Sửa câu hỏi"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="rounded-lg border border-gray-200 p-1.5 text-rose-500 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer"
                        title="Xóa câu hỏi"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <p className="text-xs font-semibold text-gray-800">{q.content}</p>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {q.options?.map((opt, oIdx) => (
                  <div
                    key={oIdx}
                    className={`rounded-lg p-2 border ${
                      opt === q.answer
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold'
                        : 'border-gray-100 bg-gray-50/60 text-gray-700'
                    }`}
                  >
                    {String.fromCharCode(65 + oIdx)}. {opt}
                  </div>
                ))}
              </div>
            </div>
          ))
          )}
        </div>
      )}

      {/* 3. REAL-TIME MONITORING */}
      {subTab === 'monitoring' && (
        <div className="rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="p-4 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-gray-900">Danh Sách Thí Sinh Trong Phòng Thi</h4>
              <p className="text-[11px] text-gray-500">Giám sát hành vi vi phạm & lượt làm bài theo đề thi</p>
            </div>
            <div className="flex items-center gap-2">
              {quizzes.length > 0 && (
                <select
                  value={monitorQuizId}
                  onChange={(e) => setMonitorQuizId(e.target.value)}
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 outline-none focus:border-blue-500 max-w-xs"
                >
                  {quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={!monitorQuizId || loadingMonitoring}
                onClick={() => void fetchMonitoring(monitorQuizId)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingMonitoring ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
              <tr>
                <th className="py-2.5 px-4">MSSV</th>
                <th className="py-2.5 px-4">Họ và Tên</th>
                <th className="py-2.5 px-4">Giờ Bắt Đầu</th>
                <th className="py-2.5 px-4">Tiến Độ</th>
                <th className="py-2.5 px-4">Chuyển Tab (Gian Lận)</th>
                <th className="py-2.5 px-4">Trạng Thái</th>
                <th className="py-2.5 px-4 text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {monitoringList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-400 italic">
                    Chưa có thí sinh nào tham gia ca thi này.
                  </td>
                </tr>
              ) : (
                monitoringList.map((m) => (
                  <tr key={m.studentId} className="hover:bg-gray-50/50">
                    <td className="py-3 px-4 font-mono font-bold text-blue-600">{m.studentCode}</td>
                    <td className="py-3 px-4 font-semibold text-gray-900">{m.fullName}</td>
                    <td className="py-3 px-4 text-gray-500 font-mono">{m.startTime}</td>
                    <td className="py-3 px-4 font-semibold text-gray-700">{m.progress}</td>
                    <td className="py-3 px-4">
                      {m.tabSwitchCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                          <AlertTriangle className="h-3 w-3" /> {m.tabSwitchCount} lần vi phạm
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-semibold">An toàn (0)</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          m.status === 'DOING'
                            ? 'bg-blue-50 text-blue-700'
                            : m.status === 'REOPENED'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!isAdminAuditor ? (
                        <button
                          onClick={() => handleReopenAttempt(m.studentId)}
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                        >
                          Mở Lại Lượt Thi
                        </button>
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">Chỉ xem</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PASSWORD MODAL FOR PROTECTED QUIZ */}
      {showPasswordModal && activeQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <h3 className="text-base font-bold text-gray-900">Yêu Cầu Mật Khẩu Ca Thi</h3>
            <p className="text-xs text-gray-500 mt-1">
              Bài thi <strong>{activeQuiz.title}</strong> được bảo vệ bằng mật khẩu phòng máy.
            </p>

            <div className="my-4">
              <input
                type="password"
                placeholder="Nhập mã ca thi từ giám thị..."
                value={quizPasswordInput}
                onChange={(e) => setQuizPasswordInput(e.target.value)}
                className="w-full rounded-lg border border-gray-200 p-2.5 text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowPasswordModal(false)}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                onClick={handleConfirmPassword}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                Vào Phòng Thi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE QUIZ MODAL */}
      {showCreateQuizModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingQuizId ? 'Chỉnh Sửa Đề Thi / Quiz' : 'Thiết Lập Đề Thi Trắc Nghiệm Mới'}
              </h3>
              <button
                onClick={() => {
                  setShowCreateQuizModal(false);
                  setEditingQuizId(null);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateQuizSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu Đề Bài Thi / Quiz</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Kiểm tra 15 phút..."
                  value={newQuizForm.title}
                  onChange={(e) => setNewQuizForm({ ...newQuizForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mô Tả / Quy Định Phòng Thi</label>
                <textarea
                  rows={2}
                  placeholder="Hướng dẫn làm bài cho sinh viên..."
                  value={newQuizForm.description || ''}
                  onChange={(e) => setNewQuizForm({ ...newQuizForm, description: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Thời lượng (Phút)</label>
                  <input
                    type="number"
                    min="5"
                    max="180"
                    value={newQuizForm.durationMinutes}
                    onChange={(e) =>
                      setNewQuizForm({ ...newQuizForm, durationMinutes: parseInt(e.target.value) || 15 })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Số lượt thi tối đa</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={newQuizForm.maxAttempts || 1}
                    onChange={(e) =>
                      setNewQuizForm({ ...newQuizForm, maxAttempts: parseInt(e.target.value) || 1 })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Điểm đạt (/10)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="10"
                    value={newQuizForm.passingScore || 5.0}
                    onChange={(e) =>
                      setNewQuizForm({ ...newQuizForm, passingScore: parseFloat(e.target.value) || 5.0 })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Thời gian mở đề</label>
                  <input
                    type="datetime-local"
                    value={newQuizForm.openTime}
                    onChange={(e) => setNewQuizForm({ ...newQuizForm, openTime: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Thời gian đóng đề</label>
                  <input
                    type="datetime-local"
                    value={newQuizForm.closeTime}
                    onChange={(e) => setNewQuizForm({ ...newQuizForm, closeTime: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Ma trận câu hỏi lấy từ Ngân hàng (Tùy chọn)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-[10px] text-gray-500 block mb-0.5">Số câu Dễ</span>
                    <input
                      type="number"
                      min="0"
                      value={newQuizForm.questionMatrix?.difficulty?.EASY || 0}
                      onChange={(e) =>
                        setNewQuizForm({
                          ...newQuizForm,
                          questionMatrix: {
                            ...newQuizForm.questionMatrix,
                            difficulty: {
                              ...newQuizForm.questionMatrix?.difficulty,
                              EASY: Math.max(0, parseInt(e.target.value) || 0),
                            },
                          },
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 block mb-0.5">Số câu Trung bình</span>
                    <input
                      type="number"
                      min="0"
                      value={newQuizForm.questionMatrix?.difficulty?.MEDIUM || 0}
                      onChange={(e) =>
                        setNewQuizForm({
                          ...newQuizForm,
                          questionMatrix: {
                            ...newQuizForm.questionMatrix,
                            difficulty: {
                              ...newQuizForm.questionMatrix?.difficulty,
                              MEDIUM: Math.max(0, parseInt(e.target.value) || 0),
                            },
                          },
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-500 block mb-0.5">Số câu Khó</span>
                    <input
                      type="number"
                      min="0"
                      value={newQuizForm.questionMatrix?.difficulty?.HARD || 0}
                      onChange={(e) =>
                        setNewQuizForm({
                          ...newQuizForm,
                          questionMatrix: {
                            ...newQuizForm.questionMatrix,
                            difficulty: {
                              ...newQuizForm.questionMatrix?.difficulty,
                              HARD: Math.max(0, parseInt(e.target.value) || 0),
                            },
                          },
                        })
                      }
                      className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-gray-700 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(newQuizForm.shuffleQuestions)}
                    onChange={(e) => setNewQuizForm({ ...newQuizForm, shuffleQuestions: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  <span>Đảo thứ tự câu hỏi</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-gray-700 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(newQuizForm.shuffleOptions)}
                    onChange={(e) => setNewQuizForm({ ...newQuizForm, shuffleOptions: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  <span>Đảo đáp án A/B/C/D</span>
                </label>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mật khẩu ca thi (Để trống nếu không khóa)</label>
                <input
                  type="text"
                  placeholder="Mã phòng thi..."
                  value={newQuizForm.password}
                  onChange={(e) => setNewQuizForm({ ...newQuizForm, password: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateQuizModal(false);
                    setEditingQuizId(null);
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang lưu...' : editingQuizId ? 'Lưu Thay Đổi' : 'Tạo Đề Thi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD QUESTION MODAL */}
      {showAddQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingQuestionId ? 'Chỉnh Sửa Câu Hỏi' : 'Thêm Câu Hỏi Vào Ngân Hàng'}
              </h3>
              <button
                onClick={() => {
                  setShowAddQuestionModal(false);
                  setEditingQuestionId(null);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddQuestionSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nội dung câu hỏi</label>
                <textarea
                  rows={2}
                  value={newQuestionForm.content}
                  onChange={(e) => setNewQuestionForm({ ...newQuestionForm, content: e.target.value })}
                  placeholder="Nhập đề bài câu hỏi trắc nghiệm..."
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Chương / Chủ đề</label>
                  <input
                    type="text"
                    value={newQuestionForm.chapter}
                    onChange={(e) => setNewQuestionForm({ ...newQuestionForm, chapter: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Độ khó</label>
                  <select
                    value={newQuestionForm.difficulty}
                    onChange={(e: any) => setNewQuestionForm({ ...newQuestionForm, difficulty: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  >
                    <option value="EASY">Dễ (EASY)</option>
                    <option value="MEDIUM">Trung bình (MEDIUM)</option>
                    <option value="HARD">Khó (HARD)</option>
                    <option value="VERY_HARD">Rất khó (VERY_HARD)</option>
                  </select>
                </div>
              </div>

              {/* 4 Options A, B, C, D */}
              <div className="space-y-2.5 rounded-xl bg-gray-50 p-3.5 border border-gray-100">
                <label className="font-bold text-gray-700 block">
                  Các phương án lựa chọn (Tích chọn đáp án đúng):
                </label>
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOption"
                      checked={correctOptionIdx === idx}
                      onChange={() => setCorrectOptionIdx(idx)}
                      className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      title="Chọn làm đáp án đúng"
                    />
                    <span className="w-5 font-bold text-gray-700">{String.fromCharCode(65 + idx)}.</span>
                    <input
                      type="text"
                      placeholder={`Nhập phương án ${String.fromCharCode(65 + idx)}...`}
                      value={newQuestionForm.options?.[idx] || ''}
                      onChange={(e) => {
                        const nextOpts = [...(newQuestionForm.options || ['', '', '', ''])];
                        nextOpts[idx] = e.target.value;
                        setNewQuestionForm({
                          ...newQuestionForm,
                          options: nextOpts,
                          answer: nextOpts[correctOptionIdx] || '',
                        });
                      }}
                      className="flex-1 rounded-lg border border-gray-200 bg-white p-2 outline-none focus:border-blue-500"
                      required
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddQuestionModal(false);
                    setEditingQuestionId(null);
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang lưu...' : editingQuestionId ? 'Lưu Thay Đổi' : 'Lưu Câu Hỏi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LmsConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText || 'Xác Nhận'}
        danger={confirmState.danger ?? true}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
      <LmsToast toast={toast} onClose={clearToast} />
    </div>
  );
};

export default LmsQuizzes;
