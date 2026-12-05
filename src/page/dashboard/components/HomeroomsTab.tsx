import React, { useState, useEffect } from 'react';
import { academicService, type HomeroomClass, type Major } from '../../../services/academic.service';
import { GraduationCap, AlertCircle, CheckCircle, Zap, X, UserCheck, Users, Search, Check } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import DataTable, { type Column } from '../../../components/common/DataTable';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';

interface HomeroomsTabProps {
  user?: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function HomeroomsTab(_props: HomeroomsTabProps = {}) {
  const [homerooms, setHomerooms] = useState<HomeroomClass[]>([]);
  const [majors, setMajors] = useState<Major[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const [formData, setFormData] = useState({ code: '', name: '', majorId: '', cohort: '', advisorId: '' });
  const [submitLoading, setSubmitLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Assign Advisor Modal for a specific class
  const [selectedHomeroomForAdvisor, setSelectedHomeroomForAdvisor] = useState<HomeroomClass | null>(null);
  const [selectedAdvisorId, setSelectedAdvisorId] = useState<string>('');
  const [assignAdvisorLoading, setAssignAdvisorLoading] = useState(false);
  const [autoAssignAdvisorsLoading, setAutoAssignAdvisorsLoading] = useState(false);

  // Student Roster Modal
  const [selectedHomeroomForRoster, setSelectedHomeroomForRoster] = useState<HomeroomClass | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterStudents, setRosterStudents] = useState<any[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  useEffect(() => {
    if (!selectedHomeroomForRoster) {
      setRosterStudents([]);
      setRosterSearch('');
      return;
    }
    if (Array.isArray(selectedHomeroomForRoster.students) && selectedHomeroomForRoster.students.length > 0) {
      setRosterStudents(selectedHomeroomForRoster.students);
      return;
    }
    let cancelled = false;
    setRosterLoading(true);
    academicService
      .getStudents({ homeroomClassId: selectedHomeroomForRoster.id })
      .then((res) => {
        if (!cancelled) {
          const list = Array.isArray(res?.data) ? res.data : [];
          setRosterStudents(list);
        }
      })
      .catch(() => {
        if (!cancelled) setRosterStudents([]);
      })
      .finally(() => {
        if (!cancelled) setRosterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedHomeroomForRoster]);

  // Auto Assign Homerooms Modal
  const [showAutoAssign, setShowAutoAssign] = useState(false);
  const [autoAssignData, setAutoAssignData] = useState({
    majorId: '',
    cohort: '',
    numberOfClasses: 1,
    prefix: '',
    suffix: '',
    autoAssignAdvisors: true,
  });
  const [autoAssignLoading, setAutoAssignLoading] = useState(false);
  const [unassignedCount, setUnassignedCount] = useState<number | null>(null);
  const [unassignedStudentIds, setUnassignedStudentIds] = useState<string[]>([]);

  // Đổi bộ lọc/số lớp thì kết quả "kiểm tra SV chưa xếp lớp" cũ không còn hợp lệ.
  useEffect(() => {
    setUnassignedCount(null);
    setUnassignedStudentIds([]);
  }, [
    autoAssignData.cohort,
    autoAssignData.majorId,
    autoAssignData.prefix,
    autoAssignData.suffix,
    autoAssignData.numberOfClasses,
  ]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [homeroomsRes, majorsRes, teachersRes] = await Promise.all([
        academicService.getHomerooms(),
        academicService.getMajors(),
        academicService.getTeachers().catch(() => ({ data: [] })),
      ]);
      const homeroomsList = homeroomsRes.data || [];
      const majorsList = majorsRes.data || [];
      const teachersList = teachersRes.data || [];

      setHomerooms(homeroomsList);
      setMajors(majorsList);
      setTeachers(teachersList);

      if (teachersList.length > 0) {
        setFormData((prev) => ({
          ...prev,
          advisorId: prev.advisorId || teachersList[0].id,
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getAdvisorName = (homeroom: HomeroomClass) => {
    const adv =
      homeroom.advisor ||
      (homeroom.advisorId
        ? teachers.find(
            (t) => t.id === homeroom.advisorId || t.teacherId === homeroom.advisorId || t.userId === homeroom.advisorId
          )
        : null);
    if (!adv) return null;
    return (
      adv.user?.profile?.fullName ||
      adv.profile?.fullName ||
      adv.fullName ||
      adv.name ||
      adv.user?.username ||
      adv.username ||
      adv.user?.email ||
      adv.email ||
      adv.teacherCode ||
      'Cố vấn'
    );
  };

  const formatTeacherLabel = (t: any) => {
    const name =
      t.user?.profile?.fullName ||
      t.profile?.fullName ||
      t.fullName ||
      t.name ||
      t.user?.username ||
      t.username ||
      t.email ||
      'Giảng viên';
    const code = t.teacherCode ? ` [${t.teacherCode}]` : '';
    const deptName =
      typeof t.department === 'string'
        ? t.department
        : t.department?.name || t.department?.code || '';
    const dept = deptName ? ` - ${deptName}` : '';
    return `${name}${code}${dept}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitLoading(true);
    setMessage(null);
    try {
      await academicService.createHomeroom({
        ...formData,
        advisorId: formData.advisorId || undefined,
      });
      setMessage({ type: 'success', text: 'Tạo Lớp Hành Chính thành công!' });
      setFormData({ code: '', name: '', majorId: '', cohort: '', advisorId: '' });
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể tạo lớp hành chính' });
    } finally {
      setSubmitLoading(false);
    }
  };

  // Assign Advisor to a single homeroom class
  const handleAssignAdvisorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHomeroomForAdvisor || !selectedAdvisorId) return;

    setAssignAdvisorLoading(true);
    setMessage(null);

    try {
      await academicService.updateHomeroomAdvisor(
        selectedHomeroomForAdvisor.id,
        selectedAdvisorId
      );
      setMessage({
        type: 'success',
        text: `Đã phân công Cố vấn học tập cho lớp ${selectedHomeroomForAdvisor.code} thành công!`,
      });
      await fetchData();
      setSelectedHomeroomForAdvisor(null);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text:
          err?.response?.data?.message ||
          'Lỗi khi phân công Cố vấn học tập. Vui lòng thử lại.',
      });
    } finally {
      setAssignAdvisorLoading(false);
    }
  };

  // 1-Click Auto Assign Advisors to All Homeroom Classes
  const handleAutoAssignAdvisors = async () => {
    if (teachers.length === 0) {
      alert('Không có giảng viên nào trong hệ thống để phân bổ!');
      return;
    }

    setAutoAssignAdvisorsLoading(true);
    setMessage(null);

    try {
      await academicService.autoAssignAdvisorsToAllHomerooms();
      setMessage({
        type: 'success',
        text: 'Đã tự động phân bổ Cố vấn học tập cho toàn bộ các lớp hành chính thành công!',
      });
      await fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text:
          err?.response?.data?.message ||
          'Lỗi khi tự động phân bổ Cố vấn học tập.',
      });
    } finally {
      setAutoAssignAdvisorsLoading(false);
    }
  };

  const checkUnassigned = async () => {
    if (!autoAssignData.cohort || !autoAssignData.majorId) return;
    try {
      const res = await academicService.getUnassignedHomeroomStudents({
        cohort: autoAssignData.cohort,
        majorId: autoAssignData.majorId,
      });
      const students = res.data || [];
      setUnassignedCount(students.length);
      setUnassignedStudentIds(students.map((s) => s.id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleAutoAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unassignedCount === 0 || unassignedCount === null) {
      alert('Không có sinh viên hợp lệ để phân lớp!');
      return;
    }

    setAutoAssignLoading(true);
    setMessage(null);
    try {
      await academicService.autoAssignHomerooms({
        majorId: autoAssignData.majorId,
        cohort: autoAssignData.cohort,
        studentIds: unassignedStudentIds,
        numberOfClasses: autoAssignData.numberOfClasses,
        prefix: autoAssignData.prefix,
        suffix: autoAssignData.suffix || undefined,
      });

      // If autoAssignAdvisors is enabled, also trigger advisor assignment
      if (autoAssignData.autoAssignAdvisors && teachers.length > 0) {
        try {
          await academicService.autoAssignAdvisorsToAllHomerooms();
        } catch {
          // ignore error
        }
      }

      setMessage({
        type: 'success',
        text: `Tự động tạo lớp, phân phối sinh viên và gắn Cố vấn học tập thành công cho ${unassignedCount} tân sinh viên!`,
      });
      setShowAutoAssign(false);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể tự động phân lớp' });
    } finally {
      setAutoAssignLoading(false);
    }
  };

  const columns: Column<HomeroomClass>[] = [
    {
      key: 'code',
      header: 'Mã Lớp',
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-blue-600 hover:underline cursor-pointer">
          {row.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên Lớp Hành Chính',
      sortable: true,
      render: (row) => <span className="font-medium text-gray-900">{row.name}</span>,
    },
    {
      key: 'cohort',
      header: 'Khóa Học',
      sortable: true,
      render: (row) => (
        <span className="inline-flex items-center rounded bg-purple-50 px-2 py-0.5 text-xs font-bold text-purple-700">
          {row.cohort}
        </span>
      ),
    },
    {
      key: 'major',
      header: 'Ngành',
      render: (row) => <span className="text-gray-700">{row.major?.name || '-'}</span>,
    },
    {
      key: 'advisor',
      header: 'Cố Vấn Học Tập',
      render: (row) => {
        const advisorName = getAdvisorName(row);
        return (
          <div className="flex items-center gap-1.5">
            {advisorName ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 border border-blue-100">
                <UserCheck className="h-3 w-3 text-blue-600" />
                <span>{advisorName}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                <AlertCircle className="h-3 w-3 text-amber-500" />
                <span>Chưa gán</span>
              </span>
            )}
            <button
              onClick={() => {
                setSelectedHomeroomForAdvisor(row);
                setSelectedAdvisorId(row.advisorId || row.advisor?.id || '');
              }}
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline ml-1 cursor-pointer"
            >
              {advisorName ? 'Đổi' : '+ Gán'}
            </button>
          </div>
        );
      },
    },
    {
      key: 'students',
      header: 'Sĩ Số',
      sortable: true,
      render: (row) => (
        <button
          onClick={() => setSelectedHomeroomForRoster(row)}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
          title="Bấm để xem danh sách sinh viên lớp sinh hoạt"
        >
          <Users className="h-3 w-3 text-emerald-600" />
          <span>{row._count?.students ?? row.students?.length ?? 0} SV</span>
        </button>
      ),
    },
    {
      key: 'status',
      header: 'Trạng Thái',
      render: () => <span className="text-xs text-gray-400">—</span>,
    },
    {
      key: 'actions',
      header: 'Thao Tác',
      render: (row) => (
        <button
          onClick={() => {
            setSelectedHomeroomForAdvisor(row);
            setSelectedAdvisorId(row.advisorId || row.advisor?.id || '');
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 hover:border-blue-200 transition cursor-pointer"
        >
          <UserCheck className="h-3.5 w-3.5" />
          <span>{getAdvisorName(row) ? 'Đổi Cố Vấn' : 'Gán Cố Vấn'}</span>
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Lớp Hành Chính (Homeroom Classes)"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Homerooms' },
        ]}
        actionLabel="Tạo Lớp Mới"
        onActionClick={() => setShowModal(true)}
        onRefresh={fetchData}
        extraActions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={<UserCheck className="h-4 w-4 text-emerald-600" />}
              onClick={handleAutoAssignAdvisors}
              isLoading={autoAssignAdvisorsLoading}
              className="border border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
            >
              Phân Bổ Cố Vấn Tự Động
            </Button>
            <Button
              variant="secondary"
              leftIcon={<Zap className="h-4 w-4 text-purple-600" />}
              onClick={() => setShowAutoAssign(true)}
              className="border border-purple-200 text-purple-700 bg-purple-50 hover:bg-purple-100"
            >
              Phân Lớp Tự Động (Auto-Assign)
            </Button>
          </div>
        }
      />

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 border shadow-xs animate-in fade-in ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          <p className="text-xs font-medium">{message.text}</p>
          <button onClick={() => setMessage(null)} className="ml-auto text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* MODAL: Phân Công Cố Vấn Học Tập Cho 1 Lớp */}
      {selectedHomeroomForAdvisor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-gray-900">Phân Công Cố Vấn Học Tập</h3>
              </div>
              <button
                onClick={() => setSelectedHomeroomForAdvisor(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAssignAdvisorSubmit} className="mt-4 space-y-4">
              <div className="rounded-xl bg-blue-50/70 p-3 text-xs text-blue-900 border border-blue-100 space-y-1">
                <p>
                  <strong>Lớp:</strong> {selectedHomeroomForAdvisor.name} ({selectedHomeroomForAdvisor.code})
                </p>
                <p>
                  <strong>Ngành:</strong> {selectedHomeroomForAdvisor.major?.name || '-'} • Khóa {selectedHomeroomForAdvisor.cohort}
                </p>
                <p>
                  <strong>Cố vấn hiện tại:</strong>{' '}
                  <span className="font-semibold">{getAdvisorName(selectedHomeroomForAdvisor) || 'Chưa gán'}</span>
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Chọn Giảng viên làm Cố vấn học tập *</label>
                <SearchableSelect
                  required
                  minItemsForSearch={0}
                  value={selectedAdvisorId}
                  onChange={setSelectedAdvisorId}
                  placeholder="-- Chọn Giảng Viên --"
                  searchPlaceholder="Tìm theo tên hoặc mã giảng viên..."
                  options={teachers.map((t) => ({
                    value: t.id,
                    label: formatTeacherLabel(t),
                  }))}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedHomeroomForAdvisor(null)}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={assignAdvisorLoading}
                  disabled={!selectedAdvisorId}
                >
                  Lưu Phân Công
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto Assign Modal */}
      {showAutoAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                  <Zap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Phân Lớp Hành Chính Tự Động</h3>
                  <p className="text-xs text-purple-700">Lọc tân sinh viên chưa có lớp và tự động chia đều kèm gán Cố vấn học tập</p>
                </div>
              </div>
              <button
                onClick={() => setShowAutoAssign(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAutoAssign} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Khóa Học (Cohort) *</label>
                  <input
                    required
                    value={autoAssignData.cohort}
                    onChange={(e) => setAutoAssignData({ ...autoAssignData, cohort: e.target.value })}
                    type="text"
                    placeholder="Ví dụ: K26, K18, 1..."
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Ngành Học *</label>
                  <SearchableSelect
                    required
                    minItemsForSearch={0}
                    value={autoAssignData.majorId}
                    onChange={(val) => setAutoAssignData({ ...autoAssignData, majorId: val })}
                    placeholder="-- Chọn Ngành --"
                    searchPlaceholder="Tìm theo mã hoặc tên ngành..."
                    options={majors.map((m) => ({
                      value: m.id,
                      label: `${m.code} - ${m.name}`,
                      subLabel: m.faculty?.name ? `Khoa: ${m.faculty.name}` : undefined,
                    }))}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-200">
                <span className="text-xs text-gray-600">Kiểm tra số lượng sinh viên chưa có lớp:</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={checkUnassigned}
                  disabled={!autoAssignData.cohort || !autoAssignData.majorId}
                >
                  Tìm Sinh Viên Chưa Có Lớp
                </Button>
              </div>

              {unassignedCount !== null && (
                <div className="rounded-lg bg-blue-50 p-3 text-xs text-blue-800 border border-blue-200">
                  Tìm thấy <strong>{unassignedCount}</strong> sinh viên chưa được xếp vào lớp hành chính.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Tiền Tố Tên Lớp (Prefix) *</label>
                  <input
                    required
                    value={autoAssignData.prefix}
                    onChange={(e) => setAutoAssignData({ ...autoAssignData, prefix: e.target.value })}
                    type="text"
                    placeholder="Ví dụ: DHKTPM26"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Hậu Tố Tên Lớp (Suffix)</label>
                  <input
                    value={autoAssignData.suffix}
                    onChange={(e) => setAutoAssignData({ ...autoAssignData, suffix: e.target.value })}
                    type="text"
                    placeholder="Ví dụ: TT (Tùy chọn)"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Số Lớp Muốn Sinh Ra (Number of Classes) *</label>
                <input
                  required
                  value={autoAssignData.numberOfClasses}
                  onChange={(e) => setAutoAssignData({ ...autoAssignData, numberOfClasses: Number(e.target.value) })}
                  type="number"
                  min={1}
                  max={20}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              {/* Tùy chọn tự động phân bổ Cố vấn học tập */}
              <div className="flex items-center gap-2 p-3 bg-purple-50/60 rounded-xl border border-purple-100">
                <input
                  type="checkbox"
                  id="autoAssignAdvisorsCheck"
                  checked={autoAssignData.autoAssignAdvisors}
                  onChange={(e) => setAutoAssignData({ ...autoAssignData, autoAssignAdvisors: e.target.checked })}
                  className="h-4 w-4 rounded border-gray-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <label htmlFor="autoAssignAdvisorsCheck" className="text-xs font-medium text-purple-900 cursor-pointer">
                  Tự động phân bổ Giảng viên làm Cố vấn học tập cho các lớp mới sinh ra ({teachers.length} giảng viên khả dụng)
                </label>
              </div>

              {autoAssignData.prefix && (
                <div className="rounded-lg bg-purple-50 p-3 text-xs text-purple-900 border border-purple-100 space-y-1">
                  <div className="font-semibold flex items-center justify-between">
                    <span>Xem trước các lớp dự kiến:</span>
                    {unassignedCount !== null && (
                      <span className="text-purple-700 font-bold">
                        ~{Math.ceil(unassignedCount / Math.max(1, autoAssignData.numberOfClasses))} sinh viên / lớp
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-purple-700 flex flex-wrap gap-1.5 pt-1">
                    {Array.from({ length: Math.min(10, Math.max(1, autoAssignData.numberOfClasses)) }, (_, i) => {
                      const letter = String.fromCharCode(65 + i);
                      return `${autoAssignData.prefix}${letter}${autoAssignData.suffix ? `-${autoAssignData.suffix}` : ''}`;
                    }).join(', ')}
                    {autoAssignData.numberOfClasses > 10 ? '...' : ''}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowAutoAssign(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={autoAssignLoading || !unassignedCount}
                  isLoading={autoAssignLoading}
                  className="bg-purple-600 hover:bg-purple-700"
                >
                  Chạy Phân Lớp Tự Động
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Tạo Lớp Hành Chính Mới</h3>
                  <p className="text-xs text-gray-500">Khai báo lớp hành chính và phân công cố vấn học tập</p>
                </div>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Mã Lớp *</label>
                  <input
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    type="text"
                    placeholder="Ví dụ: 26SE01"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Khóa (Cohort) *</label>
                  <input
                    required
                    value={formData.cohort}
                    onChange={(e) => setFormData({ ...formData, cohort: e.target.value })}
                    type="text"
                    placeholder="Ví dụ: K26"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Lớp Hành Chính *</label>
                <input
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  type="text"
                  placeholder="Lớp 26SE01 - Kỹ Thuật Phần Mềm..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Ngành Học *</label>
                <SearchableSelect
                  required
                  minItemsForSearch={0}
                  value={formData.majorId}
                  onChange={(val) => setFormData({ ...formData, majorId: val })}
                  placeholder="-- Chọn Ngành Học --"
                  searchPlaceholder="Tìm theo mã hoặc tên ngành..."
                  options={majors.map((m) => ({
                    value: m.id,
                    label: `${m.code} - ${m.name}`,
                    subLabel: m.faculty?.name ? `Khoa: ${m.faculty.name}` : undefined,
                  }))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Cố Vấn Học Tập (Giảng viên)</label>
                <SearchableSelect
                  minItemsForSearch={0}
                  value={formData.advisorId}
                  onChange={(val) => setFormData({ ...formData, advisorId: val })}
                  placeholder="-- Chưa chỉ định --"
                  searchPlaceholder="Tìm theo tên hoặc mã giảng viên..."
                  options={[
                    { value: '', label: '-- Chưa chỉ định --' },
                    ...teachers.map((t) => ({
                      value: t.id,
                      label: formatTeacherLabel(t),
                    })),
                  ]}
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Hủy
                </Button>
                <Button type="submit" disabled={!formData.majorId} isLoading={submitLoading}>
                  Lưu Lớp Hành Chính
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Danh Sách Sinh Viên Lớp Hành Chính */}
      {selectedHomeroomForRoster && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <span>Danh Sách Sinh Viên Lớp Hành Chính: {selectedHomeroomForRoster.code}</span>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 font-semibold">
                      Khóa {selectedHomeroomForRoster.cohort}
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Ngành: <strong className="text-gray-700">{selectedHomeroomForRoster.major?.name || 'Chuyên ngành'}</strong> | Cố vấn: <strong className="text-blue-700 font-bold">{getAdvisorName(selectedHomeroomForRoster) || 'Chưa phân công'}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setSelectedHomeroomForRoster(null);
                  setRosterSearch('');
                }}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm theo tên sinh viên hoặc MSSV..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-gray-50/60 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="text-xs text-gray-500">
                Sĩ số: <strong className="text-gray-900">{selectedHomeroomForRoster._count?.students ?? rosterStudents.length}</strong> sinh viên
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {rosterLoading ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  Đang tải danh sách sinh viên lớp sinh hoạt...
                </div>
              ) : (() => {
                const normalized = rosterStudents.map((raw: any, idx: number) => {
                  const s = raw?.student || raw;
                  const genderRaw = String(s?.user?.profile?.gender || s?.gender || '').toUpperCase();
                  const statusRaw = String(s?.status || s?.user?.status || 'ACTIVE').toUpperCase();
                  return {
                    id: s?.id || `st-${idx}`,
                    code: s?.studentCode || s?.code || '—',
                    name: s?.user?.profile?.fullName || s?.fullName || s?.user?.username || 'Sinh viên',
                    email: s?.user?.email || s?.email || '—',
                    statusLabel:
                      statusRaw === 'SUSPENDED'
                        ? 'Bảo lưu / Tạm nghỉ'
                        : statusRaw === 'DROPPED'
                        ? 'Thôi học'
                        : statusRaw === 'GRADUATED'
                        ? 'Đã tốt nghiệp'
                        : 'Đang theo học',
                    isWarning: statusRaw === 'SUSPENDED' || statusRaw === 'DROPPED',
                    gender: genderRaw === 'FEMALE' ? 'Nữ' : genderRaw === 'MALE' ? 'Nam' : '—',
                  };
                });

                const filtered = normalized.filter(
                  (s) =>
                    s.name.toLowerCase().includes(rosterSearch.toLowerCase()) ||
                    s.code.toLowerCase().includes(rosterSearch.toLowerCase()) ||
                    s.email.toLowerCase().includes(rosterSearch.toLowerCase())
                );

                if (filtered.length === 0) {
                  return (
                    <div className="rounded-xl border border-dashed border-gray-200 p-10 text-center text-xs text-gray-400">
                      {rosterStudents.length === 0
                        ? 'Lớp sinh hoạt này chưa có sinh viên nào được phân bổ.'
                        : 'Không tìm thấy sinh viên phù hợp với từ khóa.'}
                    </div>
                  );
                }

                return (
                  <div className="rounded-xl border border-gray-100 overflow-hidden">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-gray-50 text-gray-600 uppercase text-[10px] tracking-wider font-semibold border-b border-gray-100">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">STT</th>
                          <th className="py-2.5 px-3">Mã SV (MSSV)</th>
                          <th className="py-2.5 px-3">Họ và Tên</th>
                          <th className="py-2.5 px-3">Giới Tính</th>
                          <th className="py-2.5 px-3">Email Sinh Viên</th>
                          <th className="py-2.5 px-3 text-center">Trạng Thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {filtered.map((st, idx) => (
                          <tr key={st.id} className="hover:bg-gray-50/60 transition">
                            <td className="py-2.5 px-3 text-center text-gray-400 font-medium">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{st.code}</td>
                            <td className="py-2.5 px-3 font-semibold text-gray-900">{st.name}</td>
                            <td className="py-2.5 px-3 text-gray-600">{st.gender}</td>
                            <td className="py-2.5 px-3 text-gray-500 font-mono text-[11px]">{st.email}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  st.isWarning
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                <Check className="h-3 w-3" /> {st.statusLabel}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Lớp sinh hoạt chính khóa theo hồ sơ tuyển sinh PreSkool.
              </span>
              <Button size="sm" onClick={() => setSelectedHomeroomForRoster(null)}>
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}

      <DataTable
        title="Danh Sách Lớp Hành Chính"
        data={homerooms}
        columns={columns}
        keyExtractor={(row) => row.id}
        isLoading={loading}
        emptyMessage="Chưa có lớp hành chính nào trong hệ thống."
      />
    </div>
  );
}
