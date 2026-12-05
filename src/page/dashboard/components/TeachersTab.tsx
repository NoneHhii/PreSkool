import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Teacher,
  type Faculty,
  type Department,
  type Course,
  type Class,
} from '../../../services/academic.service';
import {
  Users,
  AlertCircle,
  CheckCircle,
  X,
  Edit2,
  BookOpen,
  Search,
  Crown,
  Filter,
  Check,
  Briefcase,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  ACADEMIC_DEGREE_LABELS,
  POSITION_LABELS,
  CONTRACT_TYPE_LABELS,
  getTeacherDisplayName,
  getTeacherCode,
  getTeacherDepartmentName,
  getTeacherQualifiedCourseIds,
  estimateClassHours,
} from '../../../utils/academicHelpers';

export default function TeachersTab() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Multi-condition Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [facultyFilter, setFacultyFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [degreeFilter, setDegreeFilter] = useState('');
  const [positionFilter, setPositionFilter] = useState('');
  const [contractFilter, setContractFilter] = useState('');

  // Modal: Chỉnh sửa nhân sự
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [hrForm, setHrForm] = useState({
    facultyId: '',
    departmentId: '',
    academicDegree: '',
    position: 'LECTURER',
    contractType: 'FULL_TIME',
    maxTeachingHours: 270,
  });
  const [hrSaving, setHrSaving] = useState(false);

  // Modal: Chuyên môn Giảng dạy (Qualified Courses)
  const [qualifiedTeacher, setQualifiedTeacher] = useState<Teacher | null>(null);
  const [selectedCourseIds, setSelectedCourseIds] = useState<Set<string>>(new Set());
  const [courseSearch, setCourseSearch] = useState('');
  const [qualifiedSaving, setQualifiedSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [tchRes, facRes, deptRes, crsRes, clsRes] = await Promise.all([
        academicService.getTeachers().catch(() => ({ data: [] })),
        academicService.getFaculties().catch(() => ({ data: [] })),
        academicService.getDepartments().catch(() => ({ data: [] })),
        academicService.getCourses().catch(() => ({ data: [] })),
        academicService.getClasses().catch(() => ({ data: [] })),
      ]);

      const facList = facRes.data || [];
      let deptList = deptRes.data || [];
      if (deptList.length === 0 && facList.some((f) => Array.isArray(f.departments) && f.departments.length > 0)) {
        deptList = facList.flatMap((f) =>
          (f.departments || []).map((d) => ({ ...d, facultyId: d.facultyId || f.id, faculty: d.faculty || f }))
        );
      }

      setTeachers(tchRes.data || []);
      setFaculties(facList);
      setDepartments(deptList);
      setCourses(crsRes.data || []);
      setClasses(clsRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const resolveFaculty = (t: Teacher): Faculty | undefined => {
    if (t.faculty) return t.faculty;
    if (t.facultyId) return faculties.find((f) => f.id === t.facultyId);
    const deptId = t.departmentId || (typeof t.department === 'object' ? t.department?.id : undefined);
    if (deptId) {
      const dept = departments.find((d) => d.id === deptId);
      if (dept) return faculties.find((f) => f.id === dept.facultyId);
    }
    return undefined;
  };

  const resolveDepartmentId = (t: Teacher): string => {
    if (t.departmentId) return t.departmentId;
    if (typeof t.department === 'object' && t.department?.id) return t.department.id;
    return '';
  };

  const getComputedAssignedHours = (t: Teacher): number => {
    if (typeof t.assignedHours === 'number') return t.assignedHours;
    return classes
      .filter((c) => c.teacherId === t.id || c.teacher?.id === t.id)
      .reduce((sum, c) => sum + estimateClassHours(c), 0);
  };

  const filteredDepartments = useMemo(() => {
    if (!facultyFilter) return departments;
    return departments.filter((d) => d.facultyId === facultyFilter);
  }, [departments, facultyFilter]);

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const name = getTeacherDisplayName(t).toLowerCase();
        const code = getTeacherCode(t).toLowerCase();
        const email = (t.user?.email || '').toLowerCase();
        if (!name.includes(term) && !code.includes(term) && !email.includes(term)) return false;
      }
      if (facultyFilter) {
        const fac = resolveFaculty(t);
        if (fac?.id !== facultyFilter && t.facultyId !== facultyFilter) return false;
      }
      if (deptFilter && resolveDepartmentId(t) !== deptFilter) return false;
      if (degreeFilter && t.academicDegree !== degreeFilter) return false;
      if (positionFilter && (t.position || 'LECTURER') !== positionFilter) return false;
      if (contractFilter && (t.contractType || 'FULL_TIME') !== contractFilter) return false;
      return true;
    });
  }, [
    teachers,
    searchTerm,
    facultyFilter,
    deptFilter,
    degreeFilter,
    positionFilter,
    contractFilter,
    faculties,
    departments,
  ]);

  const openEditHrModal = (t: Teacher) => {
    const fac = resolveFaculty(t);
    setEditingTeacher(t);
    setHrForm({
      facultyId: fac?.id || t.facultyId || '',
      departmentId: resolveDepartmentId(t),
      academicDegree: t.academicDegree || '',
      position: t.position || 'LECTURER',
      contractType: t.contractType || 'FULL_TIME',
      maxTeachingHours: t.maxTeachingHours ?? 270,
    });
  };

  const handleSaveHr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) return;
    setHrSaving(true);
    setMessage(null);
    try {
      await academicService.updateTeacher(editingTeacher.id, {
        facultyId: hrForm.facultyId || undefined,
        departmentId: hrForm.departmentId || undefined,
        academicDegree: hrForm.academicDegree || undefined,
        position: hrForm.position,
        contractType: hrForm.contractType,
        maxTeachingHours: Number(hrForm.maxTeachingHours),
      });
      setMessage({
        type: 'success',
        text: `Đã cập nhật thông tin nhân sự cho ${getTeacherDisplayName(editingTeacher)}!`,
      });
      setEditingTeacher(null);
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể cập nhật thông tin giảng viên',
      });
    } finally {
      setHrSaving(false);
    }
  };

  const openQualifiedModal = (t: Teacher) => {
    setQualifiedTeacher(t);
    setSelectedCourseIds(new Set(getTeacherQualifiedCourseIds(t)));
    setCourseSearch('');
  };

  const toggleQualifiedCourse = (courseId: string) => {
    setSelectedCourseIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  };

  const handleSaveQualifiedCourses = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qualifiedTeacher) return;
    setQualifiedSaving(true);
    setMessage(null);
    try {
      await academicService.assignTeacherQualifiedCourses(
        qualifiedTeacher.id,
        Array.from(selectedCourseIds)
      );
      setMessage({
        type: 'success',
        text: `Đã gán ${selectedCourseIds.size} môn chuyên môn giảng dạy cho ${getTeacherDisplayName(qualifiedTeacher)}!`,
      });
      setQualifiedTeacher(null);
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Không thể lưu chuyên môn giảng dạy',
      });
    } finally {
      setQualifiedSaving(false);
    }
  };

  const sortedCoursesForQualifiedModal = useMemo(() => {
    if (!qualifiedTeacher) return courses;
    const tDeptId = resolveDepartmentId(qualifiedTeacher);
    const term = courseSearch.trim().toLowerCase();

    return courses
      .filter((c) => {
        if (!term) return true;
        return c.code.toLowerCase().includes(term) || c.name.toLowerCase().includes(term);
      })
      .sort((a, b) => {
        const aInDept = tDeptId && (a.departmentId === tDeptId || a.department?.id === tDeptId) ? 1 : 0;
        const bInDept = tDeptId && (b.departmentId === tDeptId || b.department?.id === tDeptId) ? 1 : 0;
        if (aInDept !== bInDept) return bInDept - aInDept;
        return a.code.localeCompare(b.code);
      });
  }, [courses, qualifiedTeacher, courseSearch]);

  const hrModalDepartments = useMemo(() => {
    if (!hrForm.facultyId) return departments;
    return departments.filter((d) => d.facultyId === hrForm.facultyId);
  }, [departments, hrForm.facultyId]);

  const resetFilters = () => {
    setSearchTerm('');
    setFacultyFilter('');
    setDeptFilter('');
    setDegreeFilter('');
    setPositionFilter('');
    setContractFilter('');
  };

  const renderPositionBadge = (position?: string) => {
    const pos = position || 'LECTURER';
    if (pos === 'DEAN') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-900">
          <Crown className="h-3 w-3 text-amber-600" />
          <span>Trưởng Khoa</span>
        </span>
      );
    }
    if (pos === 'VICE_DEAN') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-orange-100 border border-orange-200 px-2 py-0.5 text-[11px] font-bold text-orange-800">
          <Crown className="h-3 w-3 text-orange-600" />
          <span>Phó Khoa</span>
        </span>
      );
    }
    if (pos === 'HEAD_OF_DEPARTMENT') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-purple-100 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-800">
          <Crown className="h-3 w-3 text-purple-600" />
          <span>Trưởng Bộ môn</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">
        {POSITION_LABELS[pos] || pos}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Giảng Viên & Chuyên Môn"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Giảng Viên' },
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

      {/* Multi-Condition Filter Bar */}
      <div className="rounded-xl border border-gray-100 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-800">
            <Filter className="h-4 w-4 text-blue-600" />
            <span>Bộ Lọc Nhân Sự Giảng Viên</span>
          </div>
          {(searchTerm || facultyFilter || deptFilter || degreeFilter || positionFilter || contractFilter) && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Xóa tất cả bộ lọc
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tên, Mã GV, Email..."
              className="w-full rounded-lg border border-gray-200 bg-gray-50/60 py-2 pl-8 pr-3 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <select
            value={facultyFilter}
            onChange={(e) => {
              setFacultyFilter(e.target.value);
              setDeptFilter('');
            }}
            className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="">-- Tất cả Khoa --</option>
            {faculties.map((f) => (
              <option key={f.id} value={f.id}>
                {f.code} - {f.name}
              </option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="">-- Tất cả Bộ môn --</option>
            {filteredDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} - {d.name}
              </option>
            ))}
          </select>

          <select
            value={degreeFilter}
            onChange={(e) => setDegreeFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="">-- Học hàm / Học vị --</option>
            {Object.entries(ACADEMIC_DEGREE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="">-- Tất cả Chức vụ --</option>
            {Object.entries(POSITION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={contractFilter}
            onChange={(e) => setContractFilter(e.target.value)}
            className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
          >
            <option value="">-- Loại hợp đồng --</option>
            <option value="FULL_TIME">Cơ hữu (FULL_TIME)</option>
            <option value="VISITING">Thỉnh giảng (VISITING)</option>
          </select>
        </div>
      </div>

      {/* Teachers Table */}
      <div className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-gray-900">
              Danh Sách Giảng Viên ({filteredTeachers.length})
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-gray-600">
            <thead className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-4 py-3">Mã GV</th>
                <th className="px-4 py-3">Họ Tên</th>
                <th className="px-4 py-3">Khoa / Bộ Môn</th>
                <th className="px-4 py-3">Học Vị</th>
                <th className="px-4 py-3">Chức Vụ</th>
                <th className="px-4 py-3">Hợp Đồng</th>
                <th className="px-4 py-3 min-w-[165px]">Giờ Dạy</th>
                <th className="px-4 py-3 text-right">Quản Lý</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    Đang tải danh sách giảng viên...
                  </td>
                </tr>
              ) : filteredTeachers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-400">
                    Không tìm thấy giảng viên phù hợp.
                  </td>
                </tr>
              ) : (
                filteredTeachers.map((t) => {
                  const fac = resolveFaculty(t);
                  const deptName = getTeacherDepartmentName(t, departments);
                  const assignedHours = getComputedAssignedHours(t);
                  const maxHours = t.maxTeachingHours ?? 0;
                  const pct = maxHours > 0 ? Math.min(100, Math.round((assignedHours / maxHours) * 100)) : 0;
                  const isOver = Boolean(t.isOverloaded) || (maxHours > 0 && assignedHours > maxHours);
                  const isNearLimit = !isOver && maxHours > 0 && pct >= 85;
                  const qualifiedCount = getTeacherQualifiedCourseIds(t).length;
                  const contract = t.contractType || '';

                  return (
                    <tr key={t.id} className="hover:bg-gray-50/80 transition">
                      <td className="px-4 py-3 font-mono font-bold text-blue-600">
                        {getTeacherCode(t) || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-900">{getTeacherDisplayName(t)}</div>
                        <div className="text-[11px] text-gray-400">{t.user?.email || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-800">{fac?.name || 'Chưa gán Khoa'}</div>
                        <div className="text-[11px] text-purple-700 font-medium">{deptName}</div>
                      </td>
                      <td className="px-4 py-3">
                        {t.academicDegree ? (
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                            {ACADEMIC_DEGREE_LABELS[t.academicDegree] || t.academicDegree}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{renderPositionBadge(t.position)}</td>
                      <td className="px-4 py-3">
                        {contract ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                              contract === 'VISITING'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            <Briefcase className="h-3 w-3" />
                            <span>{CONTRACT_TYPE_LABELS[contract] || contract}</span>
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {maxHours > 0 ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span
                                className={`font-bold ${
                                  isOver
                                    ? 'text-rose-600'
                                    : isNearLimit
                                    ? 'text-amber-700'
                                    : 'text-gray-800'
                                }`}
                              >
                                {assignedHours} / {maxHours} giờ
                              </span>
                              <span className="text-gray-400">{pct}%</span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isOver
                                    ? 'bg-rose-500'
                                    : isNearLimit
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-400">{assignedHours} giờ (Chưa đặt định mức)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openQualifiedModal(t)}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                            title="Gán các môn giảng viên đủ năng lực giảng dạy"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Chuyên môn ({qualifiedCount})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditHrModal(t)}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition cursor-pointer"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Sửa nhân sự</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Chỉnh Sửa Nhân Sự */}
      {editingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-gray-900">Chỉnh Sửa Nhân Sự Giảng Viên</h3>
                <p className="text-xs text-gray-500">
                  {getTeacherDisplayName(editingTeacher)} ({getTeacherCode(editingTeacher) || editingTeacher.user?.email})
                </p>
              </div>
              <button
                onClick={() => setEditingTeacher(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHr} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Khoa / Viện Trực Thuộc</label>
                  <SearchableSelect
                    minItemsForSearch={0}
                    value={hrForm.facultyId}
                    onChange={(val) => setHrForm({ ...hrForm, facultyId: val, departmentId: '' })}
                    placeholder="-- Chưa chọn Khoa --"
                    searchPlaceholder="Tìm theo mã hoặc tên khoa..."
                    options={[
                      { value: '', label: '-- Chưa chọn Khoa --' },
                      ...faculties.map((f) => ({
                        value: f.id,
                        label: `${f.code} - ${f.name}`,
                      })),
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Bộ Môn</label>
                  <SearchableSelect
                    minItemsForSearch={0}
                    value={hrForm.departmentId}
                    onChange={(val) => setHrForm({ ...hrForm, departmentId: val })}
                    placeholder="-- Chưa chọn Bộ môn --"
                    searchPlaceholder="Tìm theo mã hoặc tên bộ môn..."
                    options={[
                      { value: '', label: '-- Chưa chọn Bộ môn --' },
                      ...hrModalDepartments.map((d) => ({
                        value: d.id,
                        label: `${d.code} - ${d.name}`,
                      })),
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Học Hàm / Học Vị</label>
                  <select
                    value={hrForm.academicDegree}
                    onChange={(e) => setHrForm({ ...hrForm, academicDegree: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value="">-- Chưa chọn --</option>
                    {Object.entries(ACADEMIC_DEGREE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Chức Vụ</label>
                  <select
                    value={hrForm.position}
                    onChange={(e) => setHrForm({ ...hrForm, position: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    {Object.entries(POSITION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Loại Hợp Đồng</label>
                  <select
                    value={hrForm.contractType}
                    onChange={(e) => setHrForm({ ...hrForm, contractType: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  >
                    <option value="FULL_TIME">Cơ hữu (FULL_TIME)</option>
                    <option value="VISITING">Thỉnh giảng (VISITING)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Định Mức Giờ Dạy / Kỳ *</label>
                  <input
                    required
                    type="number"
                    min={30}
                    max={1000}
                    value={hrForm.maxTeachingHours}
                    onChange={(e) => setHrForm({ ...hrForm, maxTeachingHours: Number(e.target.value) })}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setEditingTeacher(null)}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={hrSaving}>
                  Lưu Thay Đổi
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Chuyên Môn Giảng Dạy (Qualified Courses) */}
      {qualifiedTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-gray-100 flex flex-col max-h-[88vh] overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Chuyên Môn Giảng Dạy (Qualified Courses)
                  </h3>
                  <p className="text-xs text-gray-500">
                    {getTeacherDisplayName(qualifiedTeacher)} — {getTeacherDepartmentName(qualifiedTeacher, departments)}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setQualifiedTeacher(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQualifiedCourses} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-gray-400" />
                  <input
                    type="text"
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Tìm theo mã môn hoặc tên môn..."
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/60 py-1.5 pl-8 pr-3 text-xs text-gray-800 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
                <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-100">
                  Đã chọn: {selectedCourseIds.size} môn
                </span>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2 [scrollbar-width:thin]">
                {sortedCoursesForQualifiedModal.length === 0 ? (
                  <div className="py-10 text-center text-xs text-gray-400">
                    Không tìm thấy môn học nào.
                  </div>
                ) : (
                  sortedCoursesForQualifiedModal.map((course) => {
                    const checked = selectedCourseIds.has(course.id);
                    const tDeptId = resolveDepartmentId(qualifiedTeacher);
                    const isDeptCourse =
                      Boolean(tDeptId) && (course.departmentId === tDeptId || course.department?.id === tDeptId);
                    const deptName =
                      course.department?.name ||
                      departments.find((d) => d.id === course.departmentId)?.name;

                    return (
                      <label
                        key={course.id}
                        className={`flex items-center justify-between rounded-xl border p-3 transition cursor-pointer ${
                          checked
                            ? 'border-indigo-300 bg-indigo-50/50'
                            : 'border-gray-100 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-5 w-5 items-center justify-center rounded border transition ${
                              checked
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-gray-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleQualifiedCourse(course.id)}
                            className="sr-only"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-xs text-blue-700">{course.code}</span>
                              <span className="font-semibold text-xs text-gray-900">{course.name}</span>
                              {isDeptCourse && (
                                <span className="rounded bg-purple-100 px-1.5 py-0.2 text-[10px] font-bold text-purple-800">
                                  Gợi ý: Môn thuộc Bộ môn
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-400 mt-0.5">
                              {course.credits} Tín chỉ{deptName ? ` • ${deptName}` : ''}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="p-4 border-t border-gray-100 bg-gray-50/70 flex items-center justify-end gap-2 shrink-0">
                <Button type="button" variant="outline" onClick={() => setQualifiedTeacher(null)}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={qualifiedSaving} className="bg-indigo-600 hover:bg-indigo-700">
                  Lưu Chuyên Môn ({selectedCourseIds.size} môn)
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
