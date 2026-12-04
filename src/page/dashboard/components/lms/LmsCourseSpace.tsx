import React, { useState, useEffect } from 'react';
import {
  lmsService,
  type SyllabusData,
  type LmsModuleData,
  type MaterialData,
} from '../../../../services/lms.service';
import {
  BookOpen,
  FileText,
  Video,
  Link2,
  CheckCircle,
  Plus,
  Trash2,
  Lock,
  Layers,
  Sparkles,
  ExternalLink,
  Edit3,
  X,
  FileSpreadsheet,
  FileCode,
  Shield,
  Upload,
} from 'lucide-react';
import { LmsConfirmModal, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';

interface LmsCourseSpaceProps {
  classId: string;
  classNameTitle: string;
  user: any;
  modules: LmsModuleData[];
  syllabus?: SyllabusData;
  onUpdateModules?: (modules: LmsModuleData[]) => void;
  onUpdateSyllabus?: (syllabus: SyllabusData) => void;
  onRefresh?: () => void;
  isAdminAuditor?: boolean;
}

export const LmsCourseSpace: React.FC<LmsCourseSpaceProps> = ({
  classId,
  classNameTitle,
  user,
  modules: initialModules,
  syllabus: initialSyllabus,
  onUpdateModules,
  onUpdateSyllabus,
  onRefresh,
  isAdminAuditor = false,
}) => {
  const isAdmin = user?.role === 'ADMIN' && !isAdminAuditor;
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const isStudent = user?.role === 'STUDENT';
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const emptySyllabus = (): SyllabusData => ({
    objectives: '',
    clos: [],
    gradeWeights: {
      quiz: 0.2,
      assignment: 0.3,
      midterm: 0.2,
      final: 0.3,
    },
    textbooks: [],
    description: '',
  });

  const [syllabus, setSyllabus] = useState<SyllabusData>(() => initialSyllabus || emptySyllabus());
  const [modules, setModules] = useState<LmsModuleData[]>(initialModules);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() =>
    initialModules[0]?.id ? { [initialModules[0].id]: true } : {}
  );

  // Sync state when props change
  useEffect(() => {
    setModules(initialModules);
    if (initialModules.length > 0 && initialModules[0]?.id) {
      setExpandedModules((prev) =>
        Object.keys(prev).length === 0 ? { [initialModules[0].id!]: true } : prev
      );
    }
  }, [initialModules, classId]);

  useEffect(() => {
    const next = initialSyllabus || emptySyllabus();
    setSyllabus(next);
    setSyllabusForm(next);
  }, [initialSyllabus, classId]);

  const updateModulesState = (updater: (prev: LmsModuleData[]) => LmsModuleData[]) => {
    const next = updater(modules);
    setModules(next);
    onUpdateModules?.(next);
  };

  // Syllabus Modal
  const [showSyllabusModal, setShowSyllabusModal] = useState(false);
  const [syllabusForm, setSyllabusForm] = useState<SyllabusData>(syllabus);
  const [closText, setClosText] = useState('');
  const [textbooksText, setTextbooksText] = useState('');

  const handleOpenSyllabusModal = () => {
    const base = {
      ...emptySyllabus(),
      ...syllabus,
      gradeWeights: {
        ...emptySyllabus().gradeWeights,
        ...(syllabus.gradeWeights || {}),
      },
    };
    setSyllabusForm(base);
    setClosText((base.clos || []).join('\n'));
    setTextbooksText((base.textbooks || []).join('\n'));
    setShowSyllabusModal(true);
  };

  // Create / Edit Module Modal
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [moduleTitle, setModuleTitle] = useState('');
  const [moduleDesc, setModuleDesc] = useState('');

  // Create / Edit Material Modal
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState<string>('');
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const defaultMaterialForm = (): MaterialData => ({
    title: '',
    type: 'PDF',
    url: '',
    description: '',
    unlockAt: '',
  });
  const [materialForm, setMaterialForm] = useState<MaterialData>(defaultMaterialForm);
  const [uploadingFile, setUploadingFile] = useState(false);

  useEscapeKey(showSyllabusModal, () => setShowSyllabusModal(false));
  useEscapeKey(showModuleModal, () => {
    setShowModuleModal(false);
    setEditingModuleId(null);
  });
  useEscapeKey(showMaterialModal, () => {
    setShowMaterialModal(false);
    setEditingMaterialId(null);
  });

  const toggleModule = (id: string) => {
    setExpandedModules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Progress computation
  const totalMaterials = modules.reduce((acc, m) => acc + (m.materials?.length || 0), 0);
  const completedMaterials = modules.reduce(
    (acc, m) => acc + (m.materials?.filter((mat) => mat.isCompleted)?.length || 0),
    0
  );
  const progressPercent = totalMaterials > 0 ? Math.round((completedMaterials / totalMaterials) * 100) : 0;

  const handleCompleteMaterial = async (moduleId: string, materialId: string) => {
    try {
      await lmsService.updateMaterialProgress(materialId, {
        progressPercent: 100,
        isCompleted: true,
      });

      updateModulesState((prev) =>
        prev.map((mod) => {
          if (mod.id === moduleId && mod.materials) {
            return {
              ...mod,
              materials: mod.materials.map((mat) =>
                mat.id === materialId ? { ...mat, isCompleted: true, progressPercent: 100 } : mat
              ),
            };
          }
          return mod;
        })
      );
      showToast('Đã đánh dấu hoàn thành học liệu.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật tiến độ học tập.', 'error');
    }
  };

  const handleDeleteMaterial = (moduleId: string, materialId: string) => {
    setConfirmState({
      open: true,
      title: 'Xóa Học Liệu',
      message: 'Bạn có chắc chắn muốn xóa học liệu này khỏi tuần học?',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await lmsService.deleteMaterial(materialId);
          updateModulesState((prev) =>
            prev.map((mod) => {
              if (mod.id === moduleId && mod.materials) {
                return {
                  ...mod,
                  materials: mod.materials.filter((mat) => mat.id !== materialId),
                };
              }
              return mod;
            })
          );
          showToast('Đã xóa học liệu thành công.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa học liệu trên máy chủ.', 'error');
        }
      },
    });
  };

  const handleSaveSyllabus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const gw = syllabusForm.gradeWeights || emptySyllabus().gradeWeights;
    const totalPct = Math.round(((gw.quiz || 0) + (gw.assignment || 0) + (gw.midterm || 0) + (gw.final || 0)) * 100);
    if (totalPct !== 100) {
      showToast(`Tổng tỷ trọng điểm phải bằng 100% (hiện tại: ${totalPct}%).`, 'error');
      return;
    }

    const payload: SyllabusData = {
      ...syllabusForm,
      clos: closText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      textbooks: textbooksText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      gradeWeights: gw,
    };

    setSubmitting(true);
    try {
      await lmsService.updateSyllabus(classId, payload);
      setSyllabus(payload);
      onUpdateSyllabus?.(payload);
      setShowSyllabusModal(false);
      showToast('Đã cập nhật đề cương chi tiết học phần.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu đề cương chi tiết lên máy chủ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreateModuleModal = () => {
    setEditingModuleId(null);
    setModuleTitle('');
    setModuleDesc('');
    setShowModuleModal(true);
  };

  const handleOpenEditModule = (mod: LmsModuleData) => {
    setEditingModuleId(mod.id || null);
    setModuleTitle(mod.title || '');
    setModuleDesc(mod.description || '');
    setShowModuleModal(true);
  };

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!moduleTitle.trim()) {
      showToast('Vui lòng nhập tiêu đề tuần học.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      if (editingModuleId) {
        const payload: Partial<LmsModuleData> = {
          title: moduleTitle.trim(),
          description: moduleDesc.trim(),
        };
        try {
          await lmsService.updateModule(editingModuleId, payload);
          updateModulesState((prev) =>
            prev.map((m) => (m.id === editingModuleId ? { ...m, ...payload } : m))
          );
          setEditingModuleId(null);
          setModuleTitle('');
          setModuleDesc('');
          setShowModuleModal(false);
          showToast('Đã cập nhật tuần học thành công.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể cập nhật tuần học trên máy chủ.', 'error');
        }
        return;
      }

      const newMod: LmsModuleData = {
        id: `mod-${Date.now()}`,
        classId,
        title: moduleTitle.trim(),
        description: moduleDesc.trim(),
        week: modules.length + 1,
        materials: [],
      };

      try {
        const res = await lmsService.createModule(newMod);
        const created = res?.data?.data || res?.data;
        if (created?.id) newMod.id = created.id;
      } catch (err: any) {
        showToast(err?.response?.data?.message || 'Không thể tạo tuần học mới trên máy chủ.', 'error');
        return;
      }

      updateModulesState((prev) => [...prev, newMod]);
      setExpandedModules((prev) => ({ ...prev, [newMod.id!]: true }));
      setModuleTitle('');
      setModuleDesc('');
      setShowModuleModal(false);
      showToast('Đã thêm tuần học mới thành công.');
      onRefresh?.();
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreateMaterialModal = (moduleId: string) => {
    setSelectedModuleId(moduleId);
    setEditingMaterialId(null);
    setSelectedFileName('');
    setMaterialForm(defaultMaterialForm());
    setShowMaterialModal(true);
  };

  const toLocalDatetimeInput = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const toIsoOrNull = (val?: string | null) => {
    if (!val || !val.trim()) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  const handleOpenEditMaterial = (moduleId: string, mat: MaterialData) => {
    setSelectedModuleId(moduleId);
    setEditingMaterialId(mat.id || null);
    setSelectedFileName('');
    setMaterialForm({
      title: mat.title || '',
      type: mat.type || 'PDF',
      url: mat.url || '',
      description: mat.description || '',
      unlockAt: toLocalDatetimeInput(mat.unlockAt),
    });
    setShowMaterialModal(true);
  };

  const handleSelectDeviceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      showToast('Dung lượng tệp vượt quá giới hạn tối đa 4MB.', 'error');
      e.target.value = '';
      return;
    }

    setSelectedFileName(file.name);

    const ext = file.name.split('.').pop()?.toUpperCase();
    const detectedType: MaterialData['type'] =
      ext === 'PPTX' || ext === 'PPT'
        ? 'PPTX'
        : ext === 'DOCX' || ext === 'DOC'
        ? 'DOCX'
        : ext === 'MP4' || ext === 'MOV' || ext === 'WEBM'
        ? 'VIDEO'
        : 'PDF';

    const baseTitle = file.name.replace(/\.[^/.]+$/, '');
    setUploadingFile(true);
    try {
      const res = await lmsService.uploadFile(file);
      const uploaded = res?.data?.data || res?.data;
      const uploadedUrl = uploaded?.url || uploaded?.path || '';
      if (!uploadedUrl) {
        throw new Error('Không nhận được đường dẫn tệp từ máy chủ.');
      }
      setMaterialForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : baseTitle,
        type: (uploaded?.materialType as MaterialData['type']) || detectedType,
        url: uploadedUrl,
      }));
      showToast('Đã tải tệp lên máy chủ thành công.');
    } catch (err: any) {
      setSelectedFileName('');
      showToast(
        err?.response?.data?.message || 'Không thể tải tệp lên máy chủ. Vui lòng thử lại hoặc dán URL.',
        'error'
      );
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!materialForm.title.trim() || !materialForm.url.trim()) {
      showToast('Vui lòng nhập tên học liệu và chọn file hoặc nhập URL.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const unlockAtIso = toIsoOrNull(materialForm.unlockAt);
      if (editingMaterialId) {
        const payload: Partial<MaterialData> = {
          ...materialForm,
          title: materialForm.title.trim(),
          url: materialForm.url.trim(),
          unlockAt: unlockAtIso || undefined,
        };
        const apiPayload = {
          ...payload,
          unlockAt: unlockAtIso,
        };
        try {
          await lmsService.updateMaterial(editingMaterialId, apiPayload as Partial<MaterialData>);
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể cập nhật học liệu trên máy chủ.', 'error');
          return;
        }
        updateModulesState((prev) =>
          prev.map((m) => {
            if (m.id === selectedModuleId) {
              return {
                ...m,
                materials: (m.materials || []).map((mat) =>
                  mat.id === editingMaterialId ? { ...mat, ...payload, unlockAt: unlockAtIso || undefined } : mat
                ),
              };
            }
            return m;
          })
        );
        setEditingMaterialId(null);
        setSelectedFileName('');
        setMaterialForm(defaultMaterialForm());
        setShowMaterialModal(false);
        showToast('Đã cập nhật học liệu thành công.');
        return;
      }

      const newMat: MaterialData = {
        ...materialForm,
        title: materialForm.title.trim(),
        url: materialForm.url.trim(),
        unlockAt: unlockAtIso || undefined,
        id: `mat-${Date.now()}`,
        moduleId: selectedModuleId,
        isCompleted: false,
        progressPercent: 0,
      };

      try {
        const createPayload = {
          title: newMat.title,
          type: newMat.type,
          url: newMat.url,
          description: newMat.description,
          unlockAt: unlockAtIso,
        };
        const res = await lmsService.createMaterial(selectedModuleId, createPayload as MaterialData);
        const created = res?.data?.data || res?.data;
        if (created?.id) newMat.id = created.id;
      } catch (err: any) {
        showToast(err?.response?.data?.message || 'Không thể lưu học liệu lên máy chủ.', 'error');
        return;
      }

      updateModulesState((prev) =>
        prev.map((m) => {
          if (m.id === selectedModuleId) {
            return {
              ...m,
              materials: [...(m.materials || []), newMat],
            };
          }
          return m;
        })
      );

      setSelectedFileName('');
      setMaterialForm(defaultMaterialForm());
      setShowMaterialModal(false);
      showToast('Đã thêm học liệu mới thành công.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteModule = (moduleId: string) => {
    setConfirmState({
      open: true,
      title: 'Xóa Tuần Học',
      message: 'Bạn có chắc chắn muốn xóa Tuần học này và toàn bộ học liệu bên trong?',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await lmsService.deleteModule(moduleId);
          updateModulesState((prev) => prev.filter((m) => m.id !== moduleId));
          showToast('Đã xóa tuần học thành công.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa tuần học trên máy chủ.', 'error');
        }
      },
    });
  };

  const getMaterialIcon = (type: string) => {
    switch (type) {
      case 'VIDEO':
        return <Video className="h-4 w-4 text-rose-500" />;
      case 'LINK':
        return <Link2 className="h-4 w-4 text-sky-500" />;
      case 'PPTX':
        return <FileSpreadsheet className="h-4 w-4 text-orange-500" />;
      case 'DOCX':
        return <FileCode className="h-4 w-4 text-blue-500" />;
      default:
        return <FileText className="h-4 w-4 text-amber-500" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Banner & Student Progress */}
      <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700">
                Lớp Học Phần
              </span>
              <h2 className="text-xl font-bold text-gray-900">{classNameTitle}</h2>
            </div>
            <p className="text-xs text-gray-500 max-w-2xl">
              {syllabus?.description || 'Không gian học liệu, đề cương chi tiết và bài giảng theo tuần học.'}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdminAuditor ? (
              <span className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-2xs">
                <Shield className="h-4 w-4 text-indigo-600" />
                <span>
                  {syllabus?.objectives?.trim() ||
                  syllabus?.description?.trim() ||
                  (syllabus?.clos?.length || 0) > 0 ||
                  (syllabus?.textbooks?.length || 0) > 0
                    ? 'Đề cương đã thẩm định (Auditor Mode)'
                    : 'Chế độ Thanh tra (Auditor Mode)'}
                </span>
              </span>
            ) : isTeacher ? (
              <>
                <button
                  onClick={handleOpenSyllabusModal}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5 text-blue-600" />
                  <span>Sửa Đề Cương</span>
                </button>
                <button
                  onClick={handleOpenCreateModuleModal}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm Tuần Học</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        {/* Progress bar (Student only) */}
        {isStudent && (
          <div className="mt-6 pt-5 border-t border-gray-100">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-gray-700 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500" />
                Tiến độ học tập tổng thể ({completedMaterials}/{totalMaterials} học liệu)
              </span>
              <span className="font-bold text-blue-600">{progressPercent}% Hoàn thành</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-linear-to-r from-blue-500 to-indigo-600 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Syllabus Accordion Card */}
      <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-blue-600" />
          Đề Cương Chi Tiết & Chuẩn Đầu Ra (Syllabus)
        </h3>

        {!(
          syllabus?.objectives?.trim() ||
          syllabus?.description?.trim() ||
          (syllabus?.clos?.length || 0) > 0 ||
          (syllabus?.textbooks?.length || 0) > 0
        ) ? (
          <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-6 text-center text-xs text-gray-500">
            <p className="font-semibold text-gray-700">Lớp học phần chưa có đề cương chi tiết</p>
            <p className="mt-1 text-gray-400">
              {isTeacher
                ? 'Bấm "Sửa Đề Cương" ở phía trên để thiết lập mục tiêu, CLOs, giáo trình và tỷ trọng điểm.'
                : 'Giảng viên chưa cập nhật đề cương chi tiết cho lớp học phần này.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="rounded-lg bg-gray-50/70 p-3.5 border border-gray-100">
            <p className="font-bold text-gray-800 mb-1">Mục Tiêu Môn Học:</p>
            <p className="text-gray-600 leading-relaxed">{syllabus?.objectives || 'Chưa cập nhật mục tiêu.'}</p>
          </div>

          <div className="rounded-lg bg-gray-50/70 p-3.5 border border-gray-100">
            <p className="font-bold text-gray-800 mb-1">Chuẩn Đầu Ra (CLOs):</p>
            <ul className="space-y-1 text-gray-600">
              {(syllabus?.clos || []).length === 0 ? (
                <li className="text-gray-400 italic">Chưa có dữ liệu CLO</li>
              ) : (
                (syllabus?.clos || []).map((clo, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-blue-500 font-bold">•</span>
                    <span>{clo}</span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-lg bg-gray-50/70 p-3.5 border border-gray-100">
            <p className="font-bold text-gray-800 mb-1">Tài Liệu & Giáo Trình:</p>
            <ul className="space-y-1 text-gray-600">
              {(syllabus?.textbooks || []).length === 0 ? (
                <li className="text-gray-400 italic">Chưa có giáo trình</li>
              ) : (
                (syllabus?.textbooks || []).map((tb, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-indigo-500 font-bold">•</span>
                    <span>{tb}</span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-lg bg-gray-50/70 p-3.5 border border-gray-100">
            <p className="font-bold text-gray-800 mb-1">Tỷ Trọng Điểm Đánh Giá:</p>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <span className="rounded bg-blue-50 p-1.5 text-center font-semibold text-blue-700">
                Quiz: {Math.round((syllabus?.gradeWeights?.quiz ?? 0) * 100)}%
              </span>
              <span className="rounded bg-indigo-50 p-1.5 text-center font-semibold text-indigo-700">
                Bài tập: {Math.round((syllabus?.gradeWeights?.assignment ?? 0) * 100)}%
              </span>
              <span className="rounded bg-amber-50 p-1.5 text-center font-semibold text-amber-700">
                Giữa kỳ: {Math.round((syllabus?.gradeWeights?.midterm ?? 0) * 100)}%
              </span>
              <span className="rounded bg-emerald-50 p-1.5 text-center font-semibold text-emerald-700">
                Cuối kỳ: {Math.round((syllabus?.gradeWeights?.final ?? 0) * 100)}%
              </span>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* 3. Modules and Materials List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-600" />
            Nội Dung Bài Học Theo Tuần ({modules.length} Tuần)
          </h3>
        </div>

        {modules.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
            <Layers className="mx-auto h-8 w-8 text-gray-300 mb-2" />
            <p className="text-sm font-semibold text-gray-700">Chưa có tuần học và học liệu nào</p>
            <p className="mt-1 text-gray-400">
              {isTeacher
                ? 'Bấm "Thêm Tuần Học" ở góc trên để bắt đầu xây dựng nội dung bài giảng.'
                : 'Giảng viên chưa đăng tải tuần học và tài liệu cho lớp này.'}
            </p>
          </div>
        ) : (
        modules.map((mod, idx) => {
          const isExpanded = expandedModules[mod.id || `mod-${idx}`];
          return (
            <div
              key={mod.id || idx}
              className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden transition"
            >
              {/* Module Header */}
              <div
                onClick={() => toggleModule(mod.id || `mod-${idx}`)}
                className="flex items-center justify-between p-4 bg-gray-50/70 hover:bg-gray-50 cursor-pointer border-b border-gray-100 transition"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold text-blue-700">
                    {idx + 1}
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">{mod.title}</h4>
                    {mod.description && <p className="text-[11px] text-gray-500 mt-0.5">{mod.description}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  {isTeacher && !isAdminAuditor && (
                    <>
                      <button
                        onClick={() => handleOpenCreateMaterialModal(mod.id!)}
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                      >
                        + Thêm học liệu
                      </button>
                      <button
                        onClick={() => handleOpenEditModule(mod)}
                        className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition cursor-pointer"
                        title="Sửa tuần học"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Sửa</span>
                      </button>
                      <button
                        onClick={() => handleDeleteModule(mod.id!)}
                        className="rounded-lg p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title="Xóa tuần học"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {isAdminAuditor && (
                    <span className="rounded bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5">
                      Auditor View
                    </span>
                  )}
                  <span className="text-xs text-gray-400 ml-2">{isExpanded ? '▲' : '▼'}</span>
                </div>
              </div>

              {/* Module Materials List */}
              {isExpanded && (
                <div className="p-4 divide-y divide-gray-100">
                  {(!mod.materials || mod.materials.length === 0) && (
                    <p className="text-xs text-gray-400 py-3 text-center italic">
                      Chưa có học liệu nào trong tuần này.
                    </p>
                  )}

                  {mod.materials?.map((mat, mIdx) => (
                    <div
                      key={mat.id || mIdx}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/50 px-2 rounded-lg transition"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100">
                          {getMaterialIcon(mat.type)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h5 className="text-xs font-semibold text-gray-800">{mat.title}</h5>
                            <span className="rounded bg-gray-100 px-1.5 py-0.2 text-[9px] font-bold text-gray-600 uppercase">
                              {mat.type}
                            </span>
                            {mat.isCompleted && (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.2 text-[9px] font-bold text-emerald-700">
                                <CheckCircle className="h-2.5 w-2.5" /> Đã hoàn thành
                              </span>
                            )}
                            {mat.isLocked && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.2 text-[9px] font-bold text-amber-700">
                                <Lock className="h-2.5 w-2.5" /> Khóa đến {mat.unlockAt}
                              </span>
                            )}
                          </div>
                          {mat.description && (
                            <p className="text-[11px] text-gray-500 mt-0.5">{mat.description}</p>
                          )}
                        </div>
                      </div>

                      {/* Material Actions */}
                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {mat.isLocked && isStudent ? (
                          <span className="flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                            <Lock className="h-3 w-3" />
                            Đang khóa
                          </span>
                        ) : (
                          <a
                            href={mat.url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 transition"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Mở xem
                          </a>
                        )}

                        {isStudent && !isAdminAuditor && !mat.isCompleted && !mat.isLocked && (
                          <button
                            onClick={() => handleCompleteMaterial(mod.id!, mat.id!)}
                            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer shadow-xs"
                          >
                            <CheckCircle className="h-3 w-3" />
                            Đánh dấu xong
                          </button>
                        )}

                        {isTeacher && (
                          <button
                            onClick={() => handleOpenEditMaterial(mod.id!, mat)}
                            className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition cursor-pointer"
                            title="Sửa học liệu"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Sửa</span>
                          </button>
                        )}

                        {(isAdmin || isTeacher) && (
                          <button
                            onClick={() => handleDeleteMaterial(mod.id!, mat.id!)}
                            className="rounded-lg p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                            title="Xóa học liệu"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
        )}
      </div>

      {/* MODAL: Sửa Đề Cương */}
      {showSyllabusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Chỉnh Sửa Đề Cương Môn Học</h3>
              <button
                onClick={() => setShowSyllabusModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSyllabus} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mục Tiêu Môn Học</label>
                <textarea
                  rows={2}
                  value={syllabusForm.objectives}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, objectives: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mô Tả Tổng Quan</label>
                <textarea
                  rows={2}
                  value={syllabusForm.description}
                  onChange={(e) => setSyllabusForm({ ...syllabusForm, description: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Chuẩn Đầu Ra (CLOs - Mỗi dòng 1 CLO)
                </label>
                <textarea
                  rows={3}
                  placeholder="CLO1: Phân tích yêu cầu..."
                  value={closText}
                  onChange={(e) => setClosText(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Tài Liệu & Giáo Trình (Mỗi dòng 1 giáo trình)
                </label>
                <textarea
                  rows={3}
                  placeholder="Tên sách / giáo trình tham khảo..."
                  value={textbooksText}
                  onChange={(e) => setTextbooksText(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Quiz (Hệ số)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={syllabusForm.gradeWeights.quiz}
                    onChange={(e) =>
                      setSyllabusForm({
                        ...syllabusForm,
                        gradeWeights: { ...syllabusForm.gradeWeights, quiz: parseFloat(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Bài tập (Hệ số)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={syllabusForm.gradeWeights.assignment}
                    onChange={(e) =>
                      setSyllabusForm({
                        ...syllabusForm,
                        gradeWeights: { ...syllabusForm.gradeWeights, assignment: parseFloat(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Giữa kỳ (Hệ số)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={syllabusForm.gradeWeights.midterm}
                    onChange={(e) =>
                      setSyllabusForm({
                        ...syllabusForm,
                        gradeWeights: { ...syllabusForm.gradeWeights, midterm: parseFloat(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Cuối kỳ (Hệ số)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="1"
                    value={syllabusForm.gradeWeights.final}
                    onChange={(e) =>
                      setSyllabusForm({
                        ...syllabusForm,
                        gradeWeights: { ...syllabusForm.gradeWeights, final: parseFloat(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowSyllabusModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu Đề Cương'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Thêm / Sửa Tuần Học */}
      {showModuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingModuleId ? 'Chỉnh Sửa Tuần / Chương Học' : 'Thêm Tuần / Chương Học Mới'}
              </h3>
              <button
                onClick={() => {
                  setShowModuleModal(false);
                  setEditingModuleId(null);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateModule} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu Đề Tuần Học</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Tuần 3: Thiết kế API và Middleware..."
                  value={moduleTitle}
                  onChange={(e) => setModuleTitle(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mô Tả Ngắn (Tùy chọn)</label>
                <textarea
                  rows={2}
                  placeholder="Nội dung tóm tắt kiến thức trong tuần..."
                  value={moduleDesc}
                  onChange={(e) => setModuleDesc(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowModuleModal(false);
                    setEditingModuleId(null);
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? 'Đang lưu...' : editingModuleId ? 'Lưu Thay Đổi' : 'Tạo Tuần Học'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Thêm / Sửa Học Liệu */}
      {showMaterialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingMaterialId ? 'Chỉnh Sửa Học Liệu' : 'Thêm Học Liệu Vào Tuần Học'}
              </h3>
              <button
                onClick={() => {
                  setShowMaterialModal(false);
                  setEditingMaterialId(null);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMaterial} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tên Học Liệu / Tài Liệu</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Slide bài giảng Chương 2 (PDF)..."
                  value={materialForm.title}
                  onChange={(e) => setMaterialForm({ ...materialForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Định Dạng Học Liệu</label>
                  <select
                    value={materialForm.type}
                    onChange={(e: any) => setMaterialForm({ ...materialForm, type: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  >
                    <option value="PDF">PDF Tài Liệu</option>
                    <option value="VIDEO">Video Bài Giảng</option>
                    <option value="LINK">Liên Kết Ngoài</option>
                    <option value="PPTX">Slide PPTX</option>
                    <option value="DOCX">Văn Bản DOCX</option>
                    <option value="SCORM">Gói SCORM</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Đường Dẫn / URL</label>
                  <input
                    type="text"
                    placeholder="https://... hoặc chọn file bên dưới"
                    value={materialForm.url}
                    onChange={(e) => setMaterialForm({ ...materialForm, url: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Hoặc Tải Tệp Từ Thiết Bị (Tối đa 4MB)</label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/70 px-3 py-2.5 cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 transition">
                  <div className="flex items-center gap-2 text-gray-600 truncate">
                    <Upload className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="truncate">
                      {uploadingFile
                        ? 'Đang tải tệp lên máy chủ...'
                        : selectedFileName || 'Chọn file PDF, Office, Ảnh, Video/Audio, ZIP/RAR từ máy...'}
                    </span>
                  </div>
                  <span className="rounded-lg bg-white border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-700 shrink-0">
                    {uploadingFile ? 'Đang tải...' : 'Chọn file'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.rar,.7z,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.json"
                    disabled={uploadingFile}
                    onChange={handleSelectDeviceFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Hẹn Giờ Mở Khóa Học Liệu <span className="font-normal text-gray-400">(Tùy chọn)</span>
                </label>
                <input
                  type="datetime-local"
                  value={materialForm.unlockAt || ''}
                  onChange={(e) => setMaterialForm({ ...materialForm, unlockAt: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Ghi Chú Hướng Dẫn</label>
                <textarea
                  rows={2}
                  placeholder="Hướng dẫn sinh viên đọc trước tài liệu..."
                  value={materialForm.description}
                  onChange={(e) => setMaterialForm({ ...materialForm, description: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowMaterialModal(false);
                    setEditingMaterialId(null);
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingFile}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {uploadingFile
                    ? 'Đang tải tệp...'
                    : submitting
                    ? 'Đang lưu...'
                    : editingMaterialId
                    ? 'Lưu Thay Đổi'
                    : 'Lưu Học Liệu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LmsConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText="Xóa"
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
      <LmsToast toast={toast} onClose={clearToast} />
    </div>
  );
};

export default LmsCourseSpace;
