import React, { useState, useEffect, useMemo } from 'react';
import {
  lmsService,
  type GradeWeightsData,
} from '../../../../services/lms.service';
import {
  Award,
  TrendingUp,
  AlertTriangle,
  RefreshCw,
  Send,
  Edit2,
  CheckCircle,
  FileSpreadsheet,
  X,
  Sparkles,
} from 'lucide-react';
import { LmsSubmitButton, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';
import { getApiErrorMessage } from '../../../../utils/apiError';

interface LmsGradebookProps {
  classId: string;
  user: any;
  classStudents?: any[];
  isAdminAuditor?: boolean;
}

const mapClassStudentsToRoster = (students: any[]) =>
  students.map((item: any, idx: number) => {
    const s = item?.student || item;
    return {
      studentId: s?.id || item?.studentId || `st-${idx + 1}`,
      userId: s?.user?.id || s?.userId || '',
      studentCode: s?.studentCode || s?.code || `SV${String(idx + 1).padStart(3, '0')}`,
      fullName: s?.user?.profile?.fullName || s?.profile?.fullName || s?.fullName || `Sinh viên ${idx + 1}`,
      quizAvg: 0,
      assignmentAvg: 0,
      midterm: 0,
      hasAnyGrade: false,
      serverProcessScore: null as number | null,
    };
  });

const normalizeRosterRow = (st: any, idx: number) => {
  const rawQuiz = st.avgQuiz !== undefined ? st.avgQuiz : st.quizAvg;
  const rawAssign = st.avgAssign !== undefined ? st.avgAssign : st.assignmentAvg;
  const rawMidterm = st.midterm;
  const hasQuiz = rawQuiz !== null && rawQuiz !== undefined && Number.isFinite(Number(rawQuiz));
  const hasAssign = rawAssign !== null && rawAssign !== undefined && Number.isFinite(Number(rawAssign));
  const hasMidterm = rawMidterm !== null && rawMidterm !== undefined && Number.isFinite(Number(rawMidterm));

  const quizAvg = hasQuiz ? Number(rawQuiz) : 0;
  const assignNum = hasAssign ? Number(rawAssign) : 0;
  const assignmentAvg = assignNum > 10 ? Number((assignNum / 10).toFixed(2)) : assignNum;
  const midterm = hasMidterm ? Number(rawMidterm) : 0;

  return {
    ...st,
    studentId: st.studentId || st.id || `st-${idx + 1}`,
    userId: st.userId || st.user?.id || '',
    studentCode: st.studentCode || `SV${String(idx + 1).padStart(3, '0')}`,
    fullName: st.fullName || st.user?.profile?.fullName || `Sinh viên ${idx + 1}`,
    quizAvg,
    assignmentAvg,
    midterm,
    hasAnyGrade:
      hasQuiz ||
      hasAssign ||
      hasMidterm ||
      (st.processScore !== null && st.processScore !== undefined),
    serverProcessScore:
      st.processScore !== undefined ? (st.processScore !== null ? Number(st.processScore) : null) : undefined,
  };
};

const getLetterGrade = (score: number): string => {
  if (score >= 9.0) return 'A+';
  if (score >= 8.5) return 'A';
  if (score >= 8.0) return 'B+';
  if (score >= 7.0) return 'B';
  if (score >= 6.5) return 'C+';
  if (score >= 5.5) return 'C';
  if (score >= 5.0) return 'D';
  return 'F';
};

export const LmsGradebook: React.FC<LmsGradebookProps> = ({
  classId,
  user,
  classStudents = [],
  isAdminAuditor = false,
}) => {
  const isAdmin = user?.role === 'ADMIN' && !isAdminAuditor;
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const isStudent = user?.role === 'STUDENT' && !isAdminAuditor;
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);
  const [remindingStudentId, setRemindingStudentId] = useState<string | null>(null);
  const [analyticsApi, setAnalyticsApi] = useState<any | null>(null);
  const [isStudentViewApi, setIsStudentViewApi] = useState(false);
  const [studentTotalStudents, setStudentTotalStudents] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<'gradebook' | 'analytics'>('gradebook');

  // Weights
  const [weights, setWeights] = useState<GradeWeightsData>({
    quizWeight: 0.3,
    assignmentWeight: 0.4,
    midtermWeight: 0.3,
    isLocked: false,
  });

  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Raw student list grades (mapped from API or real classStudents)
  const [rawRoster, setRawRoster] = useState<any[]>(() =>
    classStudents.length > 0 ? mapClassStudentsToRoster(classStudents) : []
  );

  useEffect(() => {
    let active = true;
    setRawRoster([]);
    setSyncMessage(null);
    setAnalyticsApi(null);
    setIsStudentViewApi(false);

    const fetchGradebook = async () => {
      try {
        const [gbRes, anRes] = await Promise.all([
          lmsService.getGradebook(classId),
          isTeacher || isAdmin || isAdminAuditor
            ? lmsService.getAnalytics(classId).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!active) return;

        const anData = anRes?.data?.data || anRes?.data;
        if (anData && typeof anData === 'object') {
          setAnalyticsApi(anData);
        }

        const data = gbRes?.data?.data || gbRes?.data;
        const cfg = data?.weightConfig || data?.weights;
        if (cfg) {
          const normalizedWeights: GradeWeightsData = {
            quizWeight: Number(cfg.quizWeight ?? 0.3),
            assignmentWeight: Number(cfg.assignmentWeight ?? 0.4),
            midtermWeight: Number(cfg.midtermWeight ?? 0.3),
            isLocked: Boolean(cfg.isLocked),
          };
          setWeights(normalizedWeights);
          setWeightForm(normalizedWeights);
        }

        if (data?.totalStudents !== undefined && data?.totalStudents !== null) {
          setStudentTotalStudents(Number(data.totalStudents) || 0);
        }

        if (data?.isStudentView) {
          setIsStudentViewApi(true);
          const myList = data.myGrade
            ? [data.myGrade]
            : Array.isArray(data.roster)
            ? data.roster
            : [];
          setRawRoster(myList.map(normalizeRosterRow));
          return;
        }

        if (Array.isArray(data?.roster)) {
          setRawRoster(data.roster.map(normalizeRosterRow));
          return;
        }
      } catch {
        // fallback to real classStudents below
      }
      if (!active) return;
      setRawRoster(classStudents.length > 0 ? mapClassStudentsToRoster(classStudents) : []);
    };
    fetchGradebook();
    return () => {
      active = false;
    };
  }, [classId, classStudents, isTeacher, isAdmin, isAdminAuditor]);

  // Dynamically calculate processScore, letterGrade, isAtRisk, and rank whenever weights or rawRoster change
  const rosterGrades = useMemo(() => {
    const computed = rawRoster.map((st, idx) => {
      const qAvg = Number.isFinite(Number(st.quizAvg)) ? Number(st.quizAvg) : 0;
      const aAvg = Number.isFinite(Number(st.assignmentAvg)) ? Number(st.assignmentAvg) : 0;
      const mScore = Number.isFinite(Number(st.midterm)) ? Number(st.midterm) : 0;

      const computedLocal = Number(
        (
          qAvg * weights.quizWeight +
          aAvg * weights.assignmentWeight +
          mScore * weights.midtermWeight
        ).toFixed(2)
      );

      const score =
        st.serverProcessScore !== undefined
          ? st.serverProcessScore !== null && Number.isFinite(st.serverProcessScore)
            ? st.serverProcessScore
            : 0
          : computedLocal;

      const letterGrade = getLetterGrade(score);
      const isAtRisk = Boolean(st.hasAnyGrade) && score < 5.0;
      return {
        ...st,
        studentId: st.studentId || `st-${idx + 1}`,
        quizAvg: qAvg,
        assignmentAvg: aAvg,
        midterm: mScore,
        processScore: score,
        letterGrade,
        isAtRisk,
        riskReason:
          st.riskReason ||
          (score < 5.0 ? 'Điểm tổng kết quá trình dưới 5.0' : 'Có đầu điểm thành phần dưới 5.0'),
      };
    });

    const sortedByScore = [...computed].sort((a, b) => b.processScore - a.processScore);
    return computed.map((st) => ({
      ...st,
      rank: st.rank || sortedByScore.findIndex((s) => s.studentId === st.studentId) + 1,
    }));
  }, [rawRoster, weights]);

  // Ưu tiên danh sách at-risk do BE tính; fallback mới tính cục bộ.
  const atRiskRows = useMemo(() => {
    const serverList = Array.isArray(analyticsApi?.atRiskStudents) ? analyticsApi.atRiskStudents : [];
    if (serverList.length > 0) {
      return serverList.map((s: any) => {
        const local = rosterGrades.find((r) => String(r.studentId) === String(s.studentId));
        return {
          ...local,
          ...s,
          processScore:
            s.processScore !== undefined && s.processScore !== null
              ? s.processScore
              : local?.processScore ?? '—',
          riskReason: local?.riskReason || s.riskReason || 'Cần đôn đốc theo cảnh báo của giảng viên',
        };
      });
    }
    return rosterGrades.filter((s) => s.isAtRisk);
  }, [analyticsApi, rosterGrades]);

  // Dynamic Analytics Metrics (prefer real BE getAnalytics when available)
  const analyticsStats = useMemo(() => {
    if (analyticsApi && Number.isFinite(Number(analyticsApi.avgScore))) {
      return {
        max: Number(analyticsApi.maxScore ?? 0).toFixed(2),
        min: Number(analyticsApi.minScore ?? 0).toFixed(2),
        avg: Number(analyticsApi.avgScore ?? 0).toFixed(2),
        stdDev: Number(analyticsApi.stdDev ?? 0).toFixed(2),
      };
    }
    if (rosterGrades.length === 0) {
      return { max: '0.00', min: '0.00', avg: '0.00', stdDev: '0.00' };
    }
    const scores = rosterGrades.map((s) => s.processScore).filter((v) => Number.isFinite(v));
    if (scores.length === 0) {
      return { max: '0.00', min: '0.00', avg: '0.00', stdDev: '0.00' };
    }
    const max = Math.max(...scores);
    const min = Math.min(...scores);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const variance = scores.reduce((acc, val) => acc + Math.pow(val - avg, 2), 0) / scores.length;
    const stdDev = Math.sqrt(variance);
    return {
      max: max.toFixed(2),
      min: min.toFixed(2),
      avg: avg.toFixed(2),
      stdDev: stdDev.toFixed(2),
    };
  }, [rosterGrades, analyticsApi]);

  // Modals
  const [showWeightModal, setShowWeightModal] = useState(false);

  useEscapeKey(showWeightModal, () => setShowWeightModal(false));
  const [weightForm, setWeightForm] = useState<GradeWeightsData>(weights);
  const [weightError, setWeightError] = useState<string | null>(null);

  const handleExportCsv = () => {
    const qPct = Math.round(weights.quizWeight * 100);
    const aPct = Math.round(weights.assignmentWeight * 100);
    const mPct = Math.round(weights.midtermWeight * 100);
    const escapeCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'Xếp Hạng',
      'Mã SV',
      'Họ và Tên',
      `Quiz (${qPct}%)`,
      `Bài Tập (${aPct}%)`,
      `Giữa Kỳ (${mPct}%)`,
      'Tổng Kết Quá Trình',
      'Xếp Loại',
      'Cảnh Báo',
    ];

    const rows = [...rosterGrades]
      .sort((a, b) => a.rank - b.rank)
      .map((st) => [
        st.rank,
        st.studentCode,
        st.fullName,
        st.quizAvg,
        st.assignmentAvg,
        st.midterm,
        st.processScore,
        st.letterGrade,
        st.isAtRisk ? st.riskReason || 'Có nguy cơ' : 'Bình thường',
      ]);

    const csvContent =
      '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `so_diem_lms_${classId || 'lop'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Đã xuất file CSV bảng điểm quá trình.');
  };

  const handleSyncToErp = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await lmsService.syncToErp(classId);
      const msg =
        res?.data?.message ||
        'Đã đồng bộ toàn bộ điểm quá trình sang phân hệ ERP Khảo Thí thành công!';
      setSyncMessage(msg);
      showToast(msg, 'success');
    } catch (err: any) {
      const errMsg = getApiErrorMessage(
        err,
        'Không thể đồng bộ điểm sang hệ thống ERP Khảo Thí.'
      );
      setSyncMessage(null);
      showToast(errMsg, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const totalPct = Math.round(
      (weightForm.quizWeight + weightForm.assignmentWeight + weightForm.midtermWeight) * 100
    );
    if (totalPct !== 100) {
      setWeightError(`Tổng trọng số phải bằng 100% (hiện tại: ${totalPct}%).`);
      return;
    }
    setWeightError(null);
    setSubmitting(true);

    try {
      await lmsService.updateGradeWeights(classId, weightForm);
      setWeights(weightForm);
      setShowWeightModal(false);
      showToast('Đã lưu cấu hình trọng số điểm quá trình.');
    } catch (err: any) {
      showToast(
        err?.response?.data?.message || 'Không thể lưu cấu hình trọng số lên máy chủ.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendAtRiskReminder = async (studentId: string, fullName: string) => {
    if (remindingStudentId) return;
    setRemindingStudentId(studentId);
    try {
      const res = await lmsService.sendAtRiskReminders(classId, { studentIds: [studentId] });
      showToast(
        res?.data?.message || `Đã gửi thông báo nhắc nhở đến sinh viên ${fullName} qua App!`
      );
    } catch (err: any) {
      showToast(
        err?.response?.data?.message || 'Không thể gửi cảnh báo nhắc nhở. Vui lòng thử lại.',
        'error'
      );
    } finally {
      setRemindingStudentId(null);
    }
  };

  // Student specific record matching logged-in student (never fall back to another student)
  const myRecord = useMemo(() => {
    if (!isStudent || rosterGrades.length === 0) return undefined;
    if (isStudentViewApi && rosterGrades.length === 1) return rosterGrades[0];
    const myCode = user?.student?.studentCode || user?.studentCode || user?.code || user?.username;
    const myStudentId = user?.student?.id || user?.studentId;
    return rosterGrades.find(
      (r) =>
        (myCode && r.studentCode === myCode) ||
        (myStudentId && r.studentId === myStudentId) ||
        (user?.id && (r.userId === user.id || r.studentId === user.id))
    );
  }, [isStudent, isStudentViewApi, rosterGrades, user]);

  return (
    <div className="space-y-6">
      {/* Top Bar with Weights & Actions */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <Award className="h-4 w-4 text-blue-600" />
              Sổ Điểm Quá Trình & Trọng Số Học Phần
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                Quiz: {Math.round(weights.quizWeight * 100)}%
              </span>
              <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                Bài tập / Đồ án: {Math.round(weights.assignmentWeight * 100)}%
              </span>
              <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                Giữa kỳ: {Math.round(weights.midtermWeight * 100)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(isAdmin || isTeacher || isAdminAuditor) && (
              <button
                onClick={handleExportCsv}
                disabled={rosterGrades.length === 0}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                title="Tải bảng điểm quá trình định dạng CSV (mở được bằng Excel)"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Xuất CSV Bảng Điểm</span>
              </button>
            )}
            {isAdminAuditor ? (
              <span className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-2xs">
                <span>Thanh Tra Sổ Điểm Quá Trình (Auditor Mode)</span>
              </span>
            ) : isTeacher || isAdmin ? (
              <>
                <button
                  onClick={() => {
                    setWeightForm(weights);
                    setWeightError(null);
                    setShowWeightModal(true);
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5 text-gray-500" />
                  <span>Cấu Hình Trọng Số</span>
                </button>

                <button
                  onClick={handleSyncToErp}
                  disabled={syncing || rosterGrades.length === 0}
                  className="flex items-center gap-1.5 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white hover:from-emerald-700 hover:to-teal-700 transition shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Đang Đồng Bộ...' : 'Chốt Điểm & Đồng Bộ Sang ERP'}</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        {syncMessage && (
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2 animate-in fade-in">
            <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{syncMessage}</span>
          </div>
        )}
      </div>

      {/* STUDENT VIEW: Personal Grade Card or Empty State */}
      {isStudent && !myRecord && (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-xs text-gray-500">
          <p className="font-semibold text-gray-700 mb-1">Lớp học phần này chưa có sinh viên đăng ký hoặc chưa có dữ liệu điểm.</p>
          <p>Vui lòng kiểm tra lại sau khi giảng viên cập nhật sổ điểm.</p>
        </div>
      )}

      {isStudent && myRecord && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-6 text-center space-y-2">
            <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">
              Thứ Hạng Trong Lớp (Rank)
            </span>
            <p className="text-4xl font-extrabold text-blue-700 font-mono">#{myRecord.rank}</p>
            <span className="inline-flex items-center gap-1 text-xs text-blue-600 font-semibold">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Xếp hạng {myRecord.rank}/
              {studentTotalStudents || rosterGrades.length}
            </span>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-6 text-center space-y-2">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              Điểm Tổng Kết Quá Trình (Hệ 10)
            </span>
            <p className="text-4xl font-extrabold text-gray-900 font-mono">{myRecord.processScore}</p>
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
              Điểm chữ: {myRecord.letterGrade}
            </span>
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-6 space-y-2.5 text-xs">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
              Chi Tiết Từng Đầu Mục
            </span>
            <div className="flex justify-between border-b border-gray-100 pb-1.5">
              <span className="text-gray-600">Điểm Quiz ({Math.round(weights.quizWeight * 100)}%):</span>
              <strong className="text-gray-900">{myRecord.quizAvg} / 10</strong>
            </div>
            <div className="flex justify-between border-b border-gray-100 pb-1.5">
              <span className="text-gray-600">Điểm Bài tập ({Math.round(weights.assignmentWeight * 100)}%):</span>
              <strong className="text-gray-900">{myRecord.assignmentAvg} / 10</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Điểm Giữa kỳ ({Math.round(weights.midtermWeight * 100)}%):</span>
              <strong className="text-gray-900">{myRecord.midterm} / 10</strong>
            </div>
          </div>
        </div>
      )}

      {/* TEACHER/ADMIN + AUDITOR (read-only) VIEW: Full Class Gradebook & Analytics */}
      {(isAdmin || isTeacher || isAdminAuditor) && (
        <div className="space-y-6">
          {/* Sub Navigation */}
          <div className="flex rounded-xl bg-gray-100 p-1 self-start w-fit">
            <button
              onClick={() => setActiveTab('gradebook')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'gradebook' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Sổ Điểm Chi Tiết Cả Lớp ({rosterGrades.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('analytics')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                activeTab === 'analytics' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              <span>Phân Tích & Sinh Viên Có Nguy Cơ</span>
            </button>
          </div>

          {/* 1. Gradebook Table */}
          {activeTab === 'gradebook' && (
            <div className="rounded-2xl border border-gray-100 bg-white shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50/70 border-b border-gray-100 text-gray-500 font-semibold">
                    <tr>
                      <th className="py-3 px-4">Thứ Hạng</th>
                      <th className="py-3 px-4">MSSV</th>
                      <th className="py-3 px-4">Họ và Tên</th>
                      <th className="py-3 px-4 text-center">Quiz ({Math.round(weights.quizWeight * 100)}%)</th>
                      <th className="py-3 px-4 text-center">Bài Tập ({Math.round(weights.assignmentWeight * 100)}%)</th>
                      <th className="py-3 px-4 text-center">Giữa Kỳ ({Math.round(weights.midtermWeight * 100)}%)</th>
                      <th className="py-3 px-4 text-center">Tổng Kết Quá Trình</th>
                      <th className="py-3 px-4 text-center">Điểm Chữ</th>
                      <th className="py-3 px-4">Cảnh Báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rosterGrades.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 px-4 text-center text-xs text-gray-500">
                          Lớp học phần này chưa có sinh viên đăng ký.
                        </td>
                      </tr>
                    ) : (
                      rosterGrades.map((st) => (
                      <tr key={st.studentId} className="hover:bg-gray-50/50">
                        <td className="py-3 px-4 font-mono font-bold text-gray-600">#{st.rank}</td>
                        <td className="py-3 px-4 font-mono font-bold text-blue-600">{st.studentCode}</td>
                        <td className="py-3 px-4 font-semibold text-gray-900">{st.fullName}</td>
                        <td className="py-3 px-4 text-center font-mono">{st.quizAvg}</td>
                        <td className="py-3 px-4 text-center font-mono">{st.assignmentAvg}</td>
                        <td className="py-3 px-4 text-center font-mono">{st.midterm}</td>
                        <td className="py-3 px-4 text-center font-mono font-bold text-blue-700 text-sm">
                          {st.processScore}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              st.letterGrade === 'F'
                                ? 'bg-rose-50 text-rose-700'
                                : st.letterGrade.startsWith('A')
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {st.letterGrade}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {st.isAtRisk ? (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              <AlertTriangle className="h-2.5 w-2.5" /> Có nguy cơ
                            </span>
                          ) : (
                            <span className="text-gray-400 text-[11px]">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. Learning Analytics & At-Risk Students */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* Distribution Metric Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs text-center">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Điểm Cao Nhất</span>
                  <p className="text-2xl font-extrabold text-emerald-600 font-mono mt-1">{analyticsStats.max}</p>
                </div>
                <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs text-center">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Điểm Thấp Nhất</span>
                  <p className="text-2xl font-extrabold text-rose-600 font-mono mt-1">{analyticsStats.min}</p>
                </div>
                <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs text-center">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Điểm Trung Bình</span>
                  <p className="text-2xl font-extrabold text-blue-600 font-mono mt-1">{analyticsStats.avg}</p>
                </div>
                <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs text-center">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Độ Lệch Chuẩn</span>
                  <p className="text-2xl font-extrabold text-purple-600 font-mono mt-1">{analyticsStats.stdDev}</p>
                </div>
              </div>

              {/* At-Risk Students List */}
              <div className="rounded-2xl border border-rose-100 bg-white shadow-xs p-5 space-y-4">
                <div className="flex items-center gap-2 border-b border-rose-100 pb-3">
                  <AlertTriangle className="h-5 w-5 text-rose-500" />
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">
                      Danh Sách Sinh Viên Có Nguy Cơ (At-Risk Students)
                    </h4>
                    <p className="text-xs text-gray-500">
                      Các sinh viên có điểm quá trình &lt; 5.0 hoặc nợ bài tập cần được đôn đốc trước kỳ thi cuối kỳ
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {atRiskRows.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 p-6 text-center text-xs text-gray-500">
                      Không có sinh viên nào thuộc nhóm nguy cơ học tập trong lớp này.
                    </div>
                  ) : (
                    atRiskRows.map((st: any) => (
                      <div
                        key={st.studentId}
                        className="rounded-xl border border-rose-100 bg-rose-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-gray-900">{st.fullName}</span>
                            <span className="font-mono text-gray-500">({st.studentCode})</span>
                            <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              Điểm quá trình: {st.processScore}
                            </span>
                          </div>
                          <p className="text-rose-700 font-medium">Lý do: {st.riskReason}</p>
                        </div>

                        {!isAdminAuditor && (
                          <button
                            type="button"
                            disabled={remindingStudentId === st.studentId}
                            onClick={() => handleSendAtRiskReminder(st.studentId, st.fullName)}
                            className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 transition cursor-pointer self-end sm:self-center shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <Send className="h-3 w-3" />
                            <span>
                              {remindingStudentId === st.studentId ? 'Đang gửi...' : 'Gửi Cảnh Báo Nhắc Nhở'}
                            </span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* WEIGHT CONFIG MODAL */}
      {showWeightModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Cấu Hình Trọng Số Điểm Quá Trình</h3>
              <button
                onClick={() => setShowWeightModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWeights} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Trọng số Quiz (Trắc nghiệm)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={weightForm.quizWeight}
                  onChange={(e) =>
                    setWeightForm({ ...weightForm, quizWeight: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Trọng số Bài tập / Đồ án</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={weightForm.assignmentWeight}
                  onChange={(e) =>
                    setWeightForm({ ...weightForm, assignmentWeight: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Trọng số Điểm Giữa kỳ</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={weightForm.midtermWeight}
                  onChange={(e) =>
                    setWeightForm({ ...weightForm, midtermWeight: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="rounded-lg bg-gray-50 p-2 text-center text-gray-500">
                Tổng trọng số:{' '}
                <strong className="text-gray-800">
                  {Math.round(
                    (weightForm.quizWeight + weightForm.assignmentWeight + weightForm.midtermWeight) * 100
                  )}
                  %
                </strong>
              </div>

              {weightError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-rose-700 text-center font-semibold">
                  {weightError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWeightModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton loading={submitting} label="Lưu Trọng Số" loadingLabel="Đang lưu..." />
              </div>
            </form>
          </div>
        </div>
      )}

      <LmsToast toast={toast} onClose={clearToast} />
    </div>
  );
};

export default LmsGradebook;
