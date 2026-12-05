import { useState, useEffect, useCallback, useMemo } from 'react';
import { advisorService } from '../../../services/advisor.service';
import { affairsService } from '../../../services/affairs.service';
import { academicService } from '../../../services/academic.service';
import { studentService } from '../../../services/student.service';
import { useAcademicTerm } from '../../../contexts/AcademicTermContext';
import { getApiErrorMessage } from '../../../utils/apiError';
import {
  Users,
  AlertTriangle,
  GraduationCap,
  CheckCircle,
  AlertCircle,
  X,
  FileCheck,
  TrendingUp,
} from 'lucide-react';

const normalizeStudentRow = (
  raw: any,
  standingMap: Map<string, any>,
  academicYear: string,
  semester: number
) => {
  const s = raw?.student || raw || {};
  const studentId = String(s.studentId || s.id || raw?.id || '');
  const standing = standingMap.get(studentId) || null;
  const tps: any[] = Array.isArray(s.trainingPoints) ? s.trainingPoints : [];
  const tp =
    tps.find(
      (t: any) =>
        (!academicYear || t.academicYear === academicYear) &&
        Number(t.semester) === Number(semester)
    ) ?? tps[0] ?? null;

  const rawGpa = s.gpa ?? standing?.cumulativeGpa ?? standing?.semesterGpa ?? null;
  const gpa =
    rawGpa !== null && rawGpa !== undefined && !Number.isNaN(Number(rawGpa))
      ? Number(rawGpa)
      : null;

  const accumulatedCredits = Number(
    s.accumulatedCredits ?? s.totalCredits ?? s.completedCredits ?? standing?.accumulatedCredits ?? 0
  );

  const rawStatus = String(s.academicStatus || standing?.standing || s.status || 'NORMAL').toUpperCase();
  const academicStatus =
    rawStatus === 'ACTIVE' || rawStatus === 'STUDYING' || rawStatus === 'GOOD'
      ? 'NORMAL'
      : rawStatus;

  const selfTrainingPoint = s.selfTrainingPoint ?? tp?.selfScore ?? null;
  const approvedPoint = s.approvedPoint ?? tp?.ctsvScore ?? tp?.advisorScore ?? null;
  const advisorReviewed = Boolean(
    s.advisorReviewed ||
      (tp?.advisorScore !== undefined && tp?.advisorScore !== null) ||
      (tp?.ctsvScore !== undefined && tp?.ctsvScore !== null)
  );

  return {
    ...s,
    id: studentId,
    studentId,
    studentCode: s.studentCode || s.code || '—',
    fullName:
      s.fullName ||
      s.user?.profile?.fullName ||
      s.profile?.fullName ||
      s.user?.username ||
      'Sinh viên',
    gpa,
    accumulatedCredits,
    academicStatus,
    selfTrainingPoint,
    approvedPoint,
    advisorReviewed,
  };
};

export default function AdvisorTab({ user }: { user: any }) {
  const isStudent = user?.role === 'STUDENT';
  const { selectedAcademicYear, selectedSemester } = useAcademicTerm();

  const [activeSubTab, setActiveSubTab] = useState<'students' | 'requests'>('students');
  const [academicYear, setAcademicYear] = useState<string>(selectedAcademicYear || '2026-2027');
  const [semester, setSemester] = useState<number>(selectedSemester || 1);

  const [advisedClasses, setAdvisedClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [classStats, setClassStats] = useState<any>(null);
  const [studentsReview, setStudentsReview] = useState<any[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingStats, setLoadingStats] = useState(false);

  // Đơn từ lớp cố vấn
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [reviewingRequestId, setReviewingRequestId] = useState<string | null>(null);
  const [requestFeedbackMap, setRequestFeedbackMap] = useState<Record<string, string>>({});

  // Modal duyệt điểm rèn luyện
  const [reviewStudent, setReviewStudent] = useState<any>(null);
  const [reviewScore, setReviewScore] = useState<number>(0);
  const [reviewNote, setReviewNote] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (selectedAcademicYear) setAcademicYear(selectedAcademicYear);
    if (selectedSemester) setSemester(selectedSemester);
    // Đổi học kỳ trên header phải tải lại số liệu lớp đang chọn theo kỳ mới.
    if (selectedClassId) {
      void fetchClassStats(selectedClassId, selectedAcademicYear, selectedSemester);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAcademicYear, selectedSemester]);

  const fetchClassStats = useCallback(
    async (
      homeroomClassId: string,
      yearParam?: string,
      semParam?: number,
      classListOverride?: any[]
    ) => {
      if (!homeroomClassId) {
        setClassStats(null);
        setStudentsReview([]);
        return;
      }
      const targetYear = (yearParam ?? academicYear).trim() || '2026-2027';
      const targetSem = Number(semParam ?? semester) || 1;

      setLoadingStats(true);
      try {
        const res = await advisorService
          .getClassStats(homeroomClassId, { academicYear: targetYear, semester: targetSem })
          .catch(() => null);

        const root: any = res?.data?.data ?? res?.data ?? {};
        const statsObj: any = root?.stats ?? root?.summary ?? root;

        let rawRoster: any[] =
          (Array.isArray(root?.students) && root.students) ||
          (Array.isArray(root?.roster) && root.roster) ||
          (Array.isArray(root?.studentStats) && root.studentStats) ||
          (Array.isArray(root?.studentList) && root.studentList) ||
          (Array.isArray(root?.members) && root.members) ||
          (Array.isArray(root?.homeroomClass?.students) && root.homeroomClass.students) ||
          (Array.isArray(root) ? root : []) ||
          [];

        if (rawRoster.length === 0) {
          const pool = classListOverride || advisedClasses;
          const matchedClass = pool.find((c: any) => c.id === homeroomClassId);
          if (Array.isArray(matchedClass?.students) && matchedClass.students.length > 0) {
            rawRoster = matchedClass.students;
          }
        }

        const standingMap = new Map<string, any>();
        if (rawRoster.length === 0) {
          const [acadStudentsRes, standingsRes] = await Promise.allSettled([
            academicService.getStudents({ homeroomClassId }),
            academicService.getAcademicStanding({ academicYear: targetYear, semester: targetSem }),
          ]);

          if (standingsRes.status === 'fulfilled') {
            const stRaw = (standingsRes.value as any)?.data?.data ?? (standingsRes.value as any)?.data;
            if (Array.isArray(stRaw)) {
              stRaw.forEach((rec: any) => {
                const sid = String(rec.studentId || rec.student?.id || '');
                if (sid) standingMap.set(sid, rec);
              });
            }
          }

          if (acadStudentsRes.status === 'fulfilled') {
            const list = (acadStudentsRes.value as any)?.data;
            if (Array.isArray(list) && list.length > 0) {
              rawRoster = list;
            }
          }

          if (rawRoster.length === 0) {
            try {
              const stRes = await studentService.getStudents({ homeroomClassId, limit: 200 });
              const payload =
                stRes?.data?.data?.students ??
                stRes?.data?.students ??
                stRes?.data?.data ??
                stRes?.data;
              if (Array.isArray(payload) && payload.length > 0) {
                rawRoster = payload;
              }
            } catch {
              // ignore optional fallback
            }
          }
        }

        const normalizedRoster = rawRoster.map((item) =>
          normalizeStudentRow(item, standingMap, targetYear, targetSem)
        );

        const numericGpas = normalizedRoster
          .map((s) => s.gpa)
          .filter((g): g is number => typeof g === 'number' && !Number.isNaN(g));
        const computedAvgGpa =
          numericGpas.length > 0
            ? Number((numericGpas.reduce((a, b) => a + b, 0) / numericGpas.length).toFixed(2))
            : 0;
        const computedAvgCredits =
          normalizedRoster.length > 0
            ? Math.round(
                normalizedRoster.reduce((sum, s) => sum + Number(s.accumulatedCredits || 0), 0) /
                  normalizedRoster.length
              )
            : 0;
        const computedWarnings = normalizedRoster.filter(
          (st) =>
            String(st.academicStatus || '').includes('WARNING') ||
            String(st.academicStatus || '').includes('EXPELLED')
        ).length;

        const apiTotalStudents = Number(statsObj?.totalStudents ?? statsObj?.studentCount ?? 0);
        const apiAvgGpa = Number(statsObj?.averageGpa ?? 0);
        const apiCompletedCredits = Number(
          statsObj?.totalCompletedCredits ?? statsObj?.totalCreditsAccumulatedAvg ?? 0
        );
        const apiWarnings = Number(
          statsObj?.academicWarningsCount ?? statsObj?.warningCount ?? 0
        );

        setClassStats({
          ...(typeof statsObj === 'object' && statsObj !== null ? statsObj : {}),
          totalStudents: apiTotalStudents > 0 ? apiTotalStudents : normalizedRoster.length,
          averageGpa: apiAvgGpa > 0 ? apiAvgGpa : computedAvgGpa,
          totalCompletedCredits:
            apiCompletedCredits > 0 ? apiCompletedCredits : computedAvgCredits,
          academicWarningsCount: apiWarnings > 0 ? apiWarnings : computedWarnings,
        });
        setStudentsReview(normalizedRoster);
      } catch (err: any) {
        setClassStats(null);
        setStudentsReview([]);
        setMessage({
          type: 'error',
          text: getApiErrorMessage(err, 'Không thể tải thống kê lớp sinh hoạt.'),
        });
      } finally {
        setLoadingStats(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [academicYear, semester]
  );

  const fetchAdvisedClasses = useCallback(async () => {
    if (isStudent) return;
    setLoadingClasses(true);
    try {
      const res = await advisorService.getAdvisedClasses();
      const raw = res?.data?.data ?? res?.data;
      const list = Array.isArray(raw) ? raw : [];
      setAdvisedClasses(list);
      if (list.length > 0) {
        setSelectedClassId(list[0].id);
        fetchClassStats(list[0].id, academicYear, semester, list);
      } else {
        setSelectedClassId('');
      }
    } catch (err: any) {
      setAdvisedClasses([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách lớp cố vấn phụ trách.'),
      });
    } finally {
      setLoadingClasses(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent]);

  const fetchAdvisorRequests = useCallback(async () => {
    if (isStudent) return;
    setLoadingRequests(true);
    try {
      const res = await affairsService.getRequests({ status: 'PENDING' });
      const raw = res?.data?.data ?? res?.data;
      setRequests(Array.isArray(raw) ? raw : []);
    } catch {
      setRequests([]);
    } finally {
      setLoadingRequests(false);
    }
  }, [isStudent]);

  useEffect(() => {
    fetchAdvisedClasses();
    fetchAdvisorRequests();
  }, [fetchAdvisedClasses, fetchAdvisorRequests]);

  const classRequests = useMemo(() => {
    if (studentsReview.length === 0) return requests;
    const ids = new Set(studentsReview.map((s) => s.id || s.studentId).filter(Boolean));
    return requests.filter((r) => !r.studentId || ids.has(r.studentId) || ids.has(r.student?.id));
  }, [requests, studentsReview]);

  const handleReviewPetition = async (requestId: string, approved: boolean) => {
    setReviewingRequestId(requestId);
    setMessage(null);
    try {
      const res = await advisorService.reviewRequest({
        requestId,
        approved,
        feedback: requestFeedbackMap[requestId]?.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          (approved ? 'Cố vấn đã xác nhận chuyển tiếp đơn lên CTSV!' : 'Đã từ chối đơn.'),
      });
      await fetchAdvisorRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xử lý đơn của sinh viên.'),
      });
    } finally {
      setReviewingRequestId(null);
    }
  };

  if (isStudent) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-sm text-center max-w-xl mx-auto my-12">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <Users className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Quyền Truy Cập Bị Giới Hạn</h3>
        <p className="text-gray-500 text-sm">
          Phân hệ Cố vấn học tập chỉ dành cho Giảng viên chủ nhiệm và Ban Giám hiệu / Quản trị viên.
        </p>
      </div>
    );
  }

  const openApproveModal = (st: any) => {
    setReviewStudent(st);
    setReviewScore(Number(st.approvedPoint ?? st.selfTrainingPoint ?? 0));
    setReviewNote('');
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewStudent) return;
    setSubmittingReview(true);
    setMessage(null);
    try {
      const res = await advisorService.reviewTrainingPoint({
        studentId: reviewStudent.id || reviewStudent.studentId,
        score: Number(reviewScore),
        note: reviewNote.trim() || undefined,
        status: Number(reviewScore) === Number(reviewStudent.selfTrainingPoint) ? 'APPROVED' : 'ADJUSTED',
        academicYear: academicYear.trim() || '2026-2027',
        semester: Number(semester) || 1,
      });
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          `Đã duyệt chốt điểm rèn luyện cho ${reviewStudent.fullName} (${reviewScore} điểm)!`,
      });
      setReviewStudent(null);
      if (selectedClassId) {
        await fetchClassStats(selectedClassId);
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể duyệt điểm rèn luyện.'),
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Cố Vấn Học Tập (Homeroom Advisor)</h2>
          <p className="text-sm text-gray-500 mt-1">
            Theo dõi tiến độ học vụ, thống kê GPA, cảnh báo học vụ và xét duyệt điểm rèn luyện của lớp sinh hoạt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="text"
            value={academicYear}
            onChange={(e) => {
              const nextYear = e.target.value;
              setAcademicYear(nextYear);
              if (selectedClassId) fetchClassStats(selectedClassId, nextYear, semester);
            }}
            placeholder="2026-2027"
            title="Năm học xét điểm rèn luyện"
            className="w-28 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs bg-white font-medium text-gray-700"
          />
          <select
            value={semester}
            onChange={(e) => {
              const nextSem = Number(e.target.value);
              setSemester(nextSem);
              if (selectedClassId) fetchClassStats(selectedClassId, academicYear, nextSem);
            }}
            title="Học kỳ"
            className="border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs bg-white font-medium text-gray-700"
          >
            <option value={1}>HK 1</option>
            <option value={2}>HK 2</option>
            <option value={3}>HK Hè</option>
          </select>
          <label className="text-xs font-semibold text-gray-600 ml-1">Lớp sinh hoạt:</label>
          <select
            value={selectedClassId}
            disabled={loadingClasses || advisedClasses.length === 0}
            onChange={(e) => {
              setSelectedClassId(e.target.value);
              fetchClassStats(e.target.value, academicYear, semester);
            }}
            className="border border-gray-200 rounded-xl px-3 py-1.5 text-sm bg-white font-medium text-gray-700"
          >
            {advisedClasses.length === 0 ? (
              <option value="">-- Chưa có lớp phụ trách --</option>
            ) : (
              advisedClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.code} - {cls.name}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('students')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'students'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Lớp Cố Vấn & Điểm Rèn Luyện ({studentsReview.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('requests')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer flex items-center gap-1.5 ${
            activeSubTab === 'requests'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          <span>Duyệt Đơn Lớp Cố Vấn</span>
          {classRequests.length > 0 && (
            <span className="rounded-full bg-rose-500 text-white text-[10px] px-1.5 py-0.5 font-bold">
              {classRequests.length}
            </span>
          )}
        </button>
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

      {/* Top Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-gray-400 block font-medium">Sĩ số lớp</span>
            <strong className="text-xl font-bold text-gray-900">
              {loadingStats ? '...' : `${classStats?.totalStudents ?? 0} SV`}
            </strong>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-gray-400 block font-medium">GPA trung bình</span>
            <strong className="text-xl font-bold text-emerald-600">
              {loadingStats ? '...' : `${classStats?.averageGpa ?? 0} / 4.0`}
            </strong>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-gray-400 block font-medium">Số TC tích lũy TB</span>
            <strong className="text-xl font-bold text-gray-900">
              {loadingStats ? '...' : `${classStats?.totalCompletedCredits ?? classStats?.totalCreditsAccumulatedAvg ?? 0} TC`}
            </strong>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xs text-gray-400 block font-medium">Cảnh báo học vụ</span>
            <strong className="text-xl font-bold text-rose-600">
              {loadingStats ? '...' : `${classStats?.academicWarningsCount ?? classStats?.warningCount ?? 0} Sinh viên`}
            </strong>
          </div>
        </div>
      </div>

      {/* Roster & Review Table vs Requests */}
      {activeSubTab === 'requests' ? (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-bold text-gray-900 text-sm">
              Đơn Xin Nghỉ Phép / Bảo Lưu / Một Cửa Chờ Cố Vấn Xác Nhận
            </h3>
            <button
              type="button"
              onClick={fetchAdvisorRequests}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Làm mới
            </button>
          </div>
          {loadingRequests ? (
            <div className="p-10 text-center text-sm text-gray-500">Đang tải đơn cần duyệt...</div>
          ) : classRequests.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400">
              Không có đơn từ nào của sinh viên lớp phụ trách đang chờ duyệt.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {classRequests.map((req: any) => {
                const stName = req.student?.user?.profile?.fullName || req.studentName || 'Sinh viên';
                const stCode = req.student?.studentCode || req.studentCode || '';
                return (
                  <div key={req.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                          {req.requestType}
                        </span>
                        <span className="font-bold text-sm text-gray-900">
                          {stName} {stCode ? `(${stCode})` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600">{req.note}</p>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Ý kiến nhận xét của CVHT..."
                        value={requestFeedbackMap[req.id] ?? ''}
                        onChange={(e) =>
                          setRequestFeedbackMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs w-full sm:w-56"
                      />
                      <button
                        type="button"
                        disabled={reviewingRequestId === req.id}
                        onClick={() => handleReviewPetition(req.id, true)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Đồng Ý
                      </button>
                      <button
                        type="button"
                        disabled={reviewingRequestId === req.id}
                        onClick={() => handleReviewPetition(req.id, false)}
                        className="border border-rose-200 text-rose-700 hover:bg-rose-50 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Từ Chối
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <h3 className="font-bold text-gray-900 text-sm">Danh Sách Sinh Viên & Duyệt Điểm Rèn Luyện</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                <th className="py-3.5 px-4">MSSV</th>
                <th className="py-3.5 px-4">Họ và Tên</th>
                <th className="py-3.5 px-4">GPA Tích Lũy</th>
                <th className="py-3.5 px-4">Số TC Đạt</th>
                <th className="py-3.5 px-4">Tình Trạng Học Vụ</th>
                <th className="py-3.5 px-4">Điểm RL</th>
                <th className="py-3.5 px-4 text-right">Duyệt Điểm RL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loadingStats ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-500">
                    Đang tải danh sách sinh viên lớp sinh hoạt...
                  </td>
                </tr>
              ) : studentsReview.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-400">
                    {advisedClasses.length === 0
                      ? 'Bạn chưa được phân công làm cố vấn lớp sinh hoạt nào.'
                      : 'Lớp sinh hoạt này chưa có dữ liệu sinh viên.'}
                  </td>
                </tr>
              ) : (
                studentsReview.map((st) => (
                  <tr key={st.id || st.studentId} className="hover:bg-gray-50/50 transition">
                    <td className="py-3.5 px-4 font-mono font-medium text-blue-600">{st.studentCode}</td>
                    <td className="py-3.5 px-4 font-bold text-gray-900">{st.fullName}</td>
                    <td className="py-3.5 px-4 font-bold text-gray-700">{st.gpa ?? '—'}</td>
                    <td className="py-3.5 px-4 text-gray-600">{st.accumulatedCredits ?? 0} TC</td>
                    <td className="py-3.5 px-4">
                      {String(st.academicStatus || '').includes('WARNING') ||
                      String(st.academicStatus || '').includes('EXPELLED') ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 flex items-center gap-1 w-fit">
                          <AlertTriangle className="w-3 h-3" /> {st.academicStatus}
                        </span>
                      ) : st.academicStatus === 'SUSPENDED' || st.academicStatus === 'DROPPED' ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                          {st.academicStatus === 'SUSPENDED' ? 'Bảo lưu' : 'Thôi học'}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                          Bình thường
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-gray-700">
                      {st.advisorReviewed ? (
                        <span className="text-emerald-700 font-bold">{st.approvedPoint} đ (Đã chốt)</span>
                      ) : st.selfTrainingPoint !== undefined && st.selfTrainingPoint !== null ? (
                        <span>{st.selfTrainingPoint} đ (Tự chấm)</span>
                      ) : (
                        <span className="text-gray-400">Chưa chấm</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {!st.advisorReviewed ? (
                        <button
                          onClick={() => openApproveModal(st)}
                          className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs flex items-center gap-1 ml-auto cursor-pointer"
                        >
                          <FileCheck className="w-3.5 h-3.5" /> Duyệt & Chốt
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400 font-medium">Hoàn tất</span>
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

      {/* Modal: Duyệt / Điều chỉnh điểm rèn luyện */}
      {reviewStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                Duyệt Điểm Rèn Luyện: {reviewStudent.fullName}
              </h3>
              <button onClick={() => setReviewStudent(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmReview} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Điểm chốt của Cố vấn (0 - 100) *
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  max={100}
                  value={reviewScore}
                  onChange={(e) => setReviewScore(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ghi chú nhận xét</label>
                <textarea
                  rows={2}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Nhận xét của cố vấn học tập..."
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewStudent(null)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium cursor-pointer"
                >
                  {submittingReview ? 'Đang lưu...' : 'Xác Nhận Chốt Điểm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
