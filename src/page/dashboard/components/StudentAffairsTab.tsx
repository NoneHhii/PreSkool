import React, { useState, useEffect, useCallback } from 'react';
import {
  affairsService,
  type StudentRequestData,
  type TrainingPointData,
} from '../../../services/affairs.service';
import { studentService } from '../../../services/student.service';
import { advisorService } from '../../../services/advisor.service';
import { academicService } from '../../../services/academic.service';
import { fileService } from '../../../services/file.service';
import { useAcademicTerm } from '../../../contexts/AcademicTermContext';
import { getApiErrorMessage } from '../../../utils/apiError';
import { toLocalDateInputValue } from '../../../utils/date';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  CheckCircle,
  AlertCircle,
  X,
  Send,
  Upload,
  Award,
  AlertTriangle,
  ShieldAlert,
  Star,
  GraduationCap,
} from 'lucide-react';

export default function StudentAffairsTab({ user }: { user: any }) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';
  const [isAdvisor, setIsAdvisor] = useState(false);
  const { selectedAcademicYear, selectedSemester } = useAcademicTerm();

  const [activeSubTab, setActiveSubTab] = useState<
    'requests' | 'training_points' | 'standing' | 'scholarships' | 'discipline' | 'evaluations'
  >('requests');

  // Requests from API
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [mySchedules, setMySchedules] = useState<any[]>([]);

  // Review Request Modal (Admin/Advisor)
  const [reviewReqTarget, setReviewReqTarget] = useState<any>(null);
  const [reviewReqStatus, setReviewReqStatus] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [reviewReqFeedback, setReviewReqFeedback] = useState('');
  const [reviewReqFileUrl, setReviewReqFileUrl] = useState('');
  const [uploadingResultFile, setUploadingResultFile] = useState(false);
  const [reviewSyncStatus, setReviewSyncStatus] = useState(false);
  const [submittingReqReview, setSubmittingReqReview] = useState(false);

  // Standing & Graduation Audit (P2)
  const [standings, setStandings] = useState<any[]>([]);
  const [gradAudit, setGradAudit] = useState<any>(null);
  const [loadingStanding, setLoadingStanding] = useState(false);
  const [evaluatingStanding, setEvaluatingStanding] = useState(false);

  // Scholarships (P2)
  const [scholarships, setScholarships] = useState<any[]>([]);
  const [loadingScholarships, setLoadingScholarships] = useState(false);
  const [newScholarship, setNewScholarship] = useState({
    code: '',
    name: '',
    academicYear: selectedAcademicYear || '2026-2027',
    semester: selectedSemester || 1,
    amount: 5000000,
    minGpa: 3.2,
    minTrainingPt: 80,
    quota: 10,
  });
  const [grantForm, setGrantForm] = useState({
    scholarshipId: '',
    studentId: '',
    decisionNo: '',
  });
  const [savingScholarship, setSavingScholarship] = useState(false);

  // Discipline (P2)
  const [disciplineRecords, setDisciplineRecords] = useState<any[]>([]);
  const [loadingDiscipline, setLoadingDiscipline] = useState(false);
  const [newDiscipline, setNewDiscipline] = useState({
    studentId: '',
    academicYear: selectedAcademicYear || '2026-2027',
    semester: selectedSemester || 1,
    level: 'WARNING' as 'REPRIMAND' | 'WARNING' | 'SUSPENSION' | 'EXPULSION',
    decisionNumber: '',
    effectiveDate: toLocalDateInputValue(),
    reason: '',
  });
  const [savingDiscipline, setSavingDiscipline] = useState(false);

  // Đồng bộ học kỳ đang chọn trên header vào form tạo mới.
  useEffect(() => {
    setNewScholarship((prev) => ({
      ...prev,
      academicYear: selectedAcademicYear || prev.academicYear,
      semester: selectedSemester || prev.semester,
    }));
    setNewDiscipline((prev) => ({
      ...prev,
      academicYear: selectedAcademicYear || prev.academicYear,
      semester: selectedSemester || prev.semester,
    }));
  }, [selectedAcademicYear, selectedSemester]);

  // Teacher Evaluations (P2)
  const [surveys, setSurveys] = useState<any[]>([]);
  const [loadingSurveys, setLoadingSurveys] = useState(false);
  const [newSurveyTitle, setNewSurveyTitle] = useState('');
  const [savingSurvey, setSavingSurvey] = useState(false);
  const [evalSubmitForm, setEvalSubmitForm] = useState({
    surveyId: '',
    classId: '',
    score1: 5,
    score2: 5,
    score3: 5,
    comment: '',
  });
  const [submittingEval, setSubmittingEval] = useState(false);

  // Training Points
  const [trainingPoints, setTrainingPoints] = useState<any[]>([]);
  const [loadingPoints, setLoadingPoints] = useState(false);
  const [studentsLookup, setStudentsLookup] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(user?.student?.id || '');

  // Request modal
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestForm, setRequestForm] = useState<StudentRequestData>({
    requestType: 'CERTIFICATE',
    note: '',
  });

  // Training point modal
  const [showPointModal, setShowPointModal] = useState(false);
  const [submittingPoint, setSubmittingPoint] = useState(false);
  const [pointAcademicYear, setPointAcademicYear] = useState('2026-2027');
  const [pointSemester, setPointSemester] = useState(1);
  const [pointForm, setPointForm] = useState<TrainingPointData>({
    score: 80,
    level: isStudent ? 'SELF' : isTeacher ? 'ADVISOR' : 'CLASS',
    note: '',
  });

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const res = await affairsService.getRequests();
      const raw = res?.data?.data ?? res?.data;
      setRequests(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setRequests([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách yêu cầu Dịch vụ Một Cửa.'),
      });
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  const fetchTrainingPoints = useCallback(async (studentId: string) => {
    if (!studentId) {
      setTrainingPoints([]);
      return;
    }
    setLoadingPoints(true);
    try {
      const res = await affairsService.getTrainingPoints(studentId);
      const raw = res?.data?.data ?? res?.data;
      setTrainingPoints(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setTrainingPoints([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải dữ liệu điểm rèn luyện.'),
      });
    } finally {
      setLoadingPoints(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();

    if (isStudent) {
      setIsAdvisor(false);
      const myStId = user?.student?.id;
      if (myStId) {
        setSelectedStudentId(myStId);
        fetchTrainingPoints(myStId);
      }
      academicService
        .getStudentMySchedule()
        .then((res) => setMySchedules(Array.isArray(res?.data) ? res.data : []))
        .catch(() => setMySchedules([]));
    } else {
      if (isTeacher) {
        advisorService
          .getAdvisedClasses()
          .then((res) => {
            const advised = res?.data?.data ?? res?.data;
            setIsAdvisor(Array.isArray(advised) && advised.length > 0);
          })
          .catch(() => setIsAdvisor(false));
      } else {
        setIsAdvisor(false);
      }

      studentService
        .getStudents({ limit: 500 })
        .then((res) => {
          const raw =
            res?.data?.data?.students ??
            res?.data?.students ??
            res?.data?.data ??
            res?.data;
          const list = Array.isArray(raw) ? raw : [];
          setStudentsLookup(list);
          if (list.length > 0) {
            setSelectedStudentId((prev) => {
              const targetId = prev || list[0].id;
              if (!prev) fetchTrainingPoints(list[0].id);
              return targetId;
            });
          }
        })
        .catch(() => {});
    }
  }, [isStudent, isTeacher, user?.student?.id, fetchRequests, fetchTrainingPoints]);

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRequest(true);
    setMessage(null);
    try {
      const res = await affairsService.createRequest(requestForm);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã gửi yêu cầu Dịch vụ Một Cửa thành công!',
      });
      setShowRequestModal(false);
      setRequestForm({ requestType: 'CERTIFICATE', note: '' });
      await fetchRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể gửi yêu cầu Dịch vụ Một Cửa.'),
      });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handlePointSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStudentId = isStudent ? user?.student?.id : selectedStudentId;
    if (!targetStudentId) {
      setMessage({
        type: 'error',
        text: 'Không xác định được sinh viên để chấm điểm rèn luyện.',
      });
      return;
    }

    setSubmittingPoint(true);
    setMessage(null);
    try {
      const res = await affairsService.submitTrainingPoint(
        targetStudentId,
        pointAcademicYear,
        Number(pointSemester),
        isStudent ? { ...pointForm, level: 'SELF' } : pointForm
      );
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          `Đã lưu điểm rèn luyện cấp ${isStudent ? 'SELF' : pointForm.level} (${pointForm.score} điểm)!`,
      });
      setShowPointModal(false);
      await fetchTrainingPoints(targetStudentId);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu điểm rèn luyện.'),
      });
    } finally {
      setSubmittingPoint(false);
    }
  };

  const fetchAffairsP2Data = useCallback(async () => {
    setLoadingStanding(true);
    setLoadingScholarships(true);
    setLoadingDiscipline(true);
    setLoadingSurveys(true);
    const [stRes, gradRes, schRes, disRes, surRes] = await Promise.allSettled([
      // Bảng xét học vụ chỉ dành cho Admin; không kéo dữ liệu toàn trường cho SV/GV.
      isAdmin ? academicService.getAcademicStanding() : Promise.resolve({ data: [] }),
      isStudent ? academicService.getMyGraduationAudit() : Promise.resolve(null),
      affairsService.getScholarships(),
      affairsService.getDisciplineRecords(),
      affairsService.getEvaluationSurveys(),
    ]);
    if (stRes.status === 'fulfilled') {
      const r = (stRes.value as any)?.data?.data ?? (stRes.value as any)?.data;
      setStandings(Array.isArray(r) ? r : []);
    }
    if (gradRes.status === 'fulfilled' && gradRes.value) {
      setGradAudit((gradRes.value as any)?.data?.data ?? (gradRes.value as any)?.data ?? null);
    }
    if (schRes.status === 'fulfilled') {
      const r = (schRes.value as any)?.data?.data ?? (schRes.value as any)?.data;
      setScholarships(Array.isArray(r) ? r : []);
    }
    if (disRes.status === 'fulfilled') {
      const r = (disRes.value as any)?.data?.data ?? (disRes.value as any)?.data;
      setDisciplineRecords(Array.isArray(r) ? r : []);
    }
    if (surRes.status === 'fulfilled') {
      const r = (surRes.value as any)?.data?.data ?? (surRes.value as any)?.data;
      setSurveys(Array.isArray(r) ? r : []);
    }
    setLoadingStanding(false);
    setLoadingScholarships(false);
    setLoadingDiscipline(false);
    setLoadingSurveys(false);
  }, [isStudent, isAdmin]);

  useEffect(() => {
    fetchAffairsP2Data();
  }, [fetchAffairsP2Data]);

  const handleOpenReviewModal = (req: any, status: 'APPROVED' | 'REJECTED') => {
    setReviewReqTarget(req);
    setReviewReqStatus(status);
    setReviewReqFeedback(
      status === 'APPROVED' ? 'Đã phê duyệt yêu cầu.' : 'Yêu cầu chưa đạt điều kiện.'
    );
    setReviewReqFileUrl(req.resultAttachmentUrl || req.resultFileUrl || '');
    setReviewSyncStatus(
      status === 'APPROVED' &&
        (req.requestType === 'LEAVE_OF_ABSENCE' || req.requestType === 'RESERVATION')
    );
  };

  const handleUploadResultFile = async (file: File) => {
    setUploadingResultFile(true);
    setMessage(null);
    try {
      const res = await fileService.uploadFile(file, 'REQUEST_RESULT');
      const url = res?.data?.url;
      if (url) {
        setReviewReqFileUrl(url);
        setMessage({ type: 'success', text: `Đã tải lên tệp "${file.name}".` });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải tệp đính kèm kết quả.'),
      });
    } finally {
      setUploadingResultFile(false);
    }
  };

  const handleSubmitReviewRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewReqTarget) return;
    setSubmittingReqReview(true);
    setMessage(null);
    try {
      const res = await affairsService.updateRequestStatus(reviewReqTarget.id, {
        status: reviewReqStatus,
        feedback: reviewReqFeedback.trim() || undefined,
        resultFileUrl: reviewReqFileUrl.trim() || undefined,
        syncStudentStatus: reviewSyncStatus,
      });
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          (reviewReqStatus === 'APPROVED' ? 'Đã phê duyệt yêu cầu thành công!' : 'Đã từ chối yêu cầu.'),
      });
      setReviewReqTarget(null);
      await fetchRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể cập nhật trạng thái yêu cầu.'),
      });
    } finally {
      setSubmittingReqReview(false);
    }
  };

  const handleEvaluateStanding = async () => {
    setEvaluatingStanding(true);
    setMessage(null);
    try {
      const res = await academicService.evaluateAcademicStanding({
        academicYear: selectedAcademicYear || '2026-2027',
        semester: selectedSemester || 1,
      });
      setMessage({
        type: 'success',
        text: res?.message || 'Đã chạy xét cảnh báo học vụ toàn trường!',
      });
      await fetchAffairsP2Data();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể chạy xét cảnh báo học vụ.'),
      });
    } finally {
      setEvaluatingStanding(false);
    }
  };

  const handleCreateScholarship = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingScholarship(true);
    setMessage(null);
    try {
      const res = await affairsService.createScholarship({
        ...newScholarship,
        code: newScholarship.code.trim().toUpperCase(),
        name: newScholarship.name.trim(),
      });
      setMessage({ type: 'success', text: res?.data?.message || 'Đã tạo quỹ học bổng mới!' });
      setNewScholarship((prev) => ({ ...prev, code: '', name: '' }));
      await fetchAffairsP2Data();
    } catch (err: any) {
      setMessage({ type: 'error', text: getApiErrorMessage(err, 'Không thể tạo học bổng.') });
    } finally {
      setSavingScholarship(false);
    }
  };

  const handleGrantScholarship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantForm.scholarshipId || !grantForm.studentId) return;
    setSavingScholarship(true);
    setMessage(null);
    try {
      const res = await affairsService.grantScholarship(grantForm.scholarshipId, {
        studentId: grantForm.studentId,
        decisionNo: grantForm.decisionNo.trim() || undefined,
      });
      setMessage({ type: 'success', text: res?.data?.message || 'Đã trao học bổng cho sinh viên!' });
      setGrantForm({ scholarshipId: '', studentId: '', decisionNo: '' });
      await fetchAffairsP2Data();
    } catch (err: any) {
      setMessage({ type: 'error', text: getApiErrorMessage(err, 'Không thể trao học bổng.') });
    } finally {
      setSavingScholarship(false);
    }
  };

  const handleCreateDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDiscipline.studentId) return;
    setSavingDiscipline(true);
    setMessage(null);
    try {
      const res = await affairsService.createDisciplineRecord({
        ...newDiscipline,
        decisionNumber: newDiscipline.decisionNumber.trim(),
        reason: newDiscipline.reason.trim(),
      });
      setMessage({ type: 'success', text: res?.data?.message || 'Đã ghi nhận quyết định kỷ luật!' });
      setNewDiscipline((prev) => ({ ...prev, decisionNumber: '', reason: '' }));
      await fetchAffairsP2Data();
    } catch (err: any) {
      setMessage({ type: 'error', text: getApiErrorMessage(err, 'Không thể lưu quyết định kỷ luật.') });
    } finally {
      setSavingDiscipline(false);
    }
  };

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSurveyTitle.trim()) return;
    setSavingSurvey(true);
    setMessage(null);
    try {
      const res = await affairsService.createEvaluationSurvey({
        academicYear: selectedAcademicYear || '2026-2027',
        semester: selectedSemester || 1,
        title: newSurveyTitle.trim(),
        questions: [
          { id: 'q1', text: 'Nội dung giảng dạy & chuẩn bị bài giảng', maxScore: 5 },
          { id: 'q2', text: 'Phương pháp truyền đạt & tương tác lớp học', maxScore: 5 },
          { id: 'q3', text: 'Thái độ, giờ giấc & công bằng đánh giá', maxScore: 5 },
        ],
      });
      setMessage({ type: 'success', text: res?.data?.message || 'Đã mở đợt khảo sát giảng viên!' });
      setNewSurveyTitle('');
      await fetchAffairsP2Data();
    } catch (err: any) {
      setMessage({ type: 'error', text: getApiErrorMessage(err, 'Không thể tạo đợt khảo sát.') });
    } finally {
      setSavingSurvey(false);
    }
  };

  const handleSubmitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalSubmitForm.surveyId || !evalSubmitForm.classId) return;
    setSubmittingEval(true);
    setMessage(null);
    try {
      const res = await affairsService.submitTeacherEvaluation({
        surveyId: evalSubmitForm.surveyId,
        classId: evalSubmitForm.classId,
        ratings: [
          { questionId: 'q1', score: evalSubmitForm.score1 },
          { questionId: 'q2', score: evalSubmitForm.score2 },
          { questionId: 'q3', score: evalSubmitForm.score3 },
        ],
        comment: evalSubmitForm.comment.trim() || undefined,
      });
      setMessage({ type: 'success', text: res?.data?.message || 'Cảm ơn bạn đã gửi đánh giá giảng viên!' });
      setEvalSubmitForm((prev) => ({ ...prev, comment: '' }));
    } catch (err: any) {
      setMessage({ type: 'error', text: getApiErrorMessage(err, 'Không thể gửi đánh giá giảng viên.') });
    } finally {
      setSubmittingEval(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Phân Hệ Công Tác Sinh Viên (Student Affairs)</h2>
          <p className="text-sm text-gray-500 mt-1">
            Dịch vụ Một Cửa (Giấy xác nhận SV, hoãn NVQS, bảng điểm) và Đánh giá điểm rèn luyện 3 cấp.
          </p>
        </div>

        {isStudent && (
          <button
            onClick={() => setShowRequestModal(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            <Send className="w-4 h-4" /> Gửi Yêu Cầu Một Cửa
          </button>
        )}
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          onClick={() => setActiveSubTab('requests')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'requests'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Dịch Vụ Một Cửa ({requests.length})
        </button>

        <button
          onClick={() => setActiveSubTab('training_points')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'training_points'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Điểm Rèn Luyện
        </button>

        <button
          onClick={() => setActiveSubTab('standing')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'standing'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Cảnh Báo & Tốt Nghiệp
        </button>

        <button
          onClick={() => setActiveSubTab('scholarships')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'scholarships'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Học Bổng ({scholarships.length})
        </button>

        <button
          onClick={() => setActiveSubTab('discipline')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'discipline'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Kỷ Luật ({disciplineRecords.length})
        </button>

        <button
          onClick={() => setActiveSubTab('evaluations')}
          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'evaluations'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Đánh Giá GV ({surveys.length})
        </button>
      </div>

      {/* Subtab 1: Requests */}
      {activeSubTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                  <th className="py-3.5 px-4">Loại Yêu Cầu</th>
                  <th className="py-3.5 px-4">Sinh Viên</th>
                  <th className="py-3.5 px-4">Nội Dung Ghi Chú</th>
                  <th className="py-3.5 px-4">Ngày Gửi</th>
                  <th className="py-3.5 px-4">Trạng Thái</th>
                  <th className="py-3.5 px-4 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loadingRequests ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-gray-400">
                      Đang tải danh sách yêu cầu dịch vụ Một Cửa...
                    </td>
                  </tr>
                ) : requests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-gray-400">
                      Chưa có yêu cầu Một Cửa nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  requests.map((r) => {
                    const stName = r.student?.user?.profile?.fullName || r.studentName || 'Sinh viên';
                    const stCode = r.student?.studentCode || r.studentCode || '—';
                    return (
                      <tr key={r.id} className="hover:bg-gray-50/50 transition">
                        <td className="py-3.5 px-4 font-bold text-gray-900">
                          {r.requestType === 'CERTIFICATE'
                            ? 'Giấy xác nhận SV'
                            : r.requestType === 'MILITARY_DEFERRAL'
                            ? 'Tạm hoãn NVQS'
                            : r.requestType === 'TRANSCRIPT'
                            ? 'Cấp Bảng Điểm'
                            : r.requestType === 'LEAVE_OF_ABSENCE'
                            ? 'Nghỉ học tạm thời'
                            : r.requestType === 'RESERVATION'
                            ? 'Bảo lưu kết quả'
                            : r.requestType === 'CLASS_LEAVE'
                            ? 'Nghỉ phép buổi học'
                            : 'Yêu cầu khác'}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-gray-900">{stName}</div>
                          <div className="text-xs text-gray-400 font-mono">{stCode}</div>
                        </td>
                        <td className="py-3.5 px-4 text-gray-600 max-w-xs">
                          <div className="truncate">{r.note}</div>
                          {r.feedback && (
                            <div className="text-xs text-blue-600 mt-0.5 truncate">Phản hồi: {r.feedback}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-gray-500 text-xs">
                          {r.createdAt ? new Date(r.createdAt).toLocaleDateString('vi-VN') : '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              r.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {r.status === 'APPROVED'
                              ? 'Đã Phê Duyệt'
                              : r.status === 'REJECTED'
                              ? 'Từ Chối'
                              : 'Đang Xử Lý'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {(isAdmin || isAdvisor) && r.status === 'PENDING' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenReviewModal(r, 'APPROVED')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                              >
                                Duyệt
                              </button>
                              <button
                                onClick={() => handleOpenReviewModal(r, 'REJECTED')}
                                className="bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-rose-200 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : r.resultAttachmentUrl || r.resultFileUrl ? (
                            <a
                              href={r.resultAttachmentUrl || r.resultFileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-blue-600 hover:underline"
                            >
                              Tải kết quả
                            </a>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subtab 2: Training Points */}
      {activeSubTab === 'training_points' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
            {!isStudent ? (
              <div className="w-full sm:w-80">
                <SearchableSelect
                  options={studentsLookup.map((st) => ({
                    value: st.id,
                    label: `${st.studentCode || st.code || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                  }))}
                  value={selectedStudentId}
                  onChange={(val) => {
                    setSelectedStudentId(val);
                    fetchTrainingPoints(val);
                  }}
                  placeholder="-- Chọn Sinh Viên Xem Điểm RL --"
                  searchPlaceholder="Gõ MSSV hoặc tên..."
                />
              </div>
            ) : (
              <span className="text-sm font-semibold text-gray-700">
                Quy trình: Sinh viên tự chấm (SELF) → Lớp (CLASS) → Cố vấn học tập chốt (ADVISOR)
              </span>
            )}

            <button
              onClick={() => {
                setPointForm({
                  score: 80,
                  level: isStudent ? 'SELF' : isTeacher ? 'ADVISOR' : 'CLASS',
                  note: '',
                });
                setShowPointModal(true);
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer self-start sm:self-auto"
            >
              {isStudent ? 'Tự Chấm Điểm Rèn Luyện' : isTeacher ? 'Cố Vấn Chấm Điểm' : 'Chấm / Duyệt Điểm RL'}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                    <th className="py-3.5 px-4">Sinh Viên</th>
                    <th className="py-3.5 px-4">Năm Học / Kỳ</th>
                    <th className="py-3.5 px-4">SV Tự Chấm</th>
                    <th className="py-3.5 px-4">Lớp</th>
                    <th className="py-3.5 px-4">Cố Vấn Chốt</th>
                    <th className="py-3.5 px-4">Xếp Loại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadingPoints ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-500">
                        Đang tải lịch sử điểm rèn luyện...
                      </td>
                    </tr>
                  ) : trainingPoints.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Chưa có dữ liệu đánh giá điểm rèn luyện.
                      </td>
                    </tr>
                  ) : (
                    trainingPoints.map((tp, idx) => (
                      <tr key={tp.id || idx} className="hover:bg-gray-50/50 transition">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-gray-900">
                            {tp.student?.user?.profile?.fullName || tp.studentName || user?.profile?.fullName || 'Sinh viên'}
                          </div>
                          <div className="text-xs text-gray-400 font-mono">
                            {tp.student?.studentCode || tp.studentCode || user?.student?.studentCode || '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-gray-600 font-medium">
                          {tp.academicYear} - Kỳ {tp.semester}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-gray-700">{tp.selfScore ?? '—'} đ</td>
                        <td className="py-3.5 px-4 font-bold text-gray-700">{tp.classScore ?? '—'} đ</td>
                        <td className="py-3.5 px-4 font-extrabold text-blue-600">
                          {tp.ctsvScore ?? tp.advisorScore ?? '—'} đ
                          {tp.ctsvScore !== undefined && tp.ctsvScore !== null && (
                            <span className="ml-1 text-[10px] text-emerald-700 font-semibold">(CTSV chốt)</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                            {tp.finalClassification || tp.classification || 'Chờ duyệt'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Gửi yêu cầu Một Cửa */}
      {showRequestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Gửi Đơn Dịch Vụ Một Cửa</h3>
              <button onClick={() => setShowRequestModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRequestSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Loại giấy tờ / Thủ tục</label>
                <select
                  value={requestForm.requestType}
                  onChange={(e: any) => setRequestForm({ ...requestForm, requestType: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                >
                  <option value="CERTIFICATE">Giấy xác nhận sinh viên</option>
                  <option value="MILITARY_DEFERRAL">Giấy tạm hoãn nghĩa vụ quân sự (NVQS)</option>
                  <option value="TRANSCRIPT">Cấp bảng điểm học tập tích lũy</option>
                  <option value="LEAVE_OF_ABSENCE">Xin nghỉ học tạm thời</option>
                  <option value="RESERVATION">Xin bảo lưu kết quả học tập</option>
                  <option value="CLASS_LEAVE">Xin nghỉ phép buổi học</option>
                  <option value="OTHER">Thủ tục khác</option>
                </select>
              </div>

              {isStudent && requestForm.requestType === 'CLASS_LEAVE' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Chọn buổi học xin nghỉ phép
                  </label>
                  <select
                    value={requestForm.scheduleId || ''}
                    onChange={(e) =>
                      setRequestForm({ ...requestForm, scheduleId: e.target.value || undefined })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs"
                  >
                    <option value="">-- Chọn buổi học trong TKB --</option>
                    {mySchedules.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.classInfo?.code || s.class?.code || 'Lớp'} • {s.date?.split('T')[0]} ({s.shift})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ghi chú cụ thể *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Vd: Xin giấy xác nhận sinh viên để nộp bổ sung hồ sơ..."
                  value={requestForm.note}
                  onChange={(e) => setRequestForm({ ...requestForm, note: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingRequest}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {submittingRequest ? 'Đang gửi...' : 'Gửi Yêu Cầu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Chấm điểm rèn luyện */}
      {showPointModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Chấm Điểm Rèn Luyện</h3>
              <button onClick={() => setShowPointModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePointSubmit} className="py-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Năm học *</label>
                  <input
                    required
                    type="text"
                    value={pointAcademicYear}
                    onChange={(e) => setPointAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Học kỳ *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={3}
                    value={pointSemester}
                    onChange={(e) => setPointSemester(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              {!isStudent && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Cấp chấm điểm (Level)</label>
                  <select
                    value={pointForm.level}
                    onChange={(e: any) => setPointForm({ ...pointForm, level: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                  >
                    <option value="CLASS">CLASS - Ban cán sự lớp họp xét</option>
                    <option value="ADVISOR">ADVISOR - Cố vấn học tập phê duyệt</option>
                    {isAdmin && (
                      <option value="CTSV_FINAL">CTSV_FINAL - Cấp Trường / CTSV Chốt</option>
                    )}
                    <option value="SELF">SELF - Sinh viên tự đánh giá</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Số điểm (0 - 100) *</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={pointForm.score}
                  onChange={(e) => setPointForm({ ...pointForm, score: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ghi chú minh chứng</label>
                <textarea
                  rows={2}
                  placeholder="Minh chứng hoạt động, ghi chú đánh giá..."
                  value={pointForm.note || ''}
                  onChange={(e) => setPointForm({ ...pointForm, note: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPointModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingPoint}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {submittingPoint ? 'Đang lưu...' : 'Lưu Điểm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subtab 3: Cảnh báo học vụ & Xét tốt nghiệp */}
      {activeSubTab === 'standing' && (
        <div className="space-y-4">
          {isStudent && gradAudit && (
            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-gray-900">Tiến Độ Điều Kiện Tốt Nghiệp</h3>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    gradAudit.isEligible
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {gradAudit.isEligible ? 'Đủ điều kiện xét tốt nghiệp' : 'Đang tích lũy điều kiện'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-gray-50 p-3.5 rounded-xl">
                <div>
                  <span className="text-gray-500 block">Tín chỉ tích lũy</span>
                  <strong className="text-sm text-blue-700">
                    {gradAudit.earnedCredits ?? 0} / {gradAudit.requiredCredits ?? '—'} TC
                  </strong>
                </div>
                <div>
                  <span className="text-gray-500 block">GPA tích lũy</span>
                  <strong className="text-sm text-gray-900">{gradAudit.cumulativeGpa ?? '—'}</strong>
                </div>
                <div>
                  <span className="text-gray-500 block">Môn bắt buộc còn thiếu</span>
                  <strong className="text-sm text-rose-600">
                    {Array.isArray(gradAudit.missingRequiredCourses)
                      ? gradAudit.missingRequiredCourses.length
                      : gradAudit.missingRequiredCount ?? 0}{' '}
                    môn
                  </strong>
                </div>
                <div>
                  <span className="text-gray-500 block">Công nợ học phí</span>
                  <strong className="text-sm text-gray-900">
                    {gradAudit.hasTuitionDebt ? 'Còn nợ' : 'Hoàn tất'}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-600">
                Xét cảnh báo học vụ cho kỳ hiện tại:{' '}
                <strong>
                  HK{selectedSemester} ({selectedAcademicYear})
                </strong>
              </div>
              <button
                type="button"
                disabled={evaluatingStanding}
                onClick={handleEvaluateStanding}
                className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {evaluatingStanding ? 'Đang xét...' : 'Chạy Xét Cảnh Báo Học Vụ'}
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingStanding ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải kết quả học vụ...</div>
            ) : standings.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Chưa có bản ghi đánh giá học vụ nào.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                      <th className="py-3 px-4">Sinh Viên</th>
                      <th className="py-3 px-4">Học Kỳ</th>
                      <th className="py-3 px-4">GPA Kỳ / Tích Lũy</th>
                      <th className="py-3 px-4">Mức Học Vụ</th>
                      <th className="py-3 px-4">Ghi Chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {standings.map((st: any) => (
                      <tr key={st.id} className="hover:bg-gray-50/50">
                        <td className="py-3 px-4 font-semibold text-gray-900">
                          {st.student?.user?.profile?.fullName || st.student?.studentCode || 'Sinh viên'}
                        </td>
                        <td className="py-3 px-4">
                          HK{st.semester} ({st.academicYear})
                        </td>
                        <td className="py-3 px-4 font-bold">
                          {st.semesterGpa ?? '—'} / {st.cumulativeGpa ?? '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold ${
                              st.standing === 'GOOD'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {st.standing !== 'GOOD' && <AlertTriangle className="w-3 h-3" />}
                            {st.standing}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-gray-600">{st.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 4: Học Bổng */}
      {activeSubTab === 'scholarships' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {isAdmin && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateScholarship}
                className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-sm font-bold text-gray-900">Tạo Quỹ Học Bổng</h3>
                </div>
                <input
                  required
                  type="text"
                  placeholder="Mã học bổng (VD: HB_KKHT_HK1)"
                  value={newScholarship.code}
                  onChange={(e) => setNewScholarship({ ...newScholarship, code: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
                <input
                  required
                  type="text"
                  placeholder="Tên học bổng"
                  value={newScholarship.name}
                  onChange={(e) => setNewScholarship({ ...newScholarship, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    type="number"
                    min={100000}
                    step="100000"
                    placeholder="Mức tiền (VNĐ)"
                    value={newScholarship.amount}
                    onChange={(e) =>
                      setNewScholarship({ ...newScholarship, amount: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Chỉ tiêu"
                    value={newScholarship.quota}
                    onChange={(e) =>
                      setNewScholarship({ ...newScholarship, quota: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingScholarship}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Tạo Học Bổng
                </button>
              </form>

              <form
                onSubmit={handleGrantScholarship}
                className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3"
              >
                <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-2">
                  Trao Học Bổng Cho Sinh Viên
                </h3>
                <select
                  required
                  value={grantForm.scholarshipId}
                  onChange={(e) => setGrantForm({ ...grantForm, scholarshipId: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
                >
                  <option value="">-- Chọn quỹ học bổng --</option>
                  {scholarships.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.code} - {s.name}
                    </option>
                  ))}
                </select>
                <SearchableSelect
                  options={studentsLookup.map((st) => ({
                    value: st.id,
                    label: `${st.studentCode || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                  }))}
                  value={grantForm.studentId}
                  onChange={(val) => setGrantForm({ ...grantForm, studentId: val })}
                  placeholder="-- Chọn Sinh Viên --"
                />
                <input
                  type="text"
                  placeholder="Số quyết định (VD: QĐ-123/HB)"
                  value={grantForm.decisionNo}
                  onChange={(e) => setGrantForm({ ...grantForm, decisionNo: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
                <button
                  type="submit"
                  disabled={savingScholarship}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cấp Học Bổng
                </button>
              </form>
            </div>
          )}

          <div className={`${isAdmin ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden`}>
            {loadingScholarships ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải danh sách học bổng...</div>
            ) : scholarships.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">Chưa có đợt học bổng nào.</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {scholarships.map((sc: any) => (
                  <div key={sc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                          {sc.code}
                        </span>
                        <span className="font-bold text-sm text-gray-900">{sc.name}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        HK{sc.semester} ({sc.academicYear}) • Chỉ tiêu: {sc.quota ?? '—'} • GPA ≥{' '}
                        {sc.minGpa ?? '—'} • ĐRL ≥ {sc.minTrainingPt ?? '—'}
                      </p>
                    </div>
                    <div className="text-right">
                      <strong className="text-sm font-extrabold text-emerald-700">
                        {Number(sc.amount || 0).toLocaleString('vi-VN')} đ
                      </strong>
                      {Array.isArray(sc.recipients) && (
                        <div className="text-[11px] text-gray-500">
                          Đã trao: {sc.recipients.length} SV
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 5: Kỷ luật */}
      {activeSubTab === 'discipline' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {isAdmin && (
            <form
              onSubmit={handleCreateDiscipline}
              className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3 h-fit"
            >
              <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-bold text-gray-900">Lập Quyết Định Kỷ Luật</h3>
              </div>
              <SearchableSelect
                options={studentsLookup.map((st) => ({
                  value: st.id,
                  label: `${st.studentCode || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                }))}
                value={newDiscipline.studentId}
                onChange={(val) => setNewDiscipline({ ...newDiscipline, studentId: val })}
                placeholder="-- Chọn Sinh Viên --"
              />
              <select
                value={newDiscipline.level}
                onChange={(e: any) => setNewDiscipline({ ...newDiscipline, level: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
              >
                <option value="REPRIMAND">Khiển trách</option>
                <option value="WARNING">Cảnh cáo</option>
                <option value="SUSPENSION">Đình chỉ học tập có thời hạn</option>
                <option value="EXPULSION">Buộc thôi học</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="text"
                  placeholder="Số QĐ (VD: QĐ-09/KL)"
                  value={newDiscipline.decisionNumber}
                  onChange={(e) =>
                    setNewDiscipline({ ...newDiscipline, decisionNumber: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
                <input
                  required
                  type="date"
                  value={newDiscipline.effectiveDate}
                  onChange={(e) =>
                    setNewDiscipline({ ...newDiscipline, effectiveDate: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Lý do kỷ luật..."
                value={newDiscipline.reason}
                onChange={(e) => setNewDiscipline({ ...newDiscipline, reason: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
              <button
                type="submit"
                disabled={savingDiscipline}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Lưu Quyết Định
              </button>
            </form>
          )}

          <div className={`${isAdmin ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden`}>
            {loadingDiscipline ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải hồ sơ kỷ luật...</div>
            ) : disciplineRecords.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Không có ghi nhận kỷ luật nào.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {disciplineRecords.map((rec: any) => (
                  <div key={rec.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded">
                          {rec.decisionNumber}
                        </span>
                        <strong className="text-sm text-gray-900">
                          {rec.student?.user?.profile?.fullName || rec.student?.studentCode || 'Sinh viên'}
                        </strong>
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                          {rec.level}
                        </span>
                      </div>
                      <p className="text-gray-600 mt-1">{rec.reason}</p>
                    </div>
                    <span className="text-gray-400">
                      Hiệu lực: {rec.effectiveDate ? String(rec.effectiveDate).split('T')[0] : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 6: Đánh giá giảng viên */}
      {activeSubTab === 'evaluations' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {isAdmin && (
            <form
              onSubmit={handleCreateSurvey}
              className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3 h-fit"
            >
              <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                <Star className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-gray-900">Mở Đợt Khảo Sát Giảng Viên</h3>
              </div>
              <input
                required
                type="text"
                placeholder={`Khảo sát chất lượng giảng dạy HK${selectedSemester} (${selectedAcademicYear})`}
                value={newSurveyTitle}
                onChange={(e) => setNewSurveyTitle(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
              <button
                type="submit"
                disabled={savingSurvey}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Phát Hành Đợt Khảo Sát
              </button>
            </form>
          )}

          {isStudent && (
            <form
              onSubmit={handleSubmitEvaluation}
              className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3 h-fit"
            >
              <div className="flex items-center gap-2 border-b border-gray-100 pb-2">
                <Star className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-gray-900">Gửi Đánh Giá Môn Học</h3>
              </div>
              <select
                required
                value={evalSubmitForm.surveyId}
                onChange={(e) => setEvalSubmitForm({ ...evalSubmitForm, surveyId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
              >
                <option value="">-- Chọn đợt khảo sát --</option>
                {surveys.map((sv: any) => (
                  <option key={sv.id} value={sv.id}>
                    {sv.title}
                  </option>
                ))}
              </select>
              <select
                required
                value={evalSubmitForm.classId}
                onChange={(e) => setEvalSubmitForm({ ...evalSubmitForm, classId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white"
              >
                <option value="">-- Chọn lớp học phần --</option>
                {Array.from(
                  new Map(
                    mySchedules.map((s: any) => [
                      s.classId || s.classInfo?.id,
                      {
                        id: s.classId || s.classInfo?.id,
                        code: s.classInfo?.code || s.class?.code || 'Lớp HP',
                        name: s.classInfo?.course?.name || '',
                      },
                    ])
                  ).values()
                ).map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.code} {c.name ? `- ${c.name}` : ''}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-[11px] text-gray-600">Nội dung (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={evalSubmitForm.score1}
                    onChange={(e) =>
                      setEvalSubmitForm({ ...evalSubmitForm, score1: Number(e.target.value) })
                    }
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-gray-600">Truyền đạt (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={evalSubmitForm.score2}
                    onChange={(e) =>
                      setEvalSubmitForm({ ...evalSubmitForm, score2: Number(e.target.value) })
                    }
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-gray-600">Thái độ (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={evalSubmitForm.score3}
                    onChange={(e) =>
                      setEvalSubmitForm({ ...evalSubmitForm, score3: Number(e.target.value) })
                    }
                    className="w-full px-2 py-1.5 border border-gray-200 rounded-lg"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                placeholder="Góp ý ẩn danh gửi giảng viên & nhà trường..."
                value={evalSubmitForm.comment}
                onChange={(e) => setEvalSubmitForm({ ...evalSubmitForm, comment: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
              <button
                type="submit"
                disabled={submittingEval}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submittingEval ? 'Đang gửi...' : 'Gửi Đánh Giá'}
              </button>
            </form>
          )}

          <div
            className={`${
              isAdmin || isStudent ? 'lg:col-span-2' : 'lg:col-span-3'
            } bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden`}
          >
            {loadingSurveys ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải khảo sát...</div>
            ) : surveys.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Chưa có đợt khảo sát giảng viên nào.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {surveys.map((sv: any) => (
                  <div key={sv.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <h4 className="font-bold text-sm text-gray-900">{sv.title}</h4>
                      <p className="text-gray-500 mt-0.5">
                        HK{sv.semester} ({sv.academicYear}) • {sv.questions?.length || 3} tiêu chí
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      Đang mở
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Phê duyệt / Từ chối Đơn Một Cửa (Admin / Advisor) */}
      {reviewReqTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                {reviewReqStatus === 'APPROVED' ? 'Phê Duyệt Yêu Cầu Một Cửa' : 'Từ Chối Yêu Cầu'}
              </h3>
              <button
                onClick={() => setReviewReqTarget(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReviewRequest} className="py-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Phản hồi / Lý do</label>
                <textarea
                  rows={2}
                  value={reviewReqFeedback}
                  onChange={(e) => setReviewReqFeedback(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              {isAdmin && reviewReqStatus === 'APPROVED' && (
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Đính kèm Tệp / Giấy Xác Nhận Kết Quả (tùy chọn)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-semibold cursor-pointer hover:bg-blue-100">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingResultFile ? 'Đang tải lên...' : 'Chọn tệp kết quả'}</span>
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploadingResultFile}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadResultFile(f);
                      }}
                    />
                  </label>
                  {reviewReqFileUrl && (
                    <div className="mt-1.5 text-[11px] text-emerald-700 truncate">
                      Tệp đã đính kèm: {reviewReqFileUrl}
                    </div>
                  )}
                </div>
              )}

              {isAdmin &&
                reviewReqStatus === 'APPROVED' &&
                (reviewReqTarget.requestType === 'LEAVE_OF_ABSENCE' ||
                  reviewReqTarget.requestType === 'RESERVATION') && (
                  <label className="flex items-center gap-2 bg-amber-50 border border-amber-200 p-2.5 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reviewSyncStatus}
                      onChange={(e) => setReviewSyncStatus(e.target.checked)}
                      className="rounded border-amber-300"
                    />
                    <span className="font-semibold text-amber-900">
                      Đồng bộ trạng thái sinh viên (Bảo lưu / Thôi học)
                    </span>
                  </label>
                )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewReqTarget(null)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submittingReqReview || uploadingResultFile}
                  className={`px-4 py-2 rounded-xl font-semibold text-white cursor-pointer disabled:opacity-50 ${
                    reviewReqStatus === 'APPROVED'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submittingReqReview
                    ? 'Đang lưu...'
                    : reviewReqStatus === 'APPROVED'
                    ? 'Xác Nhận Duyệt'
                    : 'Xác Nhận Từ Chối'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
