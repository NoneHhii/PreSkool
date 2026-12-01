import React, { useState, useEffect, useCallback } from 'react';
import {
  registrationService,
  type RegistrationPeriod,
  type RegistrationPeriodData,
  type AvailableClassItem,
} from '../../../services/registration.service';
import {
  academicService,
  type Class,
  type HomeroomClass,
} from '../../../services/academic.service';
import { studentService } from '../../../services/student.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  Layers,
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  ShieldAlert,
  BookOpen,
  Lock,
  Unlock,
  Search,
} from 'lucide-react';

interface RegistrationTabProps {
  user: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function RegistrationTab({ user, onNavigateTab }: RegistrationTabProps) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';

  const [activeSubTab, setActiveSubTab] = useState<'student_enroll' | 'periods' | 'auto_batch' | 'override'>(
    isAdmin ? 'periods' : 'student_enroll'
  );

  const [periods, setPeriods] = useState<RegistrationPeriod[]>([]);
  const [activePeriod, setActivePeriod] = useState<RegistrationPeriod | null>(null);
  const [currentEnrolledCredits, setCurrentEnrolledCredits] = useState<number>(0);
  const [tuitionDebtBlocked, setTuitionDebtBlocked] = useState<boolean>(false);
  const [blockReason, setBlockReason] = useState<string | null>(null);
  const [classList, setClassList] = useState<AvailableClassItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [loadingPeriods, setLoadingPeriods] = useState(false);
  const [enrollingClassId, setEnrollingClassId] = useState<string | null>(null);

  // Admin lookups for auto_batch & override
  const [homerooms, setHomerooms] = useState<HomeroomClass[]>([]);
  const [allClasses, setAllClasses] = useState<Class[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);

  // Period Modal
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [creatingPeriod, setCreatingPeriod] = useState(false);
  const [periodForm, setPeriodForm] = useState<RegistrationPeriodData>({
    name: '',
    academicYear: '2026-2027',
    semester: 1,
    startTime: new Date().toISOString().split('T')[0],
    endTime: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    minCredits: 12,
    maxCredits: 24,
  });

  // Auto batch form
  const [batchHomeroomId, setBatchHomeroomId] = useState('');
  const [batchClassIds, setBatchClassIds] = useState<string[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchReport, setBatchReport] = useState<{
    enrolledCount: number;
    skippedCount: number;
    skippedDetails?: Array<{ studentCode?: string; classCode?: string; reason?: string }>;
  } | null>(null);

  // Manual override form
  const [overrideForm, setOverrideForm] = useState({
    studentId: '',
    classId: '',
    reason: '',
  });
  const [overrideLoading, setOverrideLoading] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchPeriods = useCallback(async () => {
    setLoadingPeriods(true);
    try {
      const res = await registrationService.getPeriods();
      const raw = res?.data?.data ?? res?.data;
      setPeriods(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách đợt đăng ký tín chỉ.'),
      });
    } finally {
      setLoadingPeriods(false);
    }
  }, []);

  const fetchAvailableClasses = useCallback(async (search?: string) => {
    setLoadingClasses(true);
    try {
      const res = await registrationService.getAvailableClasses(
        search?.trim() ? { search: search.trim() } : undefined
      );
      const payload = res?.data?.data ?? (res?.data as any);
      if (payload) {
        setActivePeriod(payload.activePeriod ?? null);
        setCurrentEnrolledCredits(Number(payload.currentEnrolledCredits ?? 0));
        setTuitionDebtBlocked(Boolean(payload.tuitionDebtBlocked));
        setBlockReason(payload.blockReason ?? null);
        setClassList(Array.isArray(payload.classes) ? payload.classes : []);
      } else {
        setClassList([]);
      }
    } catch (err: any) {
      setClassList([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách lớp học phần mở đăng ký.'),
      });
    } finally {
      setLoadingClasses(false);
    }
  }, []);

  const fetchAdminLookups = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [hrRes, clsRes, stRes] = await Promise.all([
        academicService.getHomerooms().catch(() => ({ data: [] })),
        academicService.getClasses().catch(() => ({ data: [] })),
        studentService.getStudents({ limit: 500 }).catch(() => null),
      ]);
      setHomerooms(hrRes.data || []);
      setAllClasses(clsRes.data || []);
      const stPayload = stRes?.data?.data?.students ?? stRes?.data?.students ?? stRes?.data?.data ?? stRes?.data;
      setAllStudents(Array.isArray(stPayload) ? stPayload : []);
    } catch {
      // ignore non-fatal lookup warnings
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isTeacher) return;
    fetchPeriods();
    fetchAvailableClasses();
    fetchAdminLookups();
  }, [isTeacher, fetchPeriods, fetchAvailableClasses, fetchAdminLookups]);

  if (isTeacher) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-sm text-center max-w-xl mx-auto my-12">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <BookOpen className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Phân Hệ Dành Cho Sinh Viên & Quản Trị Viên</h3>
        <p className="text-gray-500 text-sm mb-4 leading-relaxed">
          Giảng viên không cần đăng ký môn học. Vui lòng chuyển sang phân hệ{' '}
          <strong className="text-gray-700">Lịch Giảng Dạy (Schedule)</strong> hoặc{' '}
          <strong className="text-gray-700">Điểm Danh (Attendance)</strong> để quản lý hoạt động giảng dạy.
        </p>
      </div>
    );
  }

  const handleEnroll = async (classItem: AvailableClassItem) => {
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.selfEnroll(classItem.id);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đăng ký lớp ${classItem.code} thành công!`,
      });
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể đăng ký lớp ${classItem.code}.`),
      });
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handleUnenroll = async (classItem: AvailableClassItem) => {
    setEnrollingClassId(classItem.id);
    setMessage(null);
    try {
      const res = await registrationService.selfUnenroll(classItem.id);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã hủy đăng ký lớp ${classItem.code} thành công!`,
      });
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể hủy môn ${classItem.code}.`),
      });
    } finally {
      setEnrollingClassId(null);
    }
  };

  const handlePeriodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingPeriod(true);
    setMessage(null);
    try {
      const res = await registrationService.createPeriod(periodForm);
      setMessage({
        type: 'success',
        text: res.data?.message || 'Đã tạo đợt đăng ký tín chỉ mới!',
      });
      setShowPeriodModal(false);
      await fetchPeriods();
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tạo đợt đăng ký mới.'),
      });
    } finally {
      setCreatingPeriod(false);
    }
  };

  const handleTogglePeriodStatus = async (period: RegistrationPeriod) => {
    const nextStatus = period.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    setMessage(null);
    try {
      const res = await registrationService.updatePeriodStatus(period.id, nextStatus);
      setMessage({
        type: 'success',
        text: res.data?.message || `Đã cập nhật trạng thái đợt sang ${nextStatus}.`,
      });
      await fetchPeriods();
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể đổi trạng thái đợt đăng ký.'),
      });
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchHomeroomId || batchClassIds.length === 0) {
      setMessage({ type: 'error', text: 'Vui lòng chọn Lớp sinh hoạt và ít nhất 1 Lớp học phần.' });
      return;
    }
    setBatchLoading(true);
    setMessage(null);
    setBatchReport(null);
    try {
      const res = await registrationService.autoEnrollBatch({
        homeroomClassId: batchHomeroomId,
        classIds: batchClassIds,
      });
      const report = res.data?.data ?? res.data;
      setBatchReport(report || null);
      setMessage({
        type: 'success',
        text: res.data?.message || 'Đã hoàn tất ghi danh tự động cho lớp sinh hoạt!',
      });
      setBatchClassIds([]);
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể chạy ghi danh tự động theo lô.'),
      });
    } finally {
      setBatchLoading(false);
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideForm.studentId || !overrideForm.classId) {
      setMessage({ type: 'error', text: 'Vui lòng chọn sinh viên và lớp học phần.' });
      return;
    }
    setOverrideLoading(true);
    setMessage(null);
    try {
      const res = await registrationService.manualOverride(overrideForm);
      setMessage({
        type: 'success',
        text: res.data?.message || 'Admin đã ghi danh cưỡng chế thành công!',
      });
      setOverrideForm({ studentId: '', classId: '', reason: '' });
      await fetchAvailableClasses(searchTerm);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể ghi danh can thiệp.'),
      });
    } finally {
      setOverrideLoading(false);
    }
  };

  const approvedClasses = allClasses.filter(
    (c) => !c.assignmentStatus || c.assignmentStatus === 'APPROVED'
  );

  const toggleBatchClass = (classId: string) => {
    setBatchClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const getTeacherName = (item: AvailableClassItem) =>
    item.teacher?.fullName ||
    item.teacher?.user?.profile?.fullName ||
    'Chưa phân công';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Phân Hệ Đăng Ký Tín Chỉ (Course Registration)</h2>
          <p className="text-sm text-gray-500 mt-1">
            Đợt mở tín chỉ, sinh viên tự đăng ký / hủy môn, xếp lớp tự động theo lô và ghi danh can thiệp của Admin.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => setShowPeriodModal(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tạo Đợt Đăng Ký Mới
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
          onClick={() => setActiveSubTab('student_enroll')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'student_enroll'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          {isAdmin ? 'Xem Trước Lớp Mở Đăng Ký' : 'Đăng Ký Môn Học'}
        </button>

        <button
          onClick={() => setActiveSubTab('periods')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'periods'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          Đợt Mở Tín Chỉ ({periods.length})
        </button>

        {isAdmin && (
          <>
            <button
              onClick={() => setActiveSubTab('auto_batch')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'auto_batch'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Ghi Danh Tự Động Theo Lô
            </button>

            <button
              onClick={() => setActiveSubTab('override')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'override'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Can Thiệp Đăng Ký Hộ (Admin)
            </button>
          </>
        )}
      </div>

      {/* Subtab 1: Available classes */}
      {activeSubTab === 'student_enroll' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-5 rounded-2xl border border-blue-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                {activePeriod
                  ? `${activePeriod.name} • HK${activePeriod.semester} (${activePeriod.academicYear})`
                  : 'Chưa có đợt đăng ký đang mở'}
              </span>
              <div className="text-2xl font-extrabold text-blue-900 mt-0.5">
                {currentEnrolledCredits}{' '}
                <span className="text-sm font-normal text-blue-600">
                  {activePeriod
                    ? `/ ${activePeriod.maxCredits} tín chỉ tối đa (tối thiểu ${activePeriod.minCredits} TC)`
                    : 'tín chỉ đã đăng ký'}
                </span>
              </div>
              {activePeriod && (
                <p className="text-xs text-blue-700 mt-1">
                  Thời gian mở: {new Date(activePeriod.startTime).toLocaleDateString('vi-VN')} –{' '}
                  {new Date(activePeriod.endTime).toLocaleDateString('vi-VN')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab?.('finance')}
                className="rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-bold text-blue-700 shadow-2xs hover:bg-blue-50 transition cursor-pointer"
              >
                Sang Nộp Học Phí
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('schedule')}
                className="rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-2xs hover:bg-indigo-50 transition cursor-pointer"
              >
                Xem Thời Khóa Biểu
              </button>
            </div>
          </div>

          {tuitionDebtBlocked && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{blockReason || 'Tài khoản đang bị tạm khóa đăng ký học phần do còn công nợ học phí.'}</span>
            </div>
          )}

          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchAvailableClasses(searchTerm);
              }}
              className="relative w-full sm:max-w-md"
            >
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm theo mã lớp, mã môn hoặc tên môn học..."
                className="w-full pl-10 pr-24 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
              >
                Tìm
              </button>
            </form>
            <div className="text-xs text-gray-500">
              Hiển thị <strong>{classList.length}</strong> lớp đã duyệt mở đăng ký
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingClasses ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải danh sách lớp mở đăng ký...</div>
            ) : classList.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Hiện chưa có lớp học phần nào mở đăng ký (lớp phải ở trạng thái Đã duyệt và nằm trong đợt đang mở).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                      <th className="py-3.5 px-4">Mã Lớp HP</th>
                      <th className="py-3.5 px-4">Môn Học / Giảng Viên</th>
                      <th className="py-3.5 px-4">Số TC</th>
                      <th className="py-3.5 px-4">Thời Khóa Biểu</th>
                      <th className="py-3.5 px-4">Sĩ Số</th>
                      <th className="py-3.5 px-4 text-right">Trạng Thái / Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {classList.map((item) => {
                      const isFull = item.enrolledCount >= item.maxCapacity;
                      const isBusy = enrollingClassId === item.id;
                      const isDisabled = !item.isEnrolled && (item.canEnroll === false || isFull || tuitionDebtBlocked);

                      return (
                        <tr key={item.id} className="hover:bg-gray-50/50 transition">
                          <td className="py-3.5 px-4 font-mono font-medium text-blue-600">{item.code}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-gray-900">
                              {item.course?.code ? `[${item.course.code}] ` : ''}
                              {item.course?.name || item.code}
                            </div>
                            <div className="text-xs text-gray-400">GV: {getTeacherName(item)}</div>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-gray-700">{item.course?.credits ?? 0}</td>
                          <td className="py-3.5 px-4 text-gray-600 text-xs">
                            {item.scheduleSummary ||
                              (item.schedules && item.schedules.length > 0
                                ? item.schedules.map((s) => `${s.shift} (${s.room})`).join('; ')
                                : 'Chưa xếp lịch cụ thể')}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                isFull ? 'bg-rose-100 text-rose-700' : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {item.enrolledCount} / {item.maxCapacity}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {isAdmin ? (
                              <span className="text-xs text-gray-400 italic">Chỉ SV tự đăng ký</span>
                            ) : item.isEnrolled ? (
                              <button
                                disabled={isBusy}
                                onClick={() => handleUnenroll(item)}
                                className="bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg text-xs font-semibold transition border border-rose-200 disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? 'Đang xử lý...' : 'Hủy Môn'}
                              </button>
                            ) : (
                              <div className="flex flex-col items-end gap-1">
                                <button
                                  disabled={isDisabled || isBusy}
                                  onClick={() => handleEnroll(item)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                    isDisabled || isBusy
                                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                                  }`}
                                >
                                  {isBusy ? 'Đang xử lý...' : isFull ? 'Đã Hết Chỗ' : 'Đăng Ký'}
                                </button>
                                {item.disabledReason && !item.isEnrolled && (
                                  <span className="text-[11px] text-rose-600 max-w-[220px] text-right">
                                    {item.disabledReason}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtab 2: Periods View */}
      {activeSubTab === 'periods' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loadingPeriods ? (
            <div className="col-span-full bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-500">
              Đang tải danh sách đợt đăng ký...
            </div>
          ) : periods.length === 0 ? (
            <div className="col-span-full bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-400">
              Chưa có đợt đăng ký tín chỉ nào được tạo.
            </div>
          ) : (
            periods.map((p) => (
              <div key={p.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">{p.name}</h3>
                    <span className="text-xs text-gray-500 font-medium">
                      Năm học: {p.academicYear} • Học kỳ {p.semester}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                        p.status === 'OPEN'
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.status === 'UPCOMING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {p.status}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleTogglePeriodStatus(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        title={p.status === 'OPEN' ? 'Đóng đợt đăng ký' : 'Mở đợt đăng ký'}
                      >
                        {p.status === 'OPEN' ? (
                          <>
                            <Lock className="w-3.5 h-3.5 text-rose-600" />
                            <span>Đóng đợt</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Mở đợt</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-xs text-gray-600 space-y-1 bg-gray-50 p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Thời gian bắt đầu:</span>
                    <strong>{new Date(p.startTime).toLocaleDateString('vi-VN')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Thời gian kết thúc:</span>
                    <strong>{new Date(p.endTime).toLocaleDateString('vi-VN')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Giới hạn tín chỉ:</span>
                    <strong>
                      {p.minCredits} - {p.maxCredits} TC
                    </strong>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Subtab 3: Auto Enroll Batch (Admin) */}
      {activeSubTab === 'auto_batch' && isAdmin && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm max-w-2xl space-y-4">
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              Ghi Danh Tự Động Theo Lớp Sinh Hoạt (Auto-Enroll Batch)
            </h3>
            <p className="text-xs text-gray-500">
              Tự động đưa toàn bộ sinh viên của 1 Lớp Sinh Hoạt vào các Lớp Học Phần đã chọn.
            </p>
          </div>

          <form onSubmit={handleBatchSubmit} className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lớp Sinh Hoạt *</label>
              <SearchableSelect
                options={homerooms.map((h) => ({
                  value: h.id,
                  label: `${h.code} - ${h.name}`,
                  subLabel: h.cohort ? `Khóa ${h.cohort}` : undefined,
                }))}
                value={batchHomeroomId}
                onChange={setBatchHomeroomId}
                placeholder="-- Chọn Lớp Sinh Hoạt --"
                searchPlaceholder="Tìm theo mã hoặc tên lớp..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">
                Chọn các Lớp Học Phần ({batchClassIds.length} đã chọn) *
              </label>
              <div className="max-h-56 overflow-y-auto rounded-xl border border-gray-200 divide-y divide-gray-100">
                {approvedClasses.length === 0 ? (
                  <div className="p-4 text-xs text-gray-400 text-center">Chưa có lớp học phần nào.</div>
                ) : (
                  approvedClasses.map((cls) => (
                    <label
                      key={cls.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-gray-50 cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={batchClassIds.includes(cls.id)}
                          onChange={() => toggleBatchClass(cls.id)}
                          className="h-4 w-4 rounded border-gray-300 text-blue-600"
                        />
                        <span className="font-mono font-semibold text-blue-700">{cls.code}</span>
                        <span className="text-gray-700">{cls.course?.name || ''}</span>
                      </div>
                      <span className="text-gray-400">
                        HK{cls.semester} ({cls.academicYear})
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={batchLoading || !batchHomeroomId || batchClassIds.length === 0}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-sm cursor-pointer"
            >
              {batchLoading ? 'Đang xử lý...' : 'Tiến Hành Ghi Danh Tự Động'}
            </button>
          </form>

          {batchReport && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2 text-xs">
              <div className="flex gap-4 font-semibold">
                <span className="text-emerald-700">Thành công: {batchReport.enrolledCount ?? 0} lượt</span>
                <span className="text-amber-700">Bỏ qua: {batchReport.skippedCount ?? 0} lượt</span>
              </div>
              {Array.isArray(batchReport.skippedDetails) && batchReport.skippedDetails.length > 0 && (
                <div className="max-h-36 overflow-y-auto divide-y divide-gray-200 bg-white rounded-lg border border-gray-200">
                  {batchReport.skippedDetails.map((d, idx) => (
                    <div key={idx} className="px-3 py-1.5 flex justify-between gap-2">
                      <span className="font-mono font-semibold">
                        {d.studentCode} → {d.classCode}
                      </span>
                      <span className="text-rose-600">{d.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtab 4: Manual Override (Admin) */}
      {activeSubTab === 'override' && isAdmin && (
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm max-w-xl space-y-4">
          <div>
            <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              Can Thiệp Đăng Ký Hộ (Manual Override)
            </h3>
            <p className="text-xs text-gray-500">
              Đặc quyền quản trị viên: Ghi danh sinh viên vào lớp học phần, bỏ qua giới hạn sĩ số và thời gian đợt.
            </p>
          </div>

          <form onSubmit={handleOverrideSubmit} className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Sinh Viên *</label>
              <SearchableSelect
                options={allStudents.map((st) => ({
                  value: st.id,
                  label: `${st.studentCode || st.code || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                  subLabel: st.user?.email || st.email || '',
                }))}
                value={overrideForm.studentId}
                onChange={(val) => setOverrideForm({ ...overrideForm, studentId: val })}
                placeholder="-- Chọn Sinh Viên --"
                searchPlaceholder="Gõ MSSV hoặc họ tên..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lớp Học Phần *</label>
              <SearchableSelect
                options={allClasses.map((cls) => ({
                  value: cls.id,
                  label: `${cls.code} - ${cls.course?.name || ''}`,
                  subLabel: `HK${cls.semester} (${cls.academicYear})`,
                }))}
                value={overrideForm.classId}
                onChange={(val) => setOverrideForm({ ...overrideForm, classId: val })}
                placeholder="-- Chọn Lớp Học Phần --"
                searchPlaceholder="Gõ mã lớp hoặc tên môn..."
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700">Lý do can thiệp (tuỳ chọn)</label>
              <input
                type="text"
                placeholder="Vd: Bổ sung theo đơn xin học ghép..."
                value={overrideForm.reason}
                onChange={(e) => setOverrideForm({ ...overrideForm, reason: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={overrideLoading || !overrideForm.studentId || !overrideForm.classId}
              className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-semibold text-sm shadow-sm cursor-pointer"
            >
              {overrideLoading ? 'Đang xử lý...' : 'Xác Nhận Can Thiệp Đăng Ký'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Tạo Đợt Đăng Ký Mới */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Tạo Đợt Đăng Ký Tín Chỉ</h3>
              <button onClick={() => setShowPeriodModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePeriodSubmit} className="py-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Tên đợt đăng ký</label>
                <input
                  required
                  type="text"
                  placeholder="Vd: Đợt 1 HK1 2026-2027"
                  value={periodForm.name}
                  onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Năm học</label>
                  <input
                    required
                    type="text"
                    value={periodForm.academicYear}
                    onChange={(e) => setPeriodForm({ ...periodForm, academicYear: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Học kỳ</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={3}
                    value={periodForm.semester}
                    onChange={(e) => setPeriodForm({ ...periodForm, semester: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Bắt đầu</label>
                  <input
                    required
                    type="date"
                    value={periodForm.startTime}
                    onChange={(e) => setPeriodForm({ ...periodForm, startTime: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Kết thúc</label>
                  <input
                    required
                    type="date"
                    value={periodForm.endTime}
                    onChange={(e) => setPeriodForm({ ...periodForm, endTime: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Min tín chỉ</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={periodForm.minCredits}
                    onChange={(e) => setPeriodForm({ ...periodForm, minCredits: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Max tín chỉ</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={periodForm.maxCredits}
                    onChange={(e) => setPeriodForm({ ...periodForm, maxCredits: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPeriodModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingPeriod}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {creatingPeriod ? 'Đang lưu...' : 'Lưu Đợt Đăng Ký'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
