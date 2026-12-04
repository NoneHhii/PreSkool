import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Class,
  type Department,
  type Faculty,
  type Teacher,
  type Course,
} from '../../../services/academic.service';
import {
  ShieldCheck,
  AlertCircle,
  CheckCircle,
  X,
  Layers,
  Users,
  Clock,
  AlertTriangle,
  ThumbsUp,
  ThumbsDown,
  GitBranch,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import {
  ACADEMIC_DEGREE_SHORT,
  estimateClassHours,
  getAssignmentStatusMeta,
  getTeacherDisplayName,
  resolveClassDepartment,
} from '../../../utils/academicHelpers';

interface FacultyApprovalTabProps {
  user?: any;
}

export default function FacultyApprovalTab({ user }: FacultyApprovalTabProps = {}) {
  const currentUser =
    user ||
    (() => {
      try {
        const u = localStorage.getItem('user');
        return u ? JSON.parse(u) : null;
      } catch {
        return null;
      }
    })();

  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [summaryByStatus, setSummaryByStatus] = useState<Record<string, number>>({});
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [semesterFilter, setSemesterFilter] = useState<string>('ALL');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reject Modal
  const [rejectTargetIds, setRejectTargetIds] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    fetchData();
  }, [yearFilter, semesterFilter]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const facId = currentUser?.teacher?.facultyId;
      const [facRes, deptRes, planRes, tchRes, crsRes] = await Promise.all([
        academicService.getFaculties().catch(() => ({ data: [] })),
        academicService.getDepartments({ facultyId: facId || undefined }).catch(() => ({ data: [] })),
        academicService
          .getFacultyTeachingPlans({
            academicYear: yearFilter !== 'ALL' ? yearFilter : undefined,
            semester: semesterFilter !== 'ALL' ? Number(semesterFilter) : undefined,
          })
          .catch(() => ({
            message: '',
            data: { totalClasses: 0, summaryByStatus: {} as any, classes: [] },
          })),
        academicService
          .getTeachers({
            facultyId: facId || undefined,
            academicYear: yearFilter !== 'ALL' ? yearFilter : undefined,
            semester: semesterFilter !== 'ALL' ? Number(semesterFilter) : undefined,
          })
          .catch(() => ({ data: [] })),
        academicService.getCourses().catch(() => ({ data: [] })),
      ]);

      const facList = facRes.data || [];
      let deptList = deptRes.data || [];
      if (deptList.length === 0 && facList.some((f) => Array.isArray(f.departments) && f.departments.length > 0)) {
        deptList = facList.flatMap((f) =>
          (f.departments || []).map((d) => ({ ...d, facultyId: d.facultyId || f.id, faculty: d.faculty || f }))
        );
      }

      setFaculties(facList);
      setDepartments(deptList);
      setClasses(planRes.data?.classes || []);
      setSummaryByStatus(planRes.data?.summaryByStatus || {});
      setTeachers(tchRes.data || []);
      setCourses(crsRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Resolve current Dean/Vice Dean's Faculty
  const myFaculty = useMemo(() => {
    const teacherObj = currentUser?.teacher;
    const myTeacherId = teacherObj?.id;
    // Ưu tiên khoa mà người dùng được phân làm Trưởng/Phó khoa (quan hệ điều hành thực tế),
    // trước khi dùng facultyId trong hồ sơ giảng viên.
    if (myTeacherId) {
      const byLeader = faculties.find(
        (f) => f.deanId === myTeacherId || f.viceDeanId === myTeacherId
      );
      if (byLeader) return byLeader;
    }
    if (teacherObj?.facultyId) {
      return faculties.find((f) => f.id === teacherObj.facultyId) || teacherObj.faculty;
    }
    return undefined;
  }, [currentUser, faculties]);

  const facultyDepartments = useMemo(() => {
    if (!myFaculty) return [];
    return departments.filter((d) => d.facultyId === myFaculty.id);
  }, [departments, myFaculty]);

  useEffect(() => {
    if (!selectedDeptId && facultyDepartments.length > 0) {
      setSelectedDeptId(facultyDepartments[0].id);
    }
  }, [facultyDepartments, selectedDeptId]);

  const facultyTeachers = useMemo(() => {
    const deptIdSet = new Set(facultyDepartments.map((d) => d.id));
    return teachers.filter(
      (t) =>
        (myFaculty && t.facultyId === myFaculty.id) ||
        (t.departmentId && deptIdSet.has(t.departmentId))
    );
  }, [teachers, myFaculty, facultyDepartments]);

  const teacherHoursMap = useMemo(() => {
    const computedMap: Record<string, number> = {};
    classes.forEach((c) => {
      const tid = c.teacherId || c.teacher?.id;
      if (!tid) return;
      computedMap[tid] = (computedMap[tid] || 0) + estimateClassHours(c);
    });

    const map: Record<string, number> = { ...computedMap };
    teachers.forEach((t) => {
      const apiHours = typeof t.assignedHours === 'number' ? t.assignedHours : 0;
      const clsHours = computedMap[t.id] || 0;
      map[t.id] = apiHours > 0 ? apiHours : clsHours;
    });
    classes.forEach((c) => {
      const t = c.teacher as any;
      if (t?.id && typeof t.assignedHours === 'number' && t.assignedHours > 0) {
        map[t.id] = t.assignedHours;
      }
    });
    return map;
  }, [teachers, classes]);

  const stats = useMemo(() => {
    const totalClasses = classes.length;
    const assignedClasses = classes.filter((c) => Boolean(c.teacherId || c.teacher)).length;
    const pendingDeanCount =
      summaryByStatus.PENDING_DEAN ??
      classes.filter((c) => c.assignmentStatus === 'PENDING_DEAN').length;
    const overloadedTeachers = facultyTeachers.filter((t) => {
      if (t.isOverloaded) return true;
      const used = teacherHoursMap[t.id] || 0;
      const max = t.maxTeachingHours ?? 0;
      return max > 0 && used >= max * 0.9;
    }).length;
    return { totalClasses, assignedClasses, pendingDeanCount, overloadedTeachers };
  }, [classes, summaryByStatus, facultyTeachers, teacherHoursMap]);

  const getDeptClasses = (deptId: string) =>
    classes.filter((cls) => {
      const dept = resolveClassDepartment(cls, departments, courses);
      return dept?.id === deptId || cls.departmentId === deptId;
    });

  const getDeptPlanStatus = (deptClasses: Class[]) => {
    if (deptClasses.length === 0) {
      return { label: 'Chưa có lớp', badgeClass: 'bg-gray-100 text-gray-500 border-gray-200' };
    }
    if (deptClasses.some((c) => c.assignmentStatus === 'PENDING_DEAN')) {
      return { label: 'Chờ duyệt', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
    }
    if (deptClasses.some((c) => c.assignmentStatus === 'REJECTED')) {
      return { label: 'Yêu cầu sửa', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' };
    }
    if (deptClasses.every((c) => c.assignmentStatus === 'APPROVED')) {
      return { label: 'Đã duyệt', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    return { label: 'BM đang lập kế hoạch', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' };
  };

  const activeDepartment = facultyDepartments.find((d) => d.id === selectedDeptId) || facultyDepartments[0];
  const activeDeptClasses = activeDepartment ? getDeptClasses(activeDepartment.id) : [];

  const handleApproveClasses = async (targetClassIds: string[], deptId?: string) => {
    if (targetClassIds.length === 0) return;
    setActionLoading(true);
    setMessage(null);
    try {
      const res = await academicService.approveFacultyTeachingPlans({
        departmentId: deptId,
        classIds: targetClassIds,
      });
      setMessage({
        type: 'success',
        text: res.data?.message || res.message || `Đã phê duyệt chính thức ${targetClassIds.length} lớp học phần!`,
      });
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể phê duyệt kế hoạch.' });
    } finally {
      setActionLoading(false);
    }
  };

  const openRejectModal = (classIds: string[]) => {
    setRejectTargetIds(classIds);
    setRejectReason('');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rejectTargetIds.length === 0 || !rejectReason.trim()) return;
    setActionLoading(true);
    setMessage(null);
    try {
      const res = await academicService.rejectFacultyTeachingPlans({
        classIds: rejectTargetIds,
        reason: rejectReason.trim(),
      });
      setMessage({
        type: 'success',
        text:
          res.data?.message ||
          res.message ||
          `Đã trả lại ${rejectTargetIds.length} lớp học phần kèm lý do cho Trưởng Bộ môn điều chỉnh.`,
      });
      setRejectTargetIds([]);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể từ chối kế hoạch.' });
    } finally {
      setActionLoading(false);
    }
  };

  const pendingInActiveDept = activeDeptClasses.filter((c) => c.assignmentStatus === 'PENDING_DEAN');

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Duyệt Kế Hoạch Phân Công — ${myFaculty ? myFaculty.name : 'Ban Chủ Nhiệm Khoa'}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Lãnh Đạo Khoa' },
          { label: 'Duyệt Kế Hoạch Khoa' },
        ]}
        onRefresh={fetchData}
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

      {/* Term Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3 shadow-xs">
        <div className="text-xs font-semibold text-gray-700">Lọc kế hoạch giảng dạy theo Học kỳ:</div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="ALL">Tất cả năm học</option>
            <option value="2025-2026">2025-2026</option>
            <option value="2026-2027">2026-2027</option>
            <option value="2027-2028">2027-2028</option>
          </select>
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="ALL">Tất cả học kỳ</option>
            <option value="1">Học kỳ 1</option>
            <option value="2">Học kỳ 2</option>
            <option value="3">Học kỳ Hè</option>
          </select>
        </div>
      </div>

      {/* 4 Overview Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500">Tổng lớp học phần Khoa</p>
            <p className="text-xl font-bold text-gray-900">{stats.totalClasses}</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500">Số lớp đã có GV</p>
            <p className="text-xl font-bold text-emerald-700">{stats.assignedClasses}</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500">Số lớp chờ Khoa duyệt</p>
            <p className="text-xl font-bold text-amber-700">{stats.pendingDeanCount}</p>
          </div>
        </div>

        <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-gray-500">GV sắp/đã vượt định mức</p>
            <p className="text-xl font-bold text-rose-700">{stats.overloadedTeachers}</p>
          </div>
        </div>
      </div>

      {/* Main Split: Department List + Department Detail Inspection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Sub-departments submission status */}
        <div className="lg:col-span-4 rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-gray-100 px-4 py-3.5 bg-gray-50/60 flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-purple-600" />
            <h3 className="text-sm font-bold text-gray-900">
              Bộ Môn Trực Thuộc ({facultyDepartments.length})
            </h3>
          </div>

          <div className="divide-y divide-gray-100">
            {loading ? (
              <div className="p-8 text-center text-xs text-gray-400">Đang tải danh sách Bộ môn...</div>
            ) : facultyDepartments.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Khoa chưa có Bộ môn trực thuộc.</div>
            ) : (
              facultyDepartments.map((dept) => {
                const dClasses = getDeptClasses(dept.id);
                const planStatus = getDeptPlanStatus(dClasses);
                const isSelected = activeDepartment?.id === dept.id;
                const pendingCount = dClasses.filter((c) => c.assignmentStatus === 'PENDING_DEAN').length;

                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setSelectedDeptId(dept.id)}
                    className={`w-full text-left p-4 transition cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-blue-50/70 border-l-4 border-l-blue-600' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-gray-900">{dept.name}</div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        {dept.code} • {dClasses.length} lớp ({pendingCount} chờ duyệt)
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${planStatus.badgeClass}`}
                    >
                      {planStatus.label}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Detailed Assignments of Selected Department */}
        <div className="lg:col-span-8 rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-gray-100 p-4 bg-gray-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Chi Tiết Phân Công: {activeDepartment?.name || 'Chọn Bộ môn'}
                </h3>
                <p className="text-[11px] text-gray-500">
                  Tổng {activeDeptClasses.length} lớp • {pendingInActiveDept.length} lớp đang chờ Trưởng Khoa duyệt
                </p>
              </div>
            </div>

            {activeDepartment && pendingInActiveDept.length > 0 && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<ThumbsDown className="h-3.5 w-3.5 text-rose-600" />}
                  isLoading={actionLoading}
                  onClick={() => openRejectModal(pendingInActiveDept.map((c) => c.id))}
                  className="border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  Từ chối ({pendingInActiveDept.length})
                </Button>
                <Button
                  size="sm"
                  leftIcon={<ThumbsUp className="h-3.5 w-3.5" />}
                  isLoading={actionLoading}
                  onClick={() =>
                    handleApproveClasses(
                      pendingInActiveDept.map((c) => c.id),
                      activeDepartment.id
                    )
                  }
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  Phê duyệt ({pendingInActiveDept.length})
                </Button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Mã Lớp & Môn Học</th>
                  <th className="px-4 py-3">Giảng Viên Được Giao</th>
                  <th className="px-4 py-3">Trạng Thái</th>
                  <th className="px-4 py-3 text-right">Duyệt / Trả Lại</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {activeDeptClasses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-gray-400">
                      Bộ môn này chưa có lớp học phần nào.
                    </td>
                  </tr>
                ) : (
                  activeDeptClasses.map((cls) => {
                    const effectiveStatus =
                      cls.assignmentStatus ||
                      (cls.teacherId || cls.teacher ? 'DRAFT' : 'UNASSIGNED');
                    const statusMeta = getAssignmentStatusMeta(
                      effectiveStatus,
                      Boolean(cls.teacherId || cls.teacher)
                    );
                    const matchedTeacher = cls.teacherId
                      ? teachers.find((t) => t.id === cls.teacherId)
                      : undefined;
                    const teacherObj = cls.teacher
                      ? { ...(matchedTeacher || {}), ...cls.teacher }
                      : matchedTeacher;
                    const used = teacherObj
                      ? (typeof (cls as any).teacherAssignedHours === 'number' &&
                        (cls as any).teacherAssignedHours > 0
                          ? (cls as any).teacherAssignedHours
                          : teacherHoursMap[teacherObj.id] ?? 0)
                      : 0;
                    const max = teacherObj?.maxTeachingHours ?? matchedTeacher?.maxTeachingHours ?? 0;

                    return (
                      <tr key={cls.id} className="hover:bg-gray-50/70 transition">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-blue-600">{cls.code}</div>
                          <div className="font-medium text-gray-900">
                            {cls.course?.code} - {cls.course?.name}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Kỳ {cls.semester} • {cls.academicYear}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {teacherObj ? (
                            <div className="space-y-1">
                              <div className="font-semibold text-gray-900">
                                {getTeacherDisplayName(teacherObj)}{' '}
                                {teacherObj.academicDegree && (
                                  <span className="text-[10px] text-blue-700 font-bold">
                                    ({ACADEMIC_DEGREE_SHORT[teacherObj.academicDegree] || teacherObj.academicDegree})
                                  </span>
                                )}
                              </div>
                              {max > 0 && (
                                <div className="text-[11px] text-gray-500">
                                  Quỹ giờ: {used}/{max}h
                                </div>
                              )}
                              <div className="flex flex-wrap gap-1">
                                {(cls as any).hasScheduleConflict && (
                                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                    Trùng lịch
                                  </span>
                                )}
                                {(cls as any).isQualified === false && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                    Trái chuyên môn
                                  </span>
                                )}
                                {((cls as any).isTeacherOverloaded || (max > 0 && used > max)) && (
                                  <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                    Vượt định mức
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-600 italic">Chưa phân công GV</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            <span>{statusMeta.label}</span>
                          </span>
                          {cls.assignmentStatus === 'REJECTED' && cls.rejectionReason && (
                            <div className="mt-1 text-[10px] text-rose-600 max-w-[200px]">
                              Lý do: {cls.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {cls.assignmentStatus === 'PENDING_DEAN' && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleApproveClasses([cls.id], activeDepartment?.id)}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                              >
                                Duyệt
                              </button>
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => openRejectModal([cls.id])}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          )}
                          {effectiveStatus === 'DRAFT' && (
                            <span className="text-[11px] text-gray-400 italic">Chờ BM trình</span>
                          )}
                          {effectiveStatus === 'REJECTED' && (
                            <span className="text-[11px] text-rose-400 italic">Chờ BM sửa</span>
                          )}
                          {effectiveStatus === 'UNASSIGNED' && (
                            <span className="text-[11px] text-gray-400 italic">Chưa giao GV</span>
                          )}
                          {cls.assignmentStatus === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={async () => {
                                const reason = window.prompt('Nhập lý do thu hồi phê duyệt lớp học phần này:');
                                if (!reason || !reason.trim()) return;
                                setActionLoading(true);
                                try {
                                  await academicService.revokeFacultyTeachingPlans({
                                    classIds: [cls.id],
                                    reason: reason.trim(),
                                  });
                                  setMessage({
                                    type: 'success',
                                    text: `Đã thu hồi phê duyệt lớp ${cls.code}.`,
                                  });
                                  await fetchData();
                                } catch (err: any) {
                                  setMessage({
                                    type: 'error',
                                    text: err?.response?.data?.message || 'Không thể thu hồi phê duyệt.',
                                  });
                                } finally {
                                  setActionLoading(false);
                                }
                              }}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              Thu hồi duyệt
                            </button>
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
      </div>

      {/* Modal: Nhập Lý Do Từ Chối */}
      {rejectTargetIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <ThumbsDown className="h-5 w-5 text-rose-600" />
                <h3 className="text-base font-bold text-gray-900">
                  Từ Chối & Yêu Cầu Điều Chỉnh ({rejectTargetIds.length} lớp)
                </h3>
              </div>
              <button
                onClick={() => setRejectTargetIds([])}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReject} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">
                  Lý do gửi lại Trưởng Bộ môn *
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Ví dụ: Giảng viên đang vượt định mức giờ, đề nghị điều chuyển sang giảng viên khác..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/70 p-3 text-xs text-gray-800 outline-none focus:border-rose-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setRejectTargetIds([])}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={actionLoading} className="bg-rose-600 hover:bg-rose-700">
                  Xác Nhận Trả Lại
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
