import React, { useState, useEffect, useMemo } from 'react';
import {
  academicService,
  type Faculty,
  type Department,
  type Teacher,
} from '../../../services/academic.service';
import {
  Building2,
  AlertCircle,
  CheckCircle,
  X,
  Users,
  Layers,
  Crown,
  Plus,
  Edit2,
  Trash2,
  ChevronRight,
  GitBranch,
} from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import DataTable, { type Column } from '../../../components/common/DataTable';
import StatusBadge from '../../../components/common/StatusBadge';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import { ACADEMIC_DEGREE_SHORT, getTeacherDisplayName } from '../../../utils/academicHelpers';
import { getApiErrorMessage } from '../../../utils/apiError';

const normalizeCode = (s: string) => s.trim().toUpperCase();
const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export default function FacultiesTab() {
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewLevel, setViewLevel] = useState<'FACULTIES' | 'DEPARTMENTS'>('FACULTIES');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Faculty Modal
  const [showFacultyModal, setShowFacultyModal] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState<Faculty | null>(null);
  const [facultyForm, setFacultyForm] = useState({ code: '', name: '', description: '' });
  const [facultySubmitLoading, setFacultySubmitLoading] = useState(false);
  const [facultyModalError, setFacultyModalError] = useState<string | null>(null);

  // Faculty Leadership Modal (Dean & Vice Dean)
  const [leadershipFaculty, setLeadershipFaculty] = useState<Faculty | null>(null);
  const [deanId, setDeanId] = useState('');
  const [viceDeanId, setViceDeanId] = useState('');
  const [leadershipSaving, setLeadershipSaving] = useState(false);

  // Create / Edit Department Modal
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptForm, setDeptForm] = useState({ code: '', name: '', facultyId: '', description: '' });
  const [deptSubmitLoading, setDeptSubmitLoading] = useState(false);
  const [deptModalError, setDeptModalError] = useState<string | null>(null);

  // Assign Department Head Modal
  const [headModalDept, setHeadModalDept] = useState<Department | null>(null);
  const [selectedHeadId, setSelectedHeadId] = useState('');
  const [headSaving, setHeadSaving] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [facRes, deptRes, tchRes] = await Promise.all([
        academicService.getFaculties().catch(() => ({ data: [] })),
        academicService.getDepartments().catch(() => ({ data: [] })),
        academicService.getTeachers().catch(() => ({ data: [] })),
      ]);

      const facList = facRes.data || [];
      let deptList = deptRes.data || [];
      // If faculties embed departments and /departments returned empty, flatten them
      if (deptList.length === 0 && facList.some((f) => Array.isArray(f.departments) && f.departments.length > 0)) {
        deptList = facList.flatMap((f) =>
          (f.departments || []).map((d) => ({ ...d, facultyId: d.facultyId || f.id, faculty: d.faculty || f }))
        );
      }

      setFaculties(facList);
      setDepartments(deptList);
      setTeachers(tchRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getDepartmentsForFaculty = (facultyId: string) =>
    departments.filter((d) => d.facultyId === facultyId);

  const getTeachersForFaculty = (facultyId: string) => {
    const deptIds = new Set(getDepartmentsForFaculty(facultyId).map((d) => d.id));
    return teachers.filter(
      (t) =>
        t.facultyId === facultyId ||
        (t.departmentId && deptIds.has(t.departmentId)) ||
        (typeof t.department === 'object' && t.department?.facultyId === facultyId)
    );
  };

  const getTeachersForDepartment = (dept: Department) =>
    teachers.filter(
      (t) =>
        t.departmentId === dept.id ||
        (typeof t.department === 'object' && t.department?.id === dept.id)
    );

  const findTeacherById = (id?: string) => (id ? teachers.find((t) => t.id === id) : undefined);

  const duplicateFacultyCode = useMemo(() => {
    const code = normalizeCode(facultyForm.code);
    if (!code) return null;
    return (
      faculties.find(
        (f) => f.id !== editingFaculty?.id && normalizeCode(f.code || '') === code
      ) || null
    );
  }, [faculties, editingFaculty?.id, facultyForm.code]);

  const duplicateFacultyName = useMemo(() => {
    const name = normalizeName(facultyForm.name);
    if (!name) return null;
    return (
      faculties.find(
        (f) => f.id !== editingFaculty?.id && normalizeName(f.name || '') === name
      ) || null
    );
  }, [faculties, editingFaculty?.id, facultyForm.name]);

  const duplicateDeptCode = useMemo(() => {
    const code = normalizeCode(deptForm.code);
    if (!code) return null;
    return (
      departments.find((d) => d.id !== editingDept?.id && normalizeCode(d.code || '') === code) ||
      null
    );
  }, [departments, editingDept?.id, deptForm.code]);

  const duplicateDeptName = useMemo(() => {
    const name = normalizeName(deptForm.name);
    if (!name) return null;
    return (
      departments.find(
        (d) =>
          d.id !== editingDept?.id &&
          (!deptForm.facultyId || d.facultyId === deptForm.facultyId) &&
          normalizeName(d.name || '') === name
      ) || null
    );
  }, [departments, editingDept?.id, deptForm.facultyId, deptForm.name]);

  const openCreateFacultyModal = () => {
    setEditingFaculty(null);
    setFacultyForm({ code: '', name: '', description: '' });
    setFacultyModalError(null);
    setShowFacultyModal(true);
  };

  const openEditFacultyModal = (fac: Faculty) => {
    setEditingFaculty(fac);
    setFacultyForm({
      code: fac.code,
      name: fac.name,
      description: fac.description || '',
    });
    setFacultyModalError(null);
    setShowFacultyModal(true);
  };

  const handleDeleteFaculty = async (fac: Faculty) => {
    if (!window.confirm(`Xóa Khoa "${fac.name} (${fac.code})"?`)) return;
    setMessage(null);
    try {
      await academicService.deleteFaculty(fac.id);
      setMessage({ type: 'success', text: `Đã xóa Khoa ${fac.name}.` });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể xóa Khoa ${fac.name}.`),
      });
    }
  };

  // Create / Update Faculty
  const handleCreateFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFacultyModalError(null);

    if (duplicateFacultyCode) {
      setFacultyModalError(
        `Mã khoa "${duplicateFacultyCode.code}" đã tồn tại (${duplicateFacultyCode.name}).`
      );
      return;
    }
    if (duplicateFacultyName) {
      setFacultyModalError(
        `Tên khoa "${duplicateFacultyName.name}" đã tồn tại (mã ${duplicateFacultyName.code}).`
      );
      return;
    }

    setFacultySubmitLoading(true);
    setMessage(null);
    try {
      const payload = {
        ...facultyForm,
        code: facultyForm.code.trim(),
        name: facultyForm.name.trim().replace(/\s+/g, ' '),
      };
      if (editingFaculty) {
        await academicService.updateFaculty(editingFaculty.id, payload);
        setMessage({ type: 'success', text: `Đã cập nhật Khoa ${payload.name}!` });
      } else {
        await academicService.createFaculty(payload);
        setMessage({ type: 'success', text: 'Tạo Khoa mới thành công!' });
      }
      setFacultyForm({ code: '', name: '', description: '' });
      setEditingFaculty(null);
      setShowFacultyModal(false);
      fetchData();
    } catch (err: any) {
      setFacultyModalError(getApiErrorMessage(err, 'Không thể lưu thông tin Khoa'));
    } finally {
      setFacultySubmitLoading(false);
    }
  };

  // Open Leadership Modal
  const openLeadershipModal = (fac: Faculty) => {
    setLeadershipFaculty(fac);
    setDeanId(fac.deanId || fac.dean?.id || '');
    setViceDeanId(fac.viceDeanId || fac.viceDean?.id || '');
  };

  const handleSaveLeadership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadershipFaculty) return;
    if (deanId && viceDeanId && deanId === viceDeanId) {
      setMessage({
        type: 'error',
        text: 'Trưởng Khoa và Phó Khoa không được là cùng một giảng viên.',
      });
      return;
    }
    setLeadershipSaving(true);
    setMessage(null);
    try {
      await academicService.assignFacultyLeadership(leadershipFaculty.id, {
        deanId: deanId || null,
        viceDeanId: viceDeanId || null,
      });
      setMessage({ type: 'success', text: `Đã cập nhật Lãnh đạo Khoa ${leadershipFaculty.name}!` });
      setLeadershipFaculty(null);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể chỉ định lãnh đạo Khoa' });
    } finally {
      setLeadershipSaving(false);
    }
  };

  // Department CRUD
  const openCreateDeptModal = (defaultFacultyId?: string) => {
    setEditingDept(null);
    setDeptForm({
      code: '',
      name: '',
      facultyId: defaultFacultyId || selectedFacultyId || faculties[0]?.id || '',
      description: '',
    });
    setDeptModalError(null);
    setShowDeptModal(true);
  };

  const openEditDeptModal = (dept: Department) => {
    setEditingDept(dept);
    setDeptForm({
      code: dept.code,
      name: dept.name,
      facultyId: dept.facultyId,
      description: dept.description || '',
    });
    setDeptModalError(null);
    setShowDeptModal(true);
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptModalError(null);

    if (duplicateDeptCode) {
      setDeptModalError(
        `Mã bộ môn "${duplicateDeptCode.code}" đã tồn tại (${duplicateDeptCode.name}).`
      );
      return;
    }
    if (duplicateDeptName) {
      setDeptModalError(
        `Tên bộ môn "${duplicateDeptName.name}" đã tồn tại trong khoa này (mã ${duplicateDeptName.code}).`
      );
      return;
    }

    setDeptSubmitLoading(true);
    setMessage(null);
    try {
      const payload = {
        ...deptForm,
        code: deptForm.code.trim(),
        name: deptForm.name.trim().replace(/\s+/g, ' '),
      };
      if (editingDept) {
        await academicService.updateDepartment(editingDept.id, payload);
        setMessage({ type: 'success', text: `Đã cập nhật Bộ môn ${payload.name}!` });
      } else {
        await academicService.createDepartment(payload);
        setMessage({ type: 'success', text: `Tạo Bộ môn ${payload.name} thành công!` });
      }
      setShowDeptModal(false);
      fetchData();
    } catch (err: any) {
      setDeptModalError(getApiErrorMessage(err, 'Không thể lưu Bộ môn'));
    } finally {
      setDeptSubmitLoading(false);
    }
  };

  const handleDeleteDepartment = async (dept: Department) => {
    if (!window.confirm(`Bạn có chắc muốn xóa Bộ môn "${dept.name}"?`)) return;
    setMessage(null);
    try {
      await academicService.deleteDepartment(dept.id);
      setMessage({ type: 'success', text: `Đã xóa Bộ môn ${dept.name}.` });
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể xóa Bộ môn (có thể đang có GV/Môn học).' });
    }
  };

  // Department Head Assignment
  const openAssignHeadModal = (dept: Department) => {
    setHeadModalDept(dept);
    setSelectedHeadId(dept.headId || dept.head?.id || '');
  };

  const handleSaveDepartmentHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!headModalDept) return;
    setHeadSaving(true);
    setMessage(null);
    try {
      await academicService.assignDepartmentHead(headModalDept.id, selectedHeadId || null);
      setMessage({ type: 'success', text: `Đã chỉ định Trưởng Bộ môn ${headModalDept.name}!` });
      setHeadModalDept(null);
      fetchData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Không thể chỉ định Trưởng Bộ môn' });
    } finally {
      setHeadSaving(false);
    }
  };

  const displayedDepartments = useMemo(() => {
    if (!selectedFacultyId) return departments;
    return departments.filter((d) => d.facultyId === selectedFacultyId);
  }, [departments, selectedFacultyId]);

  const facultyColumns: Column<Faculty>[] = [
    {
      key: 'code',
      header: 'Mã Khoa',
      sortable: true,
      sortValue: (row) => row.code,
      render: (row) => (
        <button
          type="button"
          onClick={() => {
            setSelectedFacultyId(row.id);
            setViewLevel('DEPARTMENTS');
          }}
          className="font-semibold text-blue-600 hover:underline cursor-pointer flex items-center gap-1"
          title="Xem Bộ môn trực thuộc Khoa này"
        >
          <span>{row.code}</span>
          <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
        </button>
      ),
    },
    {
      key: 'name',
      header: 'Tên Khoa / Viện',
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => (
        <div>
          <div className="font-semibold text-gray-900">{row.name}</div>
          {row.description && <div className="text-[11px] text-gray-400 truncate max-w-xs">{row.description}</div>}
        </div>
      ),
    },
    {
      key: 'leadership',
      header: 'Trưởng Khoa / Phó Khoa',
      render: (row) => {
        const dean = row.dean || findTeacherById(row.deanId ?? undefined) || teachers.find((t) => t.facultyId === row.id && t.position === 'DEAN');
        const viceDean = row.viceDean || findTeacherById(row.viceDeanId ?? undefined) || teachers.find((t) => t.facultyId === row.id && t.position === 'VICE_DEAN');
        if (!dean && !viceDean) {
          return <span className="text-[11px] text-amber-600 italic">Chưa chỉ định</span>;
        }
        return (
          <div className="space-y-1">
            {dean && (
              <div className="flex items-center gap-1 text-xs">
                <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">TK</span>
                <span className="font-semibold text-gray-800">{getTeacherDisplayName(dean)}</span>
              </div>
            )}
            {viceDean && (
              <div className="flex items-center gap-1 text-xs">
                <span className="rounded bg-blue-100 px-1.5 py-0.2 text-[10px] font-bold text-blue-800">PK</span>
                <span className="text-gray-700">{getTeacherDisplayName(viceDean)}</span>
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'departments',
      header: 'Số Bộ Môn',
      sortable: true,
      sortValue: (row) => row._count?.departments ?? getDepartmentsForFaculty(row.id).length,
      render: (row) => {
        const count = row._count?.departments ?? getDepartmentsForFaculty(row.id).length;
        return (
          <button
            type="button"
            onClick={() => {
              setSelectedFacultyId(row.id);
              setViewLevel('DEPARTMENTS');
            }}
            className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100 border border-purple-200 cursor-pointer transition"
          >
            <Layers className="h-3 w-3" />
            <span>{count} Bộ môn</span>
          </button>
        );
      },
    },
    {
      key: 'teachers',
      header: 'Số Giảng Viên',
      sortable: true,
      sortValue: (row) => row._count?.teachers ?? getTeachersForFaculty(row.id).length,
      render: (row) => {
        const count = row._count?.teachers ?? getTeachersForFaculty(row.id).length;
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <Users className="h-3 w-3" />
            <span>{count} GV</span>
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Trạng Thái',
      render: () => <StatusBadge status="Active" label="Hoạt động" />,
    },
    {
      key: 'actions',
      header: 'Quản Trị',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => openLeadershipModal(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition cursor-pointer"
          >
            <Crown className="h-3.5 w-3.5 text-amber-600" />
            <span>Lãnh đạo</span>
          </button>
          <button
            type="button"
            onClick={() => openEditFacultyModal(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition cursor-pointer"
            title="Chỉnh sửa Khoa"
          >
            <Edit2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeleteFaculty(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            title="Xóa Khoa"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const departmentColumns: Column<Department>[] = [
    {
      key: 'code',
      header: 'Mã Bộ Môn',
      sortable: true,
      sortValue: (row) => row.code,
      render: (row) => <span className="font-mono font-bold text-purple-700">{row.code}</span>,
    },
    {
      key: 'name',
      header: 'Tên Bộ Môn',
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => (
        <div>
          <div className="font-semibold text-gray-900">{row.name}</div>
          {row.description && <div className="text-[11px] text-gray-400 truncate max-w-xs">{row.description}</div>}
        </div>
      ),
    },
    {
      key: 'faculty',
      header: 'Khoa Trực Thuộc',
      sortable: true,
      sortValue: (row) => row.faculty?.name || faculties.find((f) => f.id === row.facultyId)?.name || '',
      render: (row) => {
        const fac = row.faculty || faculties.find((f) => f.id === row.facultyId);
        return (
          <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
            {fac ? `${fac.code} - ${fac.name}` : '—'}
          </span>
        );
      },
    },
    {
      key: 'head',
      header: 'Trưởng Bộ Môn',
      render: (row) => {
        const head =
          row.head ||
          findTeacherById(row.headId ?? undefined) ||
          getTeachersForDepartment(row).find((t) => t.position === 'HEAD_OF_DEPARTMENT');
        return head ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-800">
            <Crown className="h-3 w-3 text-emerald-600" />
            <span>{getTeacherDisplayName(head)}</span>
          </span>
        ) : (
          <span className="text-[11px] text-amber-600 italic">Chưa chỉ định</span>
        );
      },
    },
    {
      key: 'teachersCount',
      header: 'Nhân Sự',
      render: (row) => (
        <span className="text-xs font-semibold text-gray-700">
          {row._count?.teachers ?? getTeachersForDepartment(row).length} GV
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Thao Tác',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <button
            type="button"
            onClick={() => openAssignHeadModal(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
          >
            <Crown className="h-3.5 w-3.5 text-emerald-600" />
            <span>Chỉ định Trưởng BM</span>
          </button>
          <button
            type="button"
            onClick={() => openEditDeptModal(row)}
            className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-600 hover:bg-blue-50 hover:text-blue-600 transition cursor-pointer"
            title="Sửa Bộ môn"
          >
            <Edit2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeleteDepartment(row)}
            className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-600 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
            title="Xóa Bộ môn"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const teacherOptionsForFaculty = useMemo(() => {
    if (!leadershipFaculty) return [];
    const facultyTeachers = getTeachersForFaculty(leadershipFaculty.id);
    const pool = facultyTeachers.length > 0 ? facultyTeachers : teachers;
    return pool.map((t) => ({
      value: t.id,
      label: getTeacherDisplayName(t),
      subLabel: t.user?.email || '',
      badge: ACADEMIC_DEGREE_SHORT[t.academicDegree || ''] || t.academicDegree || undefined,
    }));
  }, [leadershipFaculty, teachers, departments]);

  const teacherOptionsForDept = useMemo(() => {
    if (!headModalDept) return [];
    const deptTeachers = getTeachersForDepartment(headModalDept);
    const facTeachers = getTeachersForFaculty(headModalDept.facultyId);
    const pool = deptTeachers.length > 0 ? deptTeachers : facTeachers.length > 0 ? facTeachers : teachers;
    return pool.map((t) => ({
      value: t.id,
      label: getTeacherDisplayName(t),
      subLabel:
        deptTeachers.some((dt) => dt.id === t.id)
          ? `Thuộc ${headModalDept.name}`
          : 'Khác bộ môn (trong Khoa/Trường)',
      badge: ACADEMIC_DEGREE_SHORT[t.academicDegree || ''] || t.academicDegree || undefined,
    }));
  }, [headModalDept, teachers, departments]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Tổ Chức 2 Cấp: Khoa / Viện & Bộ Môn"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Khoa & Bộ Môn' },
        ]}
        actionLabel={viewLevel === 'FACULTIES' ? 'Thêm Khoa Mới' : 'Thêm Bộ Môn Mới'}
        onActionClick={() =>
          viewLevel === 'FACULTIES' ? openCreateFacultyModal() : openCreateDeptModal()
        }
        onRefresh={fetchData}
        extraActions={
          <Button
            variant="secondary"
            leftIcon={<Plus className="h-4 w-4 text-purple-600" />}
            onClick={() =>
              viewLevel === 'FACULTIES' ? openCreateDeptModal() : openCreateFacultyModal()
            }
            className="border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100"
          >
            {viewLevel === 'FACULTIES' ? 'Thêm Bộ Môn' : 'Thêm Khoa Mới'}
          </Button>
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

      {/* 2-Level Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white p-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewLevel('FACULTIES')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
              viewLevel === 'FACULTIES'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <Building2 className="h-4 w-4" />
            <span>Cấp 1: Khoa / Viện ({faculties.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewLevel('DEPARTMENTS')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
              viewLevel === 'DEPARTMENTS'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <GitBranch className="h-4 w-4" />
            <span>Cấp 2: Bộ Môn Trực Thuộc ({departments.length})</span>
          </button>
        </div>

        {viewLevel === 'DEPARTMENTS' && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-600 whitespace-nowrap">Lọc theo Khoa:</span>
            <div className="min-w-[230px]">
              <SearchableSelect
                minItemsForSearch={0}
                value={selectedFacultyId}
                onChange={setSelectedFacultyId}
                placeholder="-- Tất cả Khoa / Viện --"
                searchPlaceholder="Tìm theo mã hoặc tên khoa..."
                options={[
                  { value: '', label: '-- Tất cả Khoa / Viện --' },
                  ...faculties.map((f) => ({
                    value: f.id,
                    label: `${f.code} - ${f.name}`,
                  })),
                ]}
              />
            </div>
          </div>
        )}
      </div>

      {/* Modal: Thêm Khoa Mới */}
      {showFacultyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Thêm Khoa Mới</h3>
                  <p className="text-xs text-gray-500">Nhập mã và tên khoa để quản lý đào tạo</p>
                </div>
              </div>
              <button
                onClick={() => setShowFacultyModal(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFaculty} className="mt-4 space-y-4">
              {facultyModalError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{facultyModalError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mã Khoa (Code) *</label>
                <input
                  required
                  value={facultyForm.code}
                  onChange={(e) => {
                    setFacultyForm({ ...facultyForm, code: e.target.value });
                    if (facultyModalError) setFacultyModalError(null);
                  }}
                  type="text"
                  placeholder="Ví dụ: F-IT, F-BA..."
                  className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                    duplicateFacultyCode
                      ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                      : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white'
                  }`}
                />
                {duplicateFacultyCode && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Trùng mã với khoa {duplicateFacultyCode.code} ({duplicateFacultyCode.name}).
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Khoa (Name) *</label>
                <input
                  required
                  value={facultyForm.name}
                  onChange={(e) => {
                    setFacultyForm({ ...facultyForm, name: e.target.value });
                    if (facultyModalError) setFacultyModalError(null);
                  }}
                  type="text"
                  placeholder="Khoa Công Nghệ Thông Tin..."
                  className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                    duplicateFacultyName
                      ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                      : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white'
                  }`}
                />
                {duplicateFacultyName && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Tên khoa đã tồn tại (mã {duplicateFacultyName.code}).
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mô Tả (Description)</label>
                <textarea
                  value={facultyForm.description}
                  onChange={(e) => setFacultyForm({ ...facultyForm, description: e.target.value })}
                  rows={3}
                  placeholder="Mô tả tóm tắt về khoa..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none resize-none focus:border-blue-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowFacultyModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={Boolean(duplicateFacultyCode) || Boolean(duplicateFacultyName)}
                  isLoading={facultySubmitLoading}
                >
                  Lưu Khoa Mới
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Chỉ Định Lãnh Đạo Khoa (Trưởng Khoa / Phó Khoa) */}
      {leadershipFaculty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Chỉ Định Lãnh Đạo Khoa</h3>
                  <p className="text-xs text-gray-500">{leadershipFaculty.name}</p>
                </div>
              </div>
              <button
                onClick={() => setLeadershipFaculty(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLeadership} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Trưởng Khoa (DEAN)</label>
                <SearchableSelect
                  options={[{ value: '', label: '-- Bỏ trống / Chưa chỉ định --' }, ...teacherOptionsForFaculty]}
                  value={deanId}
                  onChange={setDeanId}
                  placeholder="-- Chọn Trưởng Khoa --"
                  searchPlaceholder="Gõ tên giảng viên..."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Phó Khoa (VICE_DEAN)</label>
                <SearchableSelect
                  options={[{ value: '', label: '-- Bỏ trống / Chưa chỉ định --' }, ...teacherOptionsForFaculty]}
                  value={viceDeanId}
                  onChange={setViceDeanId}
                  placeholder="-- Chọn Phó Khoa --"
                  searchPlaceholder="Gõ tên giảng viên..."
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setLeadershipFaculty(null)}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={leadershipSaving} className="bg-amber-600 hover:bg-amber-700">
                  Lưu Lãnh Đạo Khoa
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tạo / Sửa Bộ Môn */}
      {showDeptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                  <GitBranch className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {editingDept ? 'Cập Nhật Bộ Môn' : 'Thêm Bộ Môn Trực Thuộc'}
                  </h3>
                  <p className="text-xs text-gray-500">Đơn vị chuyên môn trực thuộc Khoa / Viện</p>
                </div>
              </div>
              <button
                onClick={() => setShowDeptModal(false)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="mt-4 space-y-4">
              {deptModalError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{deptModalError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Thuộc Khoa / Viện *</label>
                <SearchableSelect
                  minItemsForSearch={0}
                  options={faculties.map((f) => ({ value: f.id, label: `${f.code} - ${f.name}` }))}
                  value={deptForm.facultyId}
                  onChange={(val) => setDeptForm({ ...deptForm, facultyId: val })}
                  placeholder="-- Chọn Khoa Trực Thuộc --"
                  searchPlaceholder="Tìm theo mã hoặc tên khoa..."
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Mã Bộ Môn *</label>
                  <input
                    required
                    value={deptForm.code}
                    onChange={(e) => {
                      setDeptForm({ ...deptForm, code: e.target.value });
                      if (deptModalError) setDeptModalError(null);
                    }}
                    placeholder="VD: BM-CNPM"
                    className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                      duplicateDeptCode
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                        : 'border-gray-200 bg-gray-50/50 focus:border-purple-500 focus:bg-white'
                    }`}
                  />
                  {duplicateDeptCode && (
                    <p className="text-[11px] font-medium text-rose-600">
                      Trùng mã với bộ môn {duplicateDeptCode.code}.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Tên Bộ Môn *</label>
                  <input
                    required
                    value={deptForm.name}
                    onChange={(e) => {
                      setDeptForm({ ...deptForm, name: e.target.value });
                      if (deptModalError) setDeptModalError(null);
                    }}
                    placeholder="VD: Bộ môn Công nghệ Phần mềm"
                    className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none ${
                      duplicateDeptName
                        ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500'
                        : 'border-gray-200 bg-gray-50/50 focus:border-purple-500 focus:bg-white'
                    }`}
                  />
                  {duplicateDeptName && (
                    <p className="text-[11px] font-medium text-rose-600">
                      Tên bộ môn đã tồn tại trong khoa này.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mô Tả</label>
                <textarea
                  rows={2}
                  value={deptForm.description}
                  onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
                  placeholder="Phạm vi môn học phụ trách..."
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none resize-none focus:border-purple-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setShowDeptModal(false)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  isLoading={deptSubmitLoading}
                  disabled={!deptForm.facultyId || Boolean(duplicateDeptCode) || Boolean(duplicateDeptName)}
                  className="bg-purple-600 hover:bg-purple-700"
                >
                  {editingDept ? 'Cập Nhật Bộ Môn' : 'Lưu Bộ Môn Mới'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Chỉ Định Trưởng Bộ Môn */}
      {headModalDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Crown className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Chỉ Định Trưởng Bộ Môn</h3>
                  <p className="text-xs text-gray-500">{headModalDept.code} - {headModalDept.name}</p>
                </div>
              </div>
              <button
                onClick={() => setHeadModalDept(null)}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartmentHead} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Chọn Giảng Viên Làm Trưởng Bộ Môn</label>
                <SearchableSelect
                  options={[{ value: '', label: '-- Bỏ trống / Chưa chỉ định --' }, ...teacherOptionsForDept]}
                  value={selectedHeadId}
                  onChange={setSelectedHeadId}
                  placeholder="-- Chọn Giảng Viên --"
                  searchPlaceholder="Gõ tên giảng viên..."
                />
                <p className="text-[11px] text-gray-500">
                  Người được chỉ định sẽ có quyền truy cập bàn làm việc <strong>Phân công Bộ môn</strong>.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setHeadModalDept(null)}>
                  Hủy
                </Button>
                <Button type="submit" isLoading={headSaving} className="bg-emerald-600 hover:bg-emerald-700">
                  Xác Nhận Chỉ Định
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewLevel === 'FACULTIES' ? (
        <DataTable
          title="Danh Sách Khoa / Viện (Cấp 1)"
          data={faculties}
          columns={facultyColumns}
          keyExtractor={(row) => row.id}
          isLoading={loading}
          emptyMessage="Chưa có khoa nào trong hệ thống."
        />
      ) : (
        <DataTable
          title="Danh Sách Bộ Môn Trực Thuộc (Cấp 2)"
          data={displayedDepartments}
          columns={departmentColumns}
          keyExtractor={(row) => row.id}
          isLoading={loading}
          emptyMessage="Chưa có bộ môn nào. Hãy bấm 'Thêm Bộ Môn Mới' để tạo."
        />
      )}
    </div>
  );
}
