import React, { useState, useEffect, useMemo } from 'react';
import { academicService, type Major, type Faculty } from '../../../services/academic.service';
import { GraduationCap, AlertCircle, CheckCircle, X, Edit2, Trash2 } from 'lucide-react';
import PageHeader from '../../../components/common/PageHeader';
import DataTable, { type Column } from '../../../components/common/DataTable';
import StatusBadge from '../../../components/common/StatusBadge';
import Button from '../../../components/common/Button';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import { getApiErrorMessage } from '../../../utils/apiError';

const normalizeCode = (s: string) => s.trim().toUpperCase();
const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export default function MajorsTab() {
  const [majors, setMajors] = useState<Major[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingMajor, setEditingMajor] = useState<Major | null>(null);

  const [formData, setFormData] = useState({ code: '', name: '', facultyId: '' });
  const [submitLoading, setSubmitLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [majorsRes, facultiesRes] = await Promise.all([
        academicService.getMajors(),
        academicService.getFaculties(),
      ]);
      setMajors(majorsRes.data || []);
      setFaculties(facultiesRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const duplicateMajorCode = useMemo(() => {
    const code = normalizeCode(formData.code);
    if (!code) return null;
    return (
      majors.find((m) => m.id !== editingMajor?.id && normalizeCode(m.code || '') === code) ||
      null
    );
  }, [majors, editingMajor?.id, formData.code]);

  const duplicateMajorName = useMemo(() => {
    const name = normalizeName(formData.name);
    if (!name) return null;
    return (
      majors.find((m) => m.id !== editingMajor?.id && normalizeName(m.name || '') === name) ||
      null
    );
  }, [majors, editingMajor?.id, formData.name]);

  const openCreateModal = () => {
    setEditingMajor(null);
    setFormData({ code: '', name: '', facultyId: '' });
    setModalError(null);
    setShowModal(true);
  };

  const openEditModal = (m: Major) => {
    setEditingMajor(m);
    setFormData({
      code: m.code,
      name: m.name,
      facultyId: m.facultyId || m.faculty?.id || '',
    });
    setModalError(null);
    setShowModal(true);
  };

  const handleDeleteMajor = async (m: Major) => {
    if (!window.confirm(`Xóa ngành học "${m.name} (${m.code})"?`)) return;
    setMessage(null);
    try {
      await academicService.deleteMajor(m.id);
      setMessage({ type: 'success', text: `Đã xóa ngành học ${m.name}.` });
      fetchData();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, `Không thể xóa ngành học ${m.name}.`),
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (duplicateMajorCode) {
      setModalError(`Mã ngành "${duplicateMajorCode.code}" đã tồn tại (${duplicateMajorCode.name}).`);
      return;
    }
    if (duplicateMajorName) {
      setModalError(`Tên ngành "${duplicateMajorName.name}" đã tồn tại (mã ${duplicateMajorName.code}).`);
      return;
    }

    setSubmitLoading(true);
    setMessage(null);
    try {
      const payload = {
        ...formData,
        code: formData.code.trim(),
        name: formData.name.trim().replace(/\s+/g, ' '),
      };
      if (editingMajor) {
        await academicService.updateMajor(editingMajor.id, payload);
        setMessage({ type: 'success', text: `Đã cập nhật Ngành học ${payload.name}!` });
      } else {
        await academicService.createMajor(payload);
        setMessage({ type: 'success', text: 'Tạo Ngành học mới thành công!' });
      }
      setFormData({ code: '', name: '', facultyId: '' });
      setEditingMajor(null);
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      setModalError(getApiErrorMessage(err, 'Không thể lưu Ngành học'));
    } finally {
      setSubmitLoading(false);
    }
  };

  const columns: Column<Major>[] = [
    {
      key: 'code',
      header: 'Mã Ngành',
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-blue-600 hover:underline cursor-pointer">
          {row.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Tên Ngành Đào Tạo',
      sortable: true,
      render: (row) => <span className="font-medium text-gray-900">{row.name}</span>,
    },
    {
      key: 'faculty',
      header: 'Khoa Trực Thuộc',
      sortable: true,
      render: (row) => (
        <span className="inline-flex items-center rounded-md bg-purple-50 px-2.5 py-1 text-xs font-medium text-purple-700">
          {row.faculty?.name || row.facultyId}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng Thái',
      render: () => <StatusBadge status="Active" label="Đang tuyển sinh" />,
    },
    {
      key: 'actions',
      header: 'Thao Tác',
      render: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditModal(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 transition cursor-pointer"
          >
            <Edit2 className="h-3.5 w-3.5" />
            <span>Sửa</span>
          </button>
          <button
            type="button"
            onClick={() => handleDeleteMajor(row)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 transition cursor-pointer"
            title="Xóa ngành học"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản Lý Ngành Học (Majors)"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Academic' },
          { label: 'Majors' },
        ]}
        actionLabel="Thêm Ngành Mới"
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

      {/* Modal tạo mới */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {editingMajor ? 'Cập Nhật Ngành Học' : 'Thêm Ngành Học Mới'}
                  </h3>
                  <p className="text-xs text-gray-500">Gán ngành học trực thuộc khoa tương ứng</p>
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

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Mã Ngành (Code) *</label>
                <input
                  required
                  value={formData.code}
                  onChange={(e) => {
                    setFormData({ ...formData, code: e.target.value });
                    if (modalError) setModalError(null);
                  }}
                  type="text"
                  placeholder="Ví dụ: SE, CS, IT, AI..."
                  className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none focus:ring-2 ${
                    duplicateMajorCode
                      ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-100'
                      : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white focus:ring-blue-100'
                  }`}
                />
                {duplicateMajorCode && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Trùng mã với ngành {duplicateMajorCode.code} ({duplicateMajorCode.name}).
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Tên Ngành Học (Name) *</label>
                <input
                  required
                  value={formData.name}
                  onChange={(e) => {
                    setFormData({ ...formData, name: e.target.value });
                    if (modalError) setModalError(null);
                  }}
                  type="text"
                  placeholder="Kỹ Thuật Phần Mềm..."
                  className={`w-full rounded-lg border px-3.5 py-2 text-xs text-gray-800 outline-none focus:ring-2 ${
                    duplicateMajorName
                      ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-100'
                      : 'border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:bg-white focus:ring-blue-100'
                  }`}
                />
                {duplicateMajorName && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Tên ngành đã tồn tại (mã {duplicateMajorName.code}).
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-700">Thuộc Khoa / Viện *</label>
                <SearchableSelect
                  required
                  minItemsForSearch={0}
                  value={formData.facultyId}
                  onChange={(val) => setFormData({ ...formData, facultyId: val })}
                  placeholder="-- Chọn Khoa Trực Thuộc --"
                  searchPlaceholder="Tìm theo mã hoặc tên khoa..."
                  options={faculties.map((f) => ({
                    value: f.id,
                    label: `${f.name} (${f.code})`,
                  }))}
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowModal(false)}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={!formData.facultyId || Boolean(duplicateMajorCode) || Boolean(duplicateMajorName)}
                  isLoading={submitLoading}
                >
                  Lưu Ngành Học
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DataTable
        title="Danh Sách Ngành Học"
        data={majors}
        columns={columns}
        keyExtractor={(row) => row.id}
        isLoading={loading}
        emptyMessage="Chưa có ngành học nào trong hệ thống."
      />
    </div>
  );
}
