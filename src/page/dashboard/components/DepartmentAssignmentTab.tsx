import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Class,
  type Teacher,
  type Department,
  type Course,
  type Schedule,
} from '../../../services/academic.service';
import {
  AlertCircle,
  CheckCircle,
  X,
  Zap,
  Send,
  Users,
  Clock,
  AlertTriangle,
  GraduationCap,
  Layers,
  CheckSquare,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import {
  ACADEMIC_DEGREE_SHORT,
  detectTeacherScheduleConflict,
  estimateClassHours,
  getAssignmentStatusMeta,
  getTeacherDisplayName,
  getTeacherQualifiedCourseIds,
} from '../../../utils/academicHelpers';

interface DepartmentAssignmentTabProps {
  user?: any;
}

export default function DepartmentAssignmentTab({ user }: DepartmentAssignmentTabProps = {}) {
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

  const [classes, setClasses] = useState<Class[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Filters
  const [yearFilter, setYearFilter] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Selection for Bulk Assignment
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkTeacherId, setBulkTeacherId] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Auto-Assign Report Modal
  const [autoAssignLoading, setAutoAssignLoading] = useState(false);
  const [autoAssignReport, setAutoAssignReport] = useState<any | null>(null);
  const [submitPlanLoading, setSubmitPlanLoading] = useState(false);
  const [savingClassId, setSavingClassId] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, [yearFilter, semesterFilter, statusFilter]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const deptId =
        currentUser?.teacher?.departmentId ||
        (typeof currentUser?.teacher?.department === 'object' ? currentUser.teacher.department?.id : undefined);

      const [clsRes, tchRes, deptRes, crsRes, schRes] = await Promise.all([
        academicService
          .getDepartmentClasses({
            academicYear: yearFilter || undefined,
            semester: semesterFilter ? Number(semesterFilter) : undefined,
            assignmentStatus: statusFilter || undefined,
          })
          .catch(() => ({ message: '', data: [] })),
        academicService
          .getTeachers({
            departmentId: deptId || undefined,
            academicYear: yearFilter || undefined,
            semester: semesterFilter ? Number(semesterFilter) : undefined,
          })
          .catch(() => ({ data: [] })),
        academicService.getDepartments().catch(() => ({ data: [] })),
        academicService.getCourses().catch(() => ({ data: [] })),
        academicService.getSchedule({ includeTentative: true }).catch(() => ({ data: [] })),
      ]);

      setClasses(clsRes.data || []);
      setTeachers(tchRes.data || []);
      setDepartments(deptRes.data || []);
      setCourses(crsRes.data || []);
      setSchedules(schRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Current Head's Department from user.teacher or departments list
  const myDepartment = useMemo(() => {
    const teacherObj = currentUser?.teacher;
    const deptId =
      teacherObj?.departmentId ||
      (typeof teacherObj?.department === 'object' ? teacherObj.department?.id : undefined);
    if (deptId) {
      return (
        departments.find((d) => d.id === deptId) ||
        (typeof teacherObj?.department === 'object' ? teacherObj.department : undefined)
      );
    }
    if (teacherObj?.id) {
      return departments.find((d) => d.headId === teacherObj.id);
    }
    return undefined;
  }, [currentUser, departments]);

  const deptTeachers = useMemo(() => {
    // Không fallback sang toàn trường: HOD chỉ được thấy giảng viên bộ môn mình.
    if (!myDepartment) return [];
    return teachers.filter(
      (t) =>
        t.departmentId === myDepartment.id ||
        (typeof t.department === 'object' && t.department?.id === myDepartment.id)
    );
  }, [teachers, myDepartment]);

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
    return map;
  }, [teachers, classes]);

  const filteredClasses = useMemo(() => {
    return classes.filter((c) => {
      if (courseFilter && c.courseId !== courseFilter) return false;
      return true;
    });
  }, [classes, courseFilter]);

  const availableYears = useMemo(
    () => Array.from(new Set(classes.map((c) => c.academicYear).filter(Boolean))),
    [classes]
  );

  const deptCourses = useMemo(() => {
    if (!myDepartment) return [];
    return courses.filter(
      (c) => c.departmentId === myDepartment.id || c.department?.id === myDepartment.id
    );
  }, [courses, myDepartment]);

  const toggleSelectClass = (id: string) => {
    setSelectedClassIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAssignSingleTeacher = async (cls: Class, newTeacherId: string) => {
    if (!newTeacherId) return;
    setMessage(null);
    const conflict = detectTeacherScheduleConflict(newTeacherId, cls, schedules);
    if (conflict) {
      const ok = window.confirm(
        `Cảnh báo trùng lịch: Giảng viên này đã có lịch dạy ngày ${(conflict.date || '').split('T')[0]} (${conflict.shift}). Bạn vẫn muốn gửi yêu cầu?`
      );
      if (!ok) return;
    }

    try {
      const res = await academicService.assignDepartmentClassTeacher(cls.id, newTeacherId);
      if (res.data?.warning) {
        setMessage({ type: 'warning', text: res.data.warning });
      } else {
        setMessage({ type: 'success', text: res.message || `Đã phân công giảng viên cho lớp ${cls.code}.` });
      }
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể phân công giảng viên cho lớp này.',
      });
    }
  };

  const handleBulkAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedClassIds.size === 0 || !bulkTeacherId) return;
    setBulkSaving(true);
    setMessage(null);
    try {
      const assignments = Array.from(selectedClassIds).map((classId) => ({
        classId,
        teacherId: bulkTeacherId,
      }));
      const res = await academicService.bulkAssignDepartmentClasses(assignments);
      const { successCount, failedCount, errors } = res.data || {
        successCount: 0,
        failedCount: 0,
        errors: [],
      };
      if (failedCount > 0) {
        const firstErr = errors?.[0]?.message ? ` (${errors[0].message})` : '';
        setMessage({
          type: successCount > 0 ? 'warning' : 'error',
          text: `Đã gán ${successCount} lớp, thất bại ${failedCount} lớp${firstErr}.`,
        });
      } else {
        setMessage({
          type: 'success',
          text: `Đã phân công thành công ${successCount} lớp học phần!`,
        });
      }
      setShowBulkModal(false);
      setSelectedClassIds(new Set());
      setBulkTeacherId('');
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Lỗi khi gán hàng loạt.' });
    } finally {
      setBulkSaving(false);
    }
  };

  const handleDepartmentAutoAssign = async () => {
    setAutoAssignLoading(true);
    setMessage(null);
    try {
      const res = await academicService.autoAssignDepartmentClasses({
        academicYear: yearFilter || undefined,
        semester: semesterFilter ? Number(semesterFilter) : undefined,
      });
      setAutoAssignReport({ ...(res.data || {}), message: res.message });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể chạy phân công tự động của Bộ môn.',
      });
    } finally {
      setAutoAssignLoading(false);
    }
  };

  const submittableClasses = useMemo(
    () =>
      filteredClasses.filter(
        (c) =>
          Boolean(c.teacherId || c.teacher) &&
          (c.assignmentStatus === 'DRAFT' || c.assignmentStatus === 'REJECTED')
      ),
    [filteredClasses]
  );

  const handleSubmitToDean = async () => {
    if (submittableClasses.length === 0) {
      setMessage({
        type: 'error',
        text: 'Không có lớp ở trạng thái Nháp (DRAFT) / Yêu cầu sửa (REJECTED) đã có GV để trình duyệt.',
      });
      return;
    }
    setSubmitPlanLoading(true);
    setMessage(null);
    try {
      const res = await academicService.submitDepartmentApproval({
        classIds: submittableClasses.map((c) => c.id),
        academicYear: yearFilter || undefined,
        semester: semesterFilter ? Number(semesterFilter) : undefined,
      });
      setMessage({
        type: 'success',
        text: res.data?.message || res.message || `Đã trình ${submittableClasses.length} lớp lên Trưởng Khoa phê duyệt!`,
      });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể trình kế hoạch lên Khoa.',
      });
    } finally {
      setSubmitPlanLoading(false);
    }
  };

  const handleWithdrawSubmission = async (classId: string) => {
    setSavingClassId(classId);
    setMessage(null);
    try {
      const res = await academicService.withdrawDepartmentSubmission([classId]);
      setMessage({
        type: 'success',
        text: res?.message || 'Đã rút lớp học phần về trạng thái Nháp (DRAFT).',
      });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể rút trình duyệt lớp học phần.',
      });
    } finally {
      setSavingClassId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Phân Công Giảng Dạy — ${myDepartment ? myDepartment.name : 'Trưởng Bộ Môn'}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Trưởng Bộ Môn' },
          { label: 'Phân Công Bộ Môn' },
        ]}
        onRefresh={fetchData}
        extraActions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Zap className="h-4 w-4 text-purple-600" />}
              onClick={handleDepartmentAutoAssign}
              isLoading={autoAssignLoading}
              className="border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100"
            >
              Tự động rải lịch Bộ môn
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CheckSquare className="h-4 w-4 text-blue-600" />}
              disabled={selectedClassIds.size === 0}
              onClick={() => {
                setBulkTeacherId('');
                setShowBulkModal(true);
              }}
            >
              Gán hàng loạt ({selectedClassIds.size})
            </Button>
            <Button
              size="sm"
              leftIcon={<Send className="h-4 w-4" />}
              disabled={submittableClasses.length === 0}
              isLoading={submitPlanLoading}
              onClick={handleSubmitToDean}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              Trình Trưởng Khoa duyệt ({submittableClasses.length})
            </Button>
          </div>
        }
      />

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 border shadow-xs animate-in fade-in ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : message.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle className="h-5 w-5" />
          ) : message.type === 'warning' ? (
            <AlertTriangle className="h-5 w-5" />
          ) : (
            <AlertCircle className="h-5 w-5" />
          )}
          <p className="text-xs font-medium">{message.text}</p>
          <button onClick={() => setMessage(null)} className="ml-auto text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-xs">
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
        >
          <option value="">-- Tất cả Năm học --</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              Năm học {y}
            </option>
          ))}
        </select>

        <select
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
        >
          <option value="">-- Tất cả Học kỳ --</option>
          <option value="1">Học Kỳ 1</option>
          <option value="2">Học Kỳ 2</option>
          <option value="3">Học Kỳ Hè</option>
        </select>

        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
        >
          <option value="">-- Tất cả Môn học --</option>
          {deptCourses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
        >
          <option value="">-- Tất cả Trạng thái --</option>
          <option value="UNASSIGNED">Chưa giao (UNASSIGNED)</option>
          <option value="DRAFT">BM đang xếp (DRAFT)</option>
          <option value="PENDING_DEAN">Chờ Khoa duyệt (PENDING_DEAN)</option>
          <option value="APPROVED">Đã duyệt (APPROVED)</option>
          <option value="REJECTED">Yêu cầu sửa (REJECTED)</option>
        </select>
      </div>

      {/* Split Workspace: Classes (Left) & Faculty Workload (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Department Classes List */}
        <div className="lg:col-span-8 rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-3.5 flex items-center justify-between bg-gray-50/50">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-purple-600" />
              <h3 className="text-sm font-bold text-gray-900">
                Lớp Học Phần Của Bộ Môn ({filteredClasses.length})
              </h3>
            </div>
            <span className="text-[11px] text-gray-500">
              Chọn GV trực tiếp ở từng lớp hoặc tích checkbox để Gán hàng loạt
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredClasses.length > 0 &&
                        filteredClasses.every((c) => selectedClassIds.has(c.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedClassIds(new Set(filteredClasses.filter((c) => c.assignmentStatus !== 'APPROVED').map((c) => c.id)));
                        } else {
                          setSelectedClassIds(new Set());
                        }
                      }}
                      className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-3">Lớp & Môn Học</th>
                  <th className="px-3 py-3">Giảng Viên Phụ Trách (Quỹ Giờ)</th>
                  <th className="px-3 py-3">Trạng Thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-gray-400">
                      Đang tải dữ liệu phân công Bộ môn...
                    </td>
                  </tr>
                ) : filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-gray-400">
                      Không có lớp học phần nào thuộc Bộ môn theo bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((cls) => {
                    const effectiveStatus =
                      cls.assignmentStatus ||
                      (cls.teacherId || cls.teacher ? 'DRAFT' : 'UNASSIGNED');
                    const statusMeta = getAssignmentStatusMeta(effectiveStatus, Boolean(cls.teacherId || cls.teacher));
                    const isLocked = effectiveStatus === 'APPROVED';
                    const currentTeacherId = cls.teacherId || cls.teacher?.id || '';
                    const selectedTeacherConflict = currentTeacherId
                      ? detectTeacherScheduleConflict(currentTeacherId, cls, schedules)
                      : null;

                    return (
                      <tr key={cls.id} className="hover:bg-gray-50/70 transition align-top">
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={selectedClassIds.has(cls.id)}
                            onChange={() => toggleSelectClass(cls.id)}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 cursor-pointer disabled:opacity-40"
                          />
                        </td>
                        <td className="px-3 py-3 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-blue-600">{cls.code}</span>
                            <span className="rounded bg-gray-100 px-1.5 py-0.2 text-[10px] font-medium text-gray-600">
                              Kỳ {cls.semester} • {cls.academicYear}
                            </span>
                          </div>
                          <div className="font-semibold text-gray-900">
                            {cls.course?.code} - {cls.course?.name}
                          </div>
                          {cls.course?.credits !== undefined && (
                            <div className="text-[11px] text-gray-400">
                              {cls.course.credits} TC (~{estimateClassHours(cls)} giờ)
                            </div>
                          )}
                          {cls.assignmentStatus === 'REJECTED' && cls.rejectionReason && (
                            <div className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800 flex items-start gap-1.5">
                              <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                              <span>
                                <strong>Trưởng Khoa trả lại:</strong> {cls.rejectionReason}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 min-w-[260px]">
                          <select
                            disabled={isLocked}
                            value={currentTeacherId}
                            onChange={(e) => handleAssignSingleTeacher(cls, e.target.value)}
                            className={`w-full rounded-lg border px-2.5 py-2 text-xs outline-none transition ${
                              selectedTeacherConflict
                                ? 'border-rose-400 bg-rose-50/50 text-rose-900 font-semibold'
                                : 'border-gray-200 bg-gray-50/70 text-gray-800 focus:border-purple-500 focus:bg-white'
                            } disabled:opacity-60 disabled:cursor-not-allowed`}
                          >
                            <option value="">-- Chọn Giảng Viên --</option>
                            {deptTeachers.map((t) => {
                              const used = teacherHoursMap[t.id] || 0;
                              const max = t.maxTeachingHours ?? 0;
                              const degShort = ACADEMIC_DEGREE_SHORT[t.academicDegree || ''] || '';
                              const clash = detectTeacherScheduleConflict(t.id, cls, schedules);
                              const qualified = getTeacherQualifiedCourseIds(t).includes(cls.courseId);
                              const isOver = Boolean(t.isOverloaded) || (max > 0 && used >= max);
                              return (
                                <option
                                  key={t.id}
                                  value={t.id}
                                  className={clash || isOver ? 'text-rose-600 font-semibold' : ''}
                                >
                                  {getTeacherDisplayName(t)}
                                  {degShort ? ` - ${degShort}` : ''}
                                  {max > 0 ? ` (${used}/${max}h)` : ` (${used}h)`}
                                  {qualified ? ' ✓' : ''}
                                  {clash ? ' [TRÙNG LỊCH]' : ''}
                                  {isOver ? ' [ĐẦY GIỜ]' : ''}
                                </option>
                              );
                            })}
                          </select>
                          {selectedTeacherConflict && (
                            <div className="mt-1 text-[10px] font-semibold text-rose-600 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span>
                                Trùng ca {(selectedTeacherConflict.date || '').split('T')[0]} ({selectedTeacherConflict.shift})
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            <span>{statusMeta.label}</span>
                          </span>
                          {effectiveStatus === 'PENDING_DEAN' && (
                            <div className="mt-1.5">
                              <button
                                type="button"
                                disabled={savingClassId === cls.id}
                                onClick={() => handleWithdrawSubmission(cls.id)}
                                className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                              >
                                Rút trình duyệt
                              </button>
                            </div>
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

        {/* Right: Department Teachers Quota Panel */}
        <div className="lg:col-span-4 rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-gray-100 px-4 py-3.5 bg-gray-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-gray-900">
                Giảng Viên Bộ Môn ({deptTeachers.length})
              </h3>
            </div>
            <span className="text-[11px] text-gray-400">Quỹ giờ định mức</span>
          </div>

          <div className="divide-y divide-gray-100 max-h-[600px] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            {deptTeachers.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">
                Chưa có giảng viên nào thuộc Bộ môn này.
              </div>
            ) : (
              deptTeachers.map((t) => {
                const used = teacherHoursMap[t.id] || 0;
                const max = t.maxTeachingHours ?? 0;
                const remaining = typeof t.remainingHours === 'number' ? t.remainingHours : max - used;
                const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
                const isOver = Boolean(t.isOverloaded) || (max > 0 && used > max);
                const isNear = !isOver && max > 0 && pct >= 85;
                const qualifiedIds = getTeacherQualifiedCourseIds(t);

                return (
                  <div key={t.id} className="p-3.5 space-y-2 hover:bg-gray-50/50 transition">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-xs text-gray-900 flex items-center gap-1.5">
                          <span>{getTeacherDisplayName(t)}</span>
                          {t.academicDegree && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.2 text-[10px] font-bold text-blue-700">
                              {ACADEMIC_DEGREE_SHORT[t.academicDegree] || t.academicDegree}
                            </span>
                          )}
                        </div>
                        {max > 0 && (
                          <div className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                            <Clock className="h-3 w-3" />
                            <span>
                              {remaining >= 0
                                ? `Còn lại: ${remaining} giờ`
                                : `Vượt định mức: ${Math.abs(remaining)} giờ`}
                            </span>
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          isOver ? 'text-rose-600' : isNear ? 'text-amber-600' : 'text-emerald-700'
                        }`}
                      >
                        {max > 0 ? `${used}/${max}h` : `${used}h`}
                      </span>
                    </div>

                    {max > 0 && (
                      <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isOver ? 'bg-rose-500' : isNear ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    {qualifiedIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {qualifiedIds.slice(0, 4).map((cid) => {
                          const crs =
                            t.qualifiedCourses?.find((q) => (q.courseId || q.course?.id) === cid)?.course ||
                            courses.find((c) => c.id === cid);
                          return crs ? (
                            <span
                              key={cid}
                              className="rounded bg-indigo-50 px-1.5 py-0.2 text-[10px] font-medium text-indigo-700"
                            >
                              {crs.code}
                            </span>
                          ) : null;
                        })}
                        {qualifiedIds.length > 4 && (
                          <span className="text-[10px] text-gray-400">+{qualifiedIds.length - 4}</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Modal: Gán Hàng Loạt */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-gray-900">
                  Gán Giảng Viên Hàng Loạt ({selectedClassIds.size} lớp)
                </h3>
              </div>
              <button onClick={() => setShowBulkModal(false)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBulkAssign} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Chọn Giảng Viên Bộ Môn *</label>
                <select
                  required
                  value={bulkTeacherId}
                  onChange={(e) => setBulkTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                >
                  <option value="">-- Chọn Giảng Viên --</option>
                  {deptTeachers.map((t) => {
                    const used = teacherHoursMap[t.id] || 0;
                    const max = t.maxTeachingHours ?? 0;
                    const deg = ACADEMIC_DEGREE_SHORT[t.academicDegree || ''] || '';
                    return (
                      <option key={t.id} value={t.id}>
                        {getTeacherDisplayName(t)}
                        {deg ? ` - ${deg}` : ''}
                        {max > 0 ? ` (${used}/${max}h)` : ` (${used}h)`}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowBulkModal(false)}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={bulkSaving} disabled={!bulkTeacherId}>
                  Xác Nhận Gán
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Kết Quả Rải Lịch Tự Động Bộ Môn */}
      {autoAssignReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-purple-600" />
                <h3 className="text-base font-bold text-gray-900">Kết Quả Tự Động Rải Lịch Bộ Môn</h3>
              </div>
              <button onClick={() => setAutoAssignReport(null)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
                <div className="text-xl font-bold text-emerald-700">
                  {autoAssignReport.assignedCount ?? autoAssignReport.updatedCount ?? autoAssignReport.assignedClasses?.length ?? 0}
                </div>
                <div className="text-emerald-800 font-medium">Lớp xếp thành công</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
                <div className="text-xl font-bold text-amber-700">
                  {autoAssignReport.unassignedCount ?? autoAssignReport.failedClasses?.length ?? 0}
                </div>
                <div className="text-amber-800 font-medium">Lớp bị bỏ qua</div>
              </div>
            </div>

            {Array.isArray(autoAssignReport.failedClasses) && autoAssignReport.failedClasses.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs space-y-1.5 max-h-48 overflow-y-auto">
                <div className="font-bold text-rose-800">Danh sách lớp bị bỏ qua & lý do:</div>
                {autoAssignReport.failedClasses.map((s: any, i: number) => (
                  <div key={i} className="text-rose-700">
                    • <strong>{s.classCode || s.code || s.classId}:</strong> {s.reason || s.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button size="sm" onClick={() => setAutoAssignReport(null)}>
                Đóng Báo Cáo
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
