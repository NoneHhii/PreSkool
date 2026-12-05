import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Course,
  type Department,
  type Faculty,
} from '../../../services/academic.service';
import { BookOpen, AlertCircle, CheckCircle, X, Edit2, GitBranch, Trash2 } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import DataTable, { type Column, type DataTableFilter } from '../../../components/common/DataTable';
import StatusBadge from '../../../components/common/StatusBadge';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import { getApiErrorMessage } from '../../../utils/apiError';

const normalizeCode = (s: string) => s.trim().toUpperCase();
const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export default function CoursesTab() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  const [selectedFormFacultyId, setSelectedFormFacultyId] = useState('');
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    credits: 3,
    theoryCredits: 2,
    practiceCredits: 1,
    departmentId: '',
    description: '',
    prerequisites: [] as string[],
  });
  const [submitLoading, setSubmitLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [coursesRes, deptRes, facRes] = await Promise.all([
        academicService.getCourses().catch(() => ({ data: [] })),
        academicService.getDepartments().catch(() => ({ data: [] })),
        academicService.getFaculties().catch(() => ({ data: [] })),
      ]);
      const facList = facRes.data || [];
      let deptList = deptRes.data || [];
      if (deptList.length === 0 && facList.some((f) => Array.isArray(f.departments) && f.departments.length > 0)) {
        deptList = facList.flatMap((f) =>
          (f.departments || []).map((d) => ({ ...d, facultyId: d.facultyId || f.id, faculty: d.faculty || f }))
        );
      }

      setCourses(coursesRes.data || []);
      setDepartments(deptList);
      setFaculties(facList);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const resolveDepartment = (course: Course) => {
    if (course.department) return course.department;
    if (course.departmentId) return departments.find((d) => d.id === course.departmentId);
    return undefined;
  };

  const duplicateCourseCode = useMemo(() => {
    const code = normalizeCode(formData.code);
    if (!code) return null;
    return courses.find(
      (c) => c.id !== editingCourse?.id && normalizeCode(c.code || '') === code
    ) || null;
  }, [courses, editingCourse?.id, formData.code]);

  const duplicateCourseName = useMemo(() => {
    const name = normalizeName(formData.name);
    if (!name) return null;
    return courses.find(
      (c) => c.id !== editingCourse?.id && normalizeName(c.name || '') === name
    ) || null;
  }, [courses, editingCourse?.id, formData.name]);

  const openCreateModal = () => {
    setEditingCourse(null);
    setSelectedFormFacultyId('');
    setFormData({
      code: '',
      name: '',
      credits: 3,
      theoryCredits: 2,
      practiceCredits: 1,
      departmentId: '',
      description: '',
      prerequisites: [],
    });
    setModalError(null);
    setShowModal(true);
  };

  const openEditModal = (course: Course) => {
    const dept = resolveDepartment(course);
    const total = Number(course.credits || 3);
    const theory =
      course.theoryCredits !== undefined ? Number(course.theoryCredits) : Math.max(0, total);
    const practice =
      course.practiceCredits !== undefined ? Number(course.practiceCredits) : 0;
    setEditingCourse(course);
    setSelectedFormFacultyId(dept?.facultyId || '');
    setFormData({
      code: course.code,
      name: course.name,
      credits: total,
      theoryCredits: theory,
      practiceCredits: practice,
      departmentId: course.departmentId || dept?.id || '',
      description: course.description || '',
      prerequisites: Array.isArray(course.prerequisites) ? course.prerequisites : [],
    });
    setModalError(null);
    setShowModal(true);
  };

  const handleDeleteCourse = async (course: Course) => {
    if (!window.confirm(`Xóa môn học "${course.code} - ${course.name}"?`)) return;
    setMessage(null);
    try {
      await academicService.deleteCourse(course.id);
      setMessage({ type: 'success', text: `Đã xóa môn học ${course.code}.` });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể xóa môn học ${course.code}.`),
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (duplicateCourseCode) {
      setModalError(`Mã môn học "${duplicateCourseCode.code}" đã tồn tại (${duplicateCourseCode.name}).`);
      return;
    }
    if (duplicateCourseName) {
      setModalError(`Tên môn học "${duplicateCourseName.name}" đã tồn tại (mã ${duplicateCourseName.code}).`);
      return;
    }
    if (Number(formData.theoryCredits) + Number(formData.practiceCredits) !== Number(formData.credits)) {
      setModalError(
        `Tổng Tín chỉ Lý thuyết (${formData.theoryCredits}) + Thực hành (${formData.practiceCredits}) phải bằng Tổng số Tín chỉ (${formData.credits}).`
      );
      return;
    }

    setSubmitLoading(true);
    setMessage(null);
    try {
      const payload = {
        ...formData,
        code: formData.code.trim(),
        name: formData.name.trim().replace(/\s+/g, ' '),
        credits: Number(formData.credits),
        theoryCredits: Number(formData.theoryCredits),
        practiceCredits: Number(formData.practiceCredits),
        prerequisites: formData.prerequisites,
        departmentId: formData.departmentId || undefined,
      };
      if (editingCourse) {
        await academicService.updateCourse(editingCourse.id, payload);
        setMessage({ type: 'success', text: `Cập nhật Môn học ${payload.code} thành công!` });
      } else {
        await academicService.createCourse(payload);
        setMessage({ type: 'success', text: 'Tạo Môn học mới thành công!' });
      }
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      setModalError(getApiErrorMessage(err, 'Không thể lưu Môn học'));
    } finally {
      setSubmitLoading(false);
    }
  };

  const departmentOptionsForForm = useMemo(() => {
    const filtered = selectedFormFacultyId
      ? departments.filter((d) => d.facultyId === selectedFormFacultyId)
      : departments;
    return filtered.map((d) => {
      const fac = d.faculty || faculties.find((f) => f.id === d.facultyId);
      return {
        value: d.id,
        label: `${d.code} - ${d.name}`,
        subLabel: fac ? `Khoa: ${fac.name}` : undefined,
      };
    });
  }, [departments, faculties, selectedFormFacultyId]);

  const columns: Column<Course>[] = [
    {
      key: 'code',
      header: 'Mã Môn Học',
      sortable: true,
      sortValue: (row) => row.code,
      render: (row) => (
        <span className="font-semibold text-blue-600">{row.code}</span>
      ),
    },
    {
      key: 'name',
      header: 'Tên Môn Học',
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => <span className="font-medium text-gray-900">{row.name}</span>,
    },
    {
      key: 'department',
      header: 'Bộ Môn Phụ Trách',
      sortable: true,
      sortValue: (row) => resolveDepartment(row)?.name || '',
      searchValue: (row) => {
        const d = resolveDepartment(row);
        const f = d ? d.faculty || faculties.find((fac) => fac.id === d.facultyId) : undefined;
        return `${d?.code || ''} ${d?.name || ''} ${f?.name || ''}`;
      },
      render: (row) => {
        const dept = resolveDepartment(row);
        if (!dept) {
          return <span className="text-[11px] text-gray-400 italic">Chưa gán Bộ môn</span>;
        }
        const fac = dept.faculty || faculties.find((f) => f.id === dept.facultyId);
        return (
          <div>
            <span className="inline-flex items-center gap-1 rounded bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-800 border border-purple-100">
              <GitBranch className="h-3 w-3 text-purple-600" />
              <span>{dept.name}</span>
            </span>
            {fac && <div className="text-[10px] text-gray-400 mt-0.5">{fac.name}</div>}
          </div>
        );
      },
    },
    {
      key: 'credits',
      header: 'Tín Chỉ (LT/TH)',
      sortable: true,
      sortValue: (row) => row.credits,
      render: (row) => (
        <div>
          <span className="inline-flex items-center rounded-md bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            {row.credits} TC
          </span>
          {(row.theoryCredits !== undefined || row.practiceCredits !== undefined) && (
            <div className="text-[10px] text-gray-400 mt-0.5">
              {row.theoryCredits ?? row.credits} LT • {row.practiceCredits ?? 0} TH
            </div>
          )}
          {row.prerequisites && row.prerequisites.length > 0 && (
            <div className="text-[10px] font-mono text-amber-700 mt-0.5">
              TQ: {row.prerequisites.join(', ')}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'description',
      header: 'Mô Tả Học Phần',
      render: (row) => <span className="text-gray-500 truncate max-w-xs block">{row.description || '-'}</span>,
    },
    {
      key: 'status',
      header: 'Trạng Thái',
      render: (row) =>
        (row as any).isActive === false ? (
          <StatusBadge status="Inactive" label="Ngừng giảng dạy" />
        ) : (
          <StatusBadge status="Active" label="Đang giảng dạy" />
        ),
    },
    {
      key: 'actions',
      header: 'Thao Tác',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditModal(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 transition cursor-pointer"
          >
            <Edit2 className="h-3.5 w-3.5" />
            <span>Sửa</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteCourse(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            title="Xóa môn học"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const filters: DataTableFilter<Course>[] = useMemo(() => {
    const list: DataTableFilter<Course>[] = [];
    if (faculties.length > 0) {
      list.push({
        key: 'facultyId',
        label: 'Khoa / Viện',
        options: faculties.map((f) => ({ value: f.id, label: `${f.code} - ${f.name}` })),
        match: (row, val) => {
          const dept = resolveDepartment(row);
          return dept?.facultyId === val;
        },
      });
    }
    if (departments.length > 0) {
      list.push({
        key: 'departmentId',
        label: 'Bộ Môn Phụ Trách',
        options: departments.map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` })),
        match: (row, val) => (row.departmentId || row.department?.id) === val,
      });
    }
    return list;
  }, [faculties, departments]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Môn Học (Subjects / Courses)"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Courses' },
        ]}
        actionLabel="Thêm Môn Học Mới"
        onActionClick={openCreateModal}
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

      {/* Modal tạo mới / chỉnh sửa */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {editingCourse ? 'Cập Nhật Môn Học' : 'Thêm Môn Học Mới'}
                  </h3>
                  <p className="text-xs text-gray-500">Cấu hình môn học và gán Bộ môn quản lý</p>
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
              {modalError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Mã Môn Học *</label>
                  <input
                    required
                    value={formData.code}
                    onChange={(e) => {
                      setFormData({ ...formData, code: e.target.value });
                      if (modalError) setModalError(null);
                    }}
                    type="text"
                    placeholder="Ví dụ: CS101, SE202..."
                    className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                      duplicateCourseCode
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                        : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white'
                    }`}
                  />
                  {duplicateCourseCode && (
                    <p className="text-[11px] font-medium text-rose-600">
                      Trùng mã với môn {duplicateCourseCode.code} ({duplicateCourseCode.name}).
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Tổng Số Tín Chỉ *</label>
                  <input
                    required
                    value={formData.credits}
                    onChange={(e) => {
                      const nextCredits = Number(e.target.value);
                      setFormData((prev) => ({
                        ...prev,
                        credits: nextCredits,
                        theoryCredits: Math.max(0, nextCredits - prev.practiceCredits),
                      }));
                    }}
                    type="number"
                    min={1}
                    max={10}
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Tín Chỉ Lý Thuyết *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={10}
                    value={formData.theoryCredits}
                    onChange={(e) =>
                      setFormData({ ...formData, theoryCredits: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Tín Chỉ Thực Hành *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={10}
                    value={formData.practiceCredits}
                    onChange={(e) =>
                      setFormData({ ...formData, practiceCredits: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">
                  Học Phần Tiên Quyết (Tùy chọn)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {formData.prerequisites.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-mono font-semibold text-amber-800"
                    >
                      {code}
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            prerequisites: prev.prerequisites.filter((p) => p !== code),
                          }))
                        }
                        className="text-amber-600 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <SearchableSelect
                  minItemsForSearch={0}
                  value=""
                  onChange={(code) => {
                    if (!code) return;
                    setFormData((prev) =>
                      prev.prerequisites.includes(code)
                        ? prev
                        : { ...prev, prerequisites: [...prev.prerequisites, code] }
                    );
                  }}
                  placeholder="+ Thêm môn tiên quyết..."
                  searchPlaceholder="Gõ mã hoặc tên môn tiên quyết..."
                  options={courses
                    .filter((c) => c.id !== editingCourse?.id && !formData.prerequisites.includes(c.code))
                    .map((c) => ({
                      value: c.code,
                      label: `${c.code} - ${c.name}`,
                    }))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Môn Học *</label>
                <input
                  required
                  value={formData.name}
                  onChange={(e) => {
                    setFormData({ ...formData, name: e.target.value });
                    if (modalError) setModalError(null);
                  }}
                  type="text"
                  placeholder="Nhập môn Lập trình, Cấu trúc dữ liệu..."
                  className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                    duplicateCourseName
                      ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                      : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white'
                  }`}
                />
                {duplicateCourseName && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Tên môn học đã tồn tại (mã {duplicateCourseName.code}).
                  </p>
                )}
              </div>

              {/* Chọn Khoa -> Lọc Bộ Môn quản lý */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Lọc Theo Khoa (Tùy chọn)</label>
                  <SearchableSelect
                    minItemsForSearch={0}
                    value={selectedFormFacultyId}
                    onChange={(val) => {
                      setSelectedFormFacultyId(val);
                      setFormData((prev) => ({ ...prev, departmentId: '' }));
                    }}
                    placeholder="-- Tất cả Khoa --"
                    searchPlaceholder="Tìm theo mã hoặc tên khoa..."
                    options={[
                      { value: '', label: '-- Tất cả Khoa --' },
                      ...faculties.map((f) => ({
                        value: f.id,
                        label: `${f.code} - ${f.name}`,
                      })),
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Bộ Môn Quản Lý</label>
                  <SearchableSelect
                    minItemsForSearch={0}
                    options={[
                      { value: '', label: '-- Chưa gán Bộ môn --' },
                      ...departmentOptionsForForm,
                    ]}
                    value={formData.departmentId}
                    onChange={(val) => setFormData({ ...formData, departmentId: val })}
                    placeholder="-- Chọn Bộ Môn --"
                    searchPlaceholder="Gõ tên hoặc mã bộ môn..."
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mô Tả Học Phần</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                  placeholder="Mô tả nội dung môn học, chuẩn đầu ra..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none resize-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={Boolean(duplicateCourseCode) || Boolean(duplicateCourseName)}
                  isLoading={submitLoading}
                >
                  {editingCourse ? 'Cập Nhật Môn Học' : 'Lưu Môn Học'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DataTable
        title="Danh Sách Môn Học"
        data={courses}
        columns={columns}
        keyExtractor={(row) => row.id}
        isLoading={loading}
        filters={filters}
        emptyMessage="Chưa có môn học nào trong hệ thống."
      />
    </div>
  );
}
