import React, { useState, useEffect, useCallback } from 'react';
import {
  affairsService,
  type StudentRequestData,
  type TrainingPointData,
} from '../../../services/affairs.service';
import { studentService } from '../../../services/student.service';
import { advisorService } from '../../../services/advisor.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  CheckCircle,
  AlertCircle,
  X,
  Send,
} from 'lucide-react';

export default function StudentAffairsTab({ user }: { user: any }) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';
  const [isAdvisor, setIsAdvisor] = useState(false);

  const [activeSubTab, setActiveSubTab] = useState<'requests' | 'training_points'>('requests');

  // Requests from API
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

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

  const handleUpdateRequestStatus = async (reqId: string, status: 'APPROVED' | 'REJECTED') => {
    setMessage(null);
    let feedback = 'Đã phê duyệt yêu cầu.';
    if (status === 'REJECTED') {
      const input = window.prompt('Nhập lý do từ chối yêu cầu (nếu có):');
      if (input === null) return;
      feedback = input.trim() || 'Yêu cầu chưa đạt điều kiện.';
    }
    try {
      const res = await affairsService.updateRequestStatus(reqId, { status, feedback });
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          (status === 'APPROVED' ? 'Đã phê duyệt yêu cầu thành công!' : 'Đã từ chối yêu cầu.'),
      });
      await fetchRequests();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể cập nhật trạng thái yêu cầu.'),
      });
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
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'requests'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Dịch Vụ Một Cửa ({requests.length})
        </button>

        <button
          onClick={() => setActiveSubTab('training_points')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'training_points'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Đánh Giá Điểm Rèn Luyện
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
                                onClick={() => handleUpdateRequestStatus(r.id, 'APPROVED')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
                              >
                                Duyệt
                              </button>
                              <button
                                onClick={() => handleUpdateRequestStatus(r.id, 'REJECTED')}
                                className="bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-rose-200 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : r.resultFileUrl ? (
                            <a
                              href={r.resultFileUrl}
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
                        <td className="py-3.5 px-4 font-extrabold text-blue-600">{tp.advisorScore ?? '—'} đ</td>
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
                  <option value="OTHER">Thủ tục khác</option>
                </select>
              </div>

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
    </div>
  );
}
