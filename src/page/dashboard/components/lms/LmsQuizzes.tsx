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
} from 'lucide-react';
import { LmsConfirmModal, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';
import { getApiErrorMessage } from '../../../../utils/apiError';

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
  const submitGuardRef = useRef<boolean>(false);

  const updateQuizzesState = (updater: (prev: QuizData[]) => QuizData[]) => {
    setQuizzes((prev) => {
      const next = updater(prev);
      if (classId) {
        localStorage.setItem(`lms_quizzes_${classId}`, JSON.stringify(next));
      }
      return next;
    });
  };

  const updateQuestionsState = (updater: (prev: QuestionBankData[]) => QuestionBankData[]) => {
    setQuestions((prev) => {
      const next = updater(prev);
      if (classId) {
        localStorage.setItem(`lms_questions_${classId}`, JSON.stringify(next));
      }
      return next;
    });
  };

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
    let cancelled = false;
    const loadMonitoring = () => {
      lmsService
        .getQuizMonitoring(monitorQuizId)
        .then((res) => {
          if (cancelled) return;
          const list = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res?.data?.data)
            ? res.data.data
            : [];
          setMonitoringList(list);
        })
        .catch(() => {
          if (!cancelled) setMonitoringList([]);
        });
    };
    loadMonitoring();
    // Làm mới bảng giám sát mỗi 5 giây để phản ánh trạng thái thi thật.
    const timer = setInterval(loadMonitoring, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [subTab, monitorQuizId, isAdmin, isTeacher]);

  // ACTIVE EXAM STATE (STUDENT)
  const [activeQuiz, setActiveQuiz] = useState<QuizData | null>(null);
  const [examAttemptId, setExamAttemptId] = useState<string>('');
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

  const toLocalInputValue = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const fromLocalInputValue = (value: string) => {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  };

  const defaultQuizForm = (): QuizData => {
    const now = new Date();
    const close = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    return {
      classId,
      title: '',
      description: '',
      durationMinutes: 15,
      openTime: now.toISOString(),
      closeTime: close.toISOString(),
      password: '',
      maxAttempts: 1,
      passingScore: 5.0,
      shuffleQuestions: true,
      shuffleOptions: true,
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
    if (submitGuardRef.current) return;
    submitGuardRef.current = true;
    setIsExamRunning(false);
    setConfirmState((prev) => ({ ...prev, open: false }));

    try {
      if (examAttemptId) {
        const res = await lmsService.submitQuiz(examAttemptId);
        const serverResult = res?.data?.data ?? res?.data;
        if (serverResult && serverResult.score !== undefined) {
          const totalQ = Number(serverResult.totalQuestions ?? questions.length);
          // BE hiện không trả correctCount; chỉ hiển thị khi có dữ liệu thật.
          const correctCount =
            serverResult.correctCount !== undefined && serverResult.correctCount !== null
              ? Number(serverResult.correctCount)
              : undefined;
          const score = Number(serverResult.score ?? 0);
          setExamResult({
            score,
            totalQuestions: totalQ,
            correctCount,
            passed:
              serverResult.passed !== undefined
                ? Boolean(serverResult.passed)
                : score >= (activeQuiz?.passingScore || 5.0),
            tabSwitches: tabSwitchAlert.count,
          });
          showToast(`Đã nộp bài thi thành công! Điểm số: ${score}/10.`);
          return;
        }
      }
    } catch (err: any) {
      submitGuardRef.current = false;
      showToast(
        getApiErrorMessage(err, 'Không thể nộp bài thi lên máy chủ. Vui lòng thử lại.'),
        'error'
      );
      return;
    }

    let correctCount = 0;
    questions.forEach((q) => {
      if (studentAnswers[q.id!] === q.answer) {
        correctCount++;
      }
    });

    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) / 10 : 0;
    setExamResult({
      score,
      totalQuestions: questions.length,
      correctCount,
      passed: score >= (activeQuiz?.passingScore || 5.0),
      tabSwitches: tabSwitchAlert.count,
    });
    showToast(`Đã nộp bài thi thành công! Điểm số: ${score}/10.`);
  }, [examAttemptId, questions, studentAnswers, activeQuiz, tabSwitchAlert.count, showToast]);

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

  // Countdown timer effect (không gọi submit trong state updater để tránh double-invoke ở StrictMode)
  useEffect(() => {
    if (!isExamRunning) return;
    const timer = setInterval(() => {
      setTimeLeftSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isExamRunning]);

  useEffect(() => {
    if (isExamRunning && timeLeftSeconds <= 0) {
      handleSubmitExam(true);
    }
  }, [isExamRunning, timeLeftSeconds, handleSubmitExam]);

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
    if (((quiz as any).hasPassword || quiz.password) && isStudent) {
      setQuizPasswordInput('');
      setShowPasswordModal(true);
    } else {
      startExamDirectly(quiz);
    }
  };

  const handleConfirmPassword = () => {
    setShowPasswordModal(false);
    void startExamDirectly(activeQuiz!, quizPasswordInput);
  };

  const startExamDirectly = async (quiz: QuizData, passwordToUse?: string) => {
    try {
      const res = await lmsService.startQuiz(quiz.id!, passwordToUse ?? quizPasswordInput);
      const payload = res?.data?.data ?? res?.data;
      const attemptId = payload?.attemptId || payload?.id;
      const startedQuestions = Array.isArray(payload?.questions) ? payload.questions : null;
      const remainingSecs =
        payload?.expiresAt && !Number.isNaN(new Date(payload.expiresAt).getTime())
          ? Math.max(10, Math.floor((new Date(payload.expiresAt).getTime() - Date.now()) / 1000))
          : quiz.durationMinutes * 60;

      if (!attemptId) {
        showToast('Máy chủ không cấp được mã phiên làm bài thi.', 'error');
        return;
      }

      if (startedQuestions) {
        setQuestions(startedQuestions);
      }
      submitGuardRef.current = false;
      setExamAttemptId(attemptId);
      setTimeLeftSeconds(remainingSecs);
      setStudentAnswers({});
      setCurrentQuestionIdx(0);
      setTabSwitchAlert({ show: false, count: 0 });
      setExamResult(null);
      setIsExamRunning(true);
    } catch (err: any) {
      showToast(
        getApiErrorMessage(err, 'Không thể bắt đầu bài thi. Kiểm tra mật khẩu ca thi hoặc thời gian mở.'),
        'error'
      );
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
    if (!monitorQuizId) {
      showToast('Chưa xác định được đề thi đang giám sát.', 'error');
      return;
    }
    try {
      await lmsService.reopenQuizAttempt(monitorQuizId, studentId);
    } catch (err: any) {
      showToast(getApiErrorMessage(err, 'Không thể mở lại lượt thi cho sinh viên.'), 'error');
      return;
    }
    setMonitoringList((prev) =>
      prev.map((s) => (s.studentId === studentId ? { ...s, status: 'REOPENED', tabSwitchCount: 0 } : s))
    );
    showToast('Đã mở lại lượt thi thành công cho sinh viên!');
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
      openTime: quiz.openTime || '',
      closeTime: quiz.closeTime || '',
      password: quiz.password || '',
      maxAttempts: quiz.maxAttempts || 1,
      passingScore: quiz.passingScore || 5.0,
      shuffleQuestions: quiz.shuffleQuestions ?? true,
      shuffleOptions: quiz.shuffleOptions ?? true,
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
        } catch (err: any) {
          showToast(getApiErrorMessage(err, 'Không thể xóa đề thi.'), 'error');
          return;
        }
        updateQuizzesState((prev) => prev.filter((q) => q.id !== quizId));
        showToast('Đã xóa đề thi thành công.');
      },
    });
  };

  const handleCreateQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!newQuizForm.openTime || !newQuizForm.closeTime) {
      showToast('Vui lòng chọn giờ mở và giờ đóng ca thi.', 'error');
      return;
    }
    if (new Date(newQuizForm.closeTime).getTime() <= new Date(newQuizForm.openTime).getTime()) {
      showToast('Giờ đóng ca thi phải sau giờ mở ca thi.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (editingQuizId) {
        try {
          await lmsService.updateQuiz(editingQuizId, newQuizForm);
        } catch (err: any) {
          showToast(getApiErrorMessage(err, 'Không thể cập nhật đề thi.'), 'error');
          return;
        }
        updateQuizzesState((prev) =>
          prev.map((q) => (q.id === editingQuizId ? { ...q, ...newQuizForm, classId } : q))
        );
        setEditingQuizId(null);
        setNewQuizForm(defaultQuizForm());
        setShowCreateQuizModal(false);
        showToast('Đã cập nhật đề thi thành công.');
        return;
      }

      try {
        const res = await lmsService.createQuiz({ ...newQuizForm, classId });
        const saved = res?.data?.data ?? res?.data ?? {};
        const created: QuizData = {
          ...newQuizForm,
          ...saved,
          classId,
          id: saved?.id || `quiz-${Date.now()}`,
        };
        updateQuizzesState((prev) => [created, ...prev]);
      } catch (err: any) {
        showToast(getApiErrorMessage(err, 'Không thể tạo đề thi.'), 'error');
        return;
      }
      setNewQuizForm(defaultQuizForm());
      setShowCreateQuizModal(false);
      showToast('Đã tạo đề thi mới thành công.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAddQuestionModal = () => {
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
        } catch (err: any) {
          showToast(getApiErrorMessage(err, 'Không thể xóa câu hỏi.'), 'error');
          return;
        }
        updateQuestionsState((prev) => prev.filter((q) => q.id !== questionId));
        showToast('Đã xóa câu hỏi khỏi ngân hàng.');
      },
    });
  };

  const handleAddQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const opts = newQuestionForm.options || ['', '', '', ''];
      const selectedAnswer = opts[correctOptionIdx]?.trim() || newQuestionForm.answer.trim();
      const payload: QuestionBankData = {
        ...newQuestionForm,
        title: newQuestionForm.title || newQuestionForm.content.slice(0, 40),
        options: opts,
        answer: selectedAnswer,
      };

      if (editingQuestionId) {
        try {
          await lmsService.updateQuestionBank(editingQuestionId, payload);
        } catch (err: any) {
          showToast(getApiErrorMessage(err, 'Không thể cập nhật câu hỏi.'), 'error');
          return;
        }
        updateQuestionsState((prev) =>
          prev.map((q) => (q.id === editingQuestionId ? { ...q, ...payload } : q))
        );
        setEditingQuestionId(null);
        setNewQuestionForm(defaultQuestionForm());
        setCorrectOptionIdx(0);
        setShowAddQuestionModal(false);
        showToast('Đã cập nhật câu hỏi thành công.');
        return;
      }

      try {
        const res = await lmsService.addQuestionBank(payload);
        const saved = res?.data?.data ?? res?.data ?? {};
        const created: QuestionBankData = {
          ...payload,
          ...saved,
          id: saved?.id || `qb-${Date.now()}`,
        };
        updateQuestionsState((prev) => [...prev, created]);
      } catch (err: any) {
        showToast(getApiErrorMessage(err, 'Không thể thêm câu hỏi vào ngân hàng.'), 'error');
        return;
      }
      setNewQuestionForm(defaultQuestionForm());
      setCorrectOptionIdx(0);
      setShowAddQuestionModal(false);
      showToast('Đã thêm câu hỏi mới vào ngân hàng.');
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
              {questions[currentQuestionIdx] && (
                <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm space-y-6">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                    <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">
                      Câu Hỏi {currentQuestionIdx + 1} / {questions.length}
                    </span>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                      Độ khó: {questions[currentQuestionIdx].difficulty}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-gray-900 leading-relaxed">
                    {questions[currentQuestionIdx].content}
                  </h4>

                  {/* Options */}
                  <div className="space-y-3 pt-2">
                    {questions[currentQuestionIdx].options?.map((opt, oIdx) => {
                      const isSelected = studentAnswers[questions[currentQuestionIdx].id!] === opt;
                      return (
                        <div
                          key={oIdx}
                          onClick={() => handleSelectAnswer(questions[currentQuestionIdx].id!, opt)}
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
                      disabled={currentQuestionIdx === questions.length - 1}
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
                {questions.map((q, idx) => {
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
                <span className="text-[11px] text-gray-400 uppercase font-semibold">Số Câu Đúng</span>
                <p className="text-3xl font-extrabold text-emerald-600 font-mono mt-0.5">
                  {examResult.correctCount !== undefined
                    ? `${examResult.correctCount}/${examResult.totalQuestions}`
                    : '—'}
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

            {showAnswerReview && (
              <div className="my-4 text-left space-y-2.5 max-h-72 overflow-y-auto border-t border-b border-gray-100 py-3">
                {questions.map((q, idx) => {
                  const chosen = studentAnswers[q.id!] || '';
                  const hasAnswerKey = Boolean(q.answer);
                  const isCorrect = hasAnswerKey ? chosen === q.answer : null;
                  return (
                    <div
                      key={q.id || idx}
                      className={`rounded-xl border p-3 text-xs space-y-1 ${
                        isCorrect === null
                          ? 'border-gray-200 bg-gray-50/50'
                          : isCorrect
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-rose-200 bg-rose-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-gray-800">
                          Câu {idx + 1}: {q.content}
                        </span>
                        {isCorrect !== null && (
                          <span
                            className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold ${
                              isCorrect
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {isCorrect ? 'Đúng' : 'Sai'}
                          </span>
                        )}
                      </div>
                      <p className="text-gray-600">
                        Bạn chọn: <strong className="text-blue-700">{chosen || 'Chưa chọn'}</strong>
                      </p>
                      {isCorrect === false && (
                        <p className="text-emerald-700">
                          Đáp án đúng: <strong>{q.answer}</strong>
                        </p>
                      )}
                      {isCorrect === null && (
                        <p className="text-[11px] text-gray-400 italic">
                          Đáp án đúng được giảng viên công bố sau khi kết thúc ca thi.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setShowAnswerReview((prev) => !prev)}
                className="flex-1 rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
              >
                {showAnswerReview ? 'Ẩn Chi Tiết Đáp Án' : 'Xem Chi Tiết Đáp Án'}
              </button>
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
                <span className="text-[11px] text-gray-400">Đảo đề ngẫu nhiên ✓</span>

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
                  {isStudent && !isAdminAuditor && (
                    <button
                      onClick={() => handleStartExamPrompt(quiz)}
                      className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition cursor-pointer shadow-xs"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Bắt Đầu Làm Bài</span>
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
          {questions.map((q, idx) => (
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
          ))}
        </div>
      )}

      {/* 3. REAL-TIME MONITORING */}
      {subTab === 'monitoring' && (
        <div className="rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="p-4 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-gray-900">Danh Sách Thí Sinh Trong Phòng Thi</h4>
              <p className="text-[11px] text-gray-500">Giám sát hành vi vi phạm & thời gian thực</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={monitorQuizId}
                onChange={(e) => setMonitorQuizId(e.target.value)}
                disabled={quizzes.length === 0}
                className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 disabled:opacity-60"
              >
                {quizzes.length === 0 ? (
                  <option value="">Chưa có đề thi</option>
                ) : (
                  quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))
                )}
              </select>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 animate-pulse">
                ● Đang truyền tín hiệu trực tiếp
              </span>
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
                    <td className="py-3 px-4 font-mono font-bold text-blue-600">
                      {m.student?.studentCode || m.studentCode || '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-gray-900">
                      {m.student?.user?.profile?.fullName ||
                        m.student?.fullName ||
                        m.fullName ||
                        'Sinh viên'}
                    </td>
                    <td className="py-3 px-4 text-gray-500 font-mono">
                      {m.startedAt
                        ? new Date(m.startedAt).toLocaleTimeString('vi-VN')
                        : m.startTime || '—'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-gray-700">
                      {m.progress ??
                        (m.answeredCount !== undefined
                          ? `${m.answeredCount}/${m.totalQuestions ?? '—'}`
                          : '—')}
                    </td>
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Giờ mở ca thi</label>
                  <input
                    type="datetime-local"
                    value={toLocalInputValue(newQuizForm.openTime)}
                    onChange={(e) =>
                      setNewQuizForm({ ...newQuizForm, openTime: fromLocalInputValue(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Giờ đóng ca thi</label>
                  <input
                    type="datetime-local"
                    value={toLocalInputValue(newQuizForm.closeTime)}
                    onChange={(e) =>
                      setNewQuizForm({ ...newQuizForm, closeTime: fromLocalInputValue(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none focus:border-blue-500"
                    required
                  />
                </div>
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
