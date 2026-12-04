import React, { useState, useEffect } from 'react';
import {
  lmsService,
  type AssignmentData,
  type AssignmentGroup,
  type SubmissionData,
  type GradeSubmissionData,
} from '../../../../services/lms.service';
import {
  FileText,
  Clock,
  Users,
  CheckCircle,
  UploadCloud,
  Plus,
  X,
  Sparkles,
  Calendar,
  Award,
  ExternalLink,
  Trash2,
  Edit2,
  Shield,
} from 'lucide-react';
import { LmsConfirmModal, LmsSubmitButton, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';

interface LmsAssignmentsProps {
  classId: string;
  user: any;
  assignments: AssignmentData[];
  classStudents?: any[];
  onUpdateAssignments?: (assignments: AssignmentData[]) => void;
  onRefresh?: () => void;
  isAdminAuditor?: boolean;
}

const normalizeSubmission = (s: any) => ({
  ...s,
  studentName:
    s?.student?.user?.profile?.fullName ||
    s?.studentName ||
    s?.group?.name ||
    'Sinh viên',
  studentCode: s?.student?.studentCode || s?.studentCode || '',
});

const normalizeGroup = (g: any): AssignmentGroup => ({
  ...g,
  members: Array.isArray(g?.members)
    ? g.members.map((m: any, idx: number) => ({
        id: m?.student?.id || m?.studentId || m?.id || `mem-${idx}`,
        studentCode: m?.student?.studentCode || m?.studentCode || '',
        fullName:
          m?.student?.user?.profile?.fullName ||
          m?.fullName ||
          'Thành viên',
      }))
    : [],
});

const toIsoOrUndefined = (localStr?: string): string | undefined => {
  if (!localStr || !localStr.trim()) return undefined;
  const d = new Date(localStr);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

const getAssignmentStatusBadge = (ass: AssignmentData) => {
  const now = Date.now();
  const openAt = ass.openDate ? new Date(ass.openDate).getTime() : NaN;
  const deadlineAt = ass.deadline ? new Date(ass.deadline).getTime() : NaN;
  const cutOffAt = ass.cutOffDate ? new Date(ass.cutOffDate).getTime() : NaN;

  if (!Number.isNaN(openAt) && now < openAt) {
    return { label: 'Chưa mở', className: 'bg-gray-100 text-gray-600', isLocked: true };
  }
  if (!Number.isNaN(cutOffAt) && now > cutOffAt) {
    return { label: 'Đã khóa nộp', className: 'bg-rose-100 text-rose-700', isLocked: true };
  }
  if (!Number.isNaN(deadlineAt) && now > deadlineAt) {
    if (ass.allowLate) {
      return { label: 'Quá hạn (Nộp trễ)', className: 'bg-amber-100 text-amber-800', isLocked: false };
    }
    return { label: 'Hết hạn nộp', className: 'bg-rose-100 text-rose-700', isLocked: true };
  }
  return { label: 'Đang mở', className: 'bg-emerald-50 text-emerald-700', isLocked: false };
};

export const LmsAssignments: React.FC<LmsAssignmentsProps> = ({
  classId,
  user,
  assignments: initialAssignments,
  classStudents = [],
  onUpdateAssignments,
  onRefresh,
  isAdminAuditor = false,
}) => {
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const isStudent = user?.role === 'STUDENT' && !isAdminAuditor;
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const [activeTab, setActiveTab] = useState<'assignments' | 'groups'>('assignments');
  const [assignments, setAssignments] = useState<AssignmentData[]>(initialAssignments);

  useEffect(() => {
    setAssignments(
      (initialAssignments || []).map((ass: any) => ({
        ...ass,
        maxScore: Number(ass.maxScore) || 10,
        isSubmitted: Boolean(ass.isSubmitted || ass.mySubmission),
      }))
    );
  }, [initialAssignments, classId]);

  const updateAssignmentsState = (updater: (prev: AssignmentData[]) => AssignmentData[]) => {
    const next = updater(assignments);
    setAssignments(next);
    onUpdateAssignments?.(next);
  };

  // Groups state (loaded from API or localStorage per classId, no hardcoded demo)
  const [groups, setGroups] = useState<AssignmentGroup[]>([]);

  const cachePrefix = user?.id ? `${user.id}_` : '';

  const updateGroupsState = (updater: (prev: AssignmentGroup[]) => AssignmentGroup[]) => {
    setGroups((prev) => {
      const next = updater(prev);
      if (classId) {
        localStorage.setItem(`lms_groups_${cachePrefix}${classId}`, JSON.stringify(next));
      }
      return next;
    });
  };

  useEffect(() => {
    if (!classId) return;
    let active = true;
    try {
      const stored = localStorage.getItem(`lms_groups_${cachePrefix}${classId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) setGroups(parsed);
      } else {
        setGroups([]);
      }
    } catch {
      setGroups([]);
    }

    lmsService
      .getAssignmentGroups(classId)
      .then((res) => {
        if (!active) return;
        const raw = res?.data?.data ?? res?.data;
        if (Array.isArray(raw)) {
          const normalized = raw.map(normalizeGroup);
          setGroups(normalized);
          localStorage.setItem(`lms_groups_${cachePrefix}${classId}`, JSON.stringify(normalized));
        }
      })
      .catch(() => {
        // Keep cached groups on network error
      });

    return () => {
      active = false;
    };
  }, [classId, cachePrefix]);

  // Load Student's own submissions (score, feedback, status) from BE
  const [mySubmissionsByAssignment, setMySubmissionsByAssignment] = useState<Record<string, any>>({});
  useEffect(() => {
    if (!isStudent || assignments.length === 0) {
      setMySubmissionsByAssignment({});
      return;
    }
    let active = true;
    Promise.allSettled(
      assignments
        .filter((a) => Boolean(a.id))
        .map(async (a) => {
          const res = await lmsService.getSubmissions(a.id!);
          const raw = res?.data?.data ?? res?.data;
          const list = Array.isArray(raw) ? raw.map(normalizeSubmission) : [];
          return { assignmentId: a.id!, sub: list[0] || null };
        })
    ).then((results) => {
      if (!active) return;
      const map: Record<string, any> = {};
      results.forEach((r) => {
        if (r.status === 'fulfilled' && r.value.sub) {
          map[r.value.assignmentId] = r.value.sub;
        }
      });
      setMySubmissionsByAssignment(map);
    });
    return () => {
      active = false;
    };
  }, [isStudent, assignments]);

  // Submission Modal
  const [selectedAssignment, setSelectedAssignment] = useState<AssignmentData | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitForm, setSubmitForm] = useState<SubmissionData>({
    fileUrl: '',
    onlineText: '',
    linkUrl: '',
    submissionType: 'HYBRID',
    comments: '',
  });
  const [uploadingSubmissionFile, setUploadingSubmissionFile] = useState(false);
  const [uploadedSubmissionFileName, setUploadedSubmissionFileName] = useState('');

  const handleSelectSubmissionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Dung lượng tệp vượt quá giới hạn tối đa 4MB.', 'error');
      e.target.value = '';
      return;
    }

    setUploadedSubmissionFileName(file.name);
    setUploadingSubmissionFile(true);
    try {
      const res = await lmsService.uploadFile(file);
      const uploaded = res?.data?.data || res?.data;
      const uploadedUrl = uploaded?.url || uploaded?.path || '';
      if (!uploadedUrl) {
        throw new Error('Không nhận được đường dẫn tệp từ máy chủ.');
      }
      setSubmitForm((prev) => ({
        ...prev,
        fileUrl: uploadedUrl,
      }));
      showToast('Đã tải tệp lên máy chủ. Hãy bấm "Xác Nhận Nộp Bài" để hoàn tất.');
    } catch (err: any) {
      setUploadedSubmissionFileName('');
      showToast(
        err?.response?.data?.message || 'Không thể tải tệp lên máy chủ. Vui lòng thử lại hoặc dán URL.',
        'error'
      );
    } finally {
      setUploadingSubmissionFile(false);
      e.target.value = '';
    }
  };

  // Grading Modal (Teacher)
  const [showGradingModal, setShowGradingModal] = useState(false);
  const [submissionsList, setSubmissionsList] = useState<any[]>([]);
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string>('');
  const [gradingForm, setGradingForm] = useState<GradeSubmissionData>({
    score: 0,
    feedback: '',
    rubricScores: {},
  });

  // Create / Edit Assignment Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const defaultCreateForm = (): AssignmentData => ({
    classId,
    title: '',
    description: '',
    deadline: '',
    cutOffDate: '',
    allowLate: true,
    isGroup: false,
    maxScore: 10,
    rubric: [
      { criteria: 'Yêu cầu kỹ thuật & Kiến trúc', maxPoints: 5 },
      { criteria: 'Giao diện & Trải nghiệm người dùng', maxPoints: 5 },
    ],
  });
  const [createForm, setCreateForm] = useState<AssignmentData>(defaultCreateForm);

  // Auto Split Modal
  const [showAutoSplitModal, setShowAutoSplitModal] = useState(false);
  const [splitSize, setSplitSize] = useState(4);
  const [splitPrefix, setSplitPrefix] = useState('Nhóm Đồ Án');

  useEscapeKey(showSubmitModal, () => setShowSubmitModal(false));
  useEscapeKey(showGradingModal, () => setShowGradingModal(false));
  useEscapeKey(showCreateModal, () => {
    setShowCreateModal(false);
    setEditingAssignmentId(null);
  });
  useEscapeKey(showAutoSplitModal, () => setShowAutoSplitModal(false));

  const formatDateTimeLocal = (raw?: string) => {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const getLocalSubmissions = (assignmentId?: string): any[] => {
    if (!assignmentId) return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(`lms_submissions_${cachePrefix}${assignmentId}`) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const handleOpenSubmit = (ass: AssignmentData) => {
    setSelectedAssignment(ass);
    setUploadedSubmissionFileName('');
    const prevSub = ass.id ? mySubmissionsByAssignment[ass.id] : undefined;
    setSubmitForm({
      fileUrl: prevSub?.fileUrl || '',
      onlineText: prevSub?.onlineText || '',
      linkUrl: prevSub?.linkUrl || '',
      submissionType: prevSub?.submissionType || 'HYBRID',
      comments: prevSub?.comments || '',
    });
    setShowSubmitModal(true);
  };

  const handleOpenGrading = async (ass: AssignmentData) => {
    setSelectedAssignment(ass);
    const initialRubricScores: Record<string, number> = {};
    if (ass.rubric && ass.rubric.length > 0) {
      ass.rubric.forEach((_, idx) => {
        initialRubricScores[idx.toString()] = 0;
      });
    }

    let loadedSubmissions: any[] = [];
    try {
      if (ass.id) {
        const res = await lmsService.getSubmissions(ass.id);
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.data) ? res.data.data : [];
        loadedSubmissions = list.map(normalizeSubmission);
      }
    } catch {
      loadedSubmissions = getLocalSubmissions(ass.id).map(normalizeSubmission);
    }

    setSubmissionsList(loadedSubmissions);
    const first = loadedSubmissions[0];
    setSelectedSubmissionId(first?.id || '');
    setGradingForm({
      score: typeof first?.score === 'number' ? first.score : 0,
      feedback: first?.feedback || '',
      rubricScores: first?.rubricScores || initialRubricScores,
    });

    setShowGradingModal(true);
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment || submitting) return;

    const hasContent =
      Boolean(submitForm.fileUrl?.trim()) ||
      Boolean(submitForm.linkUrl?.trim()) ||
      Boolean(submitForm.onlineText?.trim());
    if (!hasContent) {
      showToast('Vui lòng đính kèm tệp, đường dẫn hoặc nội dung bài làm trước khi nộp.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      let createdSub: any = null;
      try {
        const res = await lmsService.submitAssignment(selectedAssignment.id!, submitForm);
        createdSub = res?.data?.data || res?.data;
      } catch (err: any) {
        showToast(
          err?.response?.data?.message || 'Không thể nộp bài tập. Vui lòng kiểm tra thời hạn hoặc thử lại.',
          'error'
        );
        return;
      }

      if (selectedAssignment.id) {
        const existing = getLocalSubmissions(selectedAssignment.id);
        const studentCode = user?.student?.studentCode || user?.studentCode || user?.code || user?.username || 'SV';
        const studentName = user?.profile?.fullName || user?.fullName || user?.username || 'Sinh viên';
        const newSub = normalizeSubmission({
          ...(createdSub || {}),
          id: createdSub?.id || `sub-${user?.id || Date.now()}`,
          studentName,
          studentCode,
          submittedAt: createdSub?.submittedAt || new Date().toISOString(),
          fileUrl: submitForm.fileUrl,
          linkUrl: submitForm.linkUrl,
          onlineText: submitForm.onlineText,
          comments: submitForm.comments,
          score: createdSub?.score ?? null,
        });
        const updatedSubs = [newSub, ...existing.filter((s) => s.id !== newSub.id)];
        localStorage.setItem(`lms_submissions_${cachePrefix}${selectedAssignment.id}`, JSON.stringify(updatedSubs));
        setMySubmissionsByAssignment((prev) => ({
          ...prev,
          [selectedAssignment.id!]: newSub,
        }));
      }

      updateAssignmentsState((prev) =>
        prev.map((a) => (a.id === selectedAssignment.id ? { ...a, isSubmitted: true } : a))
      );
      showToast('Nộp bài tập thành công! Hệ thống đã ghi nhận bài nộp và cập nhật trạng thái.');
      setShowSubmitModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubmissionId || submitting || isAdminAuditor) return;
    setSubmitting(true);
    try {
      try {
        await lmsService.gradeSubmission(selectedSubmissionId, gradingForm);
      } catch (err: any) {
        showToast(err?.response?.data?.message || 'Không thể lưu điểm chấm bài. Vui lòng thử lại.', 'error');
        return;
      }
      const updatedSubs = submissionsList.map((s) =>
        s.id === selectedSubmissionId
          ? { ...s, score: gradingForm.score, feedback: gradingForm.feedback, rubricScores: gradingForm.rubricScores }
          : s
      );
      setSubmissionsList(updatedSubs);
      if (selectedAssignment?.id) {
        localStorage.setItem(`lms_submissions_${cachePrefix}${selectedAssignment.id}`, JSON.stringify(updatedSubs));
      }
      showToast(`Đã lưu điểm thành công: ${gradingForm.score}/${selectedAssignment?.maxScore || 10}!`);
      setShowGradingModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreateModal = () => {
    setEditingAssignmentId(null);
    setCreateForm(defaultCreateForm());
    setShowCreateModal(true);
  };

  const handleOpenEditAssignment = (ass: AssignmentData) => {
    setEditingAssignmentId(ass.id || null);
    setCreateForm({
      classId,
      title: ass.title || '',
      description: ass.description || '',
      deadline: formatDateTimeLocal(ass.deadline),
      cutOffDate: formatDateTimeLocal(ass.cutOffDate),
      allowLate: ass.allowLate ?? true,
      isGroup: ass.isGroup ?? false,
      maxScore: ass.maxScore || 10,
      rubric:
        ass.rubric && ass.rubric.length > 0
          ? ass.rubric.map((r) => ({ ...r }))
          : [
              { criteria: 'Yêu cầu kỹ thuật & Kiến trúc', maxPoints: 5 },
              { criteria: 'Giao diện & Trải nghiệm người dùng', maxPoints: 5 },
            ],
    });
    setShowCreateModal(true);
  };

  const handleDeleteAssignment = (assId?: string) => {
    if (!assId) return;
    setConfirmState({
      open: true,
      title: 'Xóa Bài Tập',
      message: 'Bạn có chắc chắn muốn xóa bài tập này? Thao tác này không thể hoàn tác.',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await lmsService.deleteAssignment(assId);
          updateAssignmentsState((prev) => prev.filter((a) => a.id !== assId));
          showToast('Đã xóa bài tập thành công.');
        } catch (err: any) {
          showToast(err?.response?.data?.message || 'Không thể xóa bài tập trên máy chủ.', 'error');
        }
      },
    });
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const deadlineIso = toIsoOrUndefined(createForm.deadline);
    if (!deadlineIso) {
      showToast('Vui lòng chọn hạn nộp bài tập hợp lệ.', 'error');
      return;
    }

    const payload: AssignmentData = {
      ...createForm,
      classId,
      openDate: toIsoOrUndefined(createForm.openDate),
      deadline: deadlineIso,
      cutOffDate: toIsoOrUndefined(createForm.cutOffDate),
    };

    setSubmitting(true);
    try {
      if (editingAssignmentId) {
        const res = await lmsService.updateAssignment(editingAssignmentId, payload);
        const updated = res?.data?.data || res?.data;
        updateAssignmentsState((prev) =>
          prev.map((a) => (a.id === editingAssignmentId ? { ...a, ...payload, ...(updated || {}), classId } : a))
        );
        setEditingAssignmentId(null);
        setCreateForm(defaultCreateForm());
        setShowCreateModal(false);
        showToast('Đã cập nhật bài tập thành công.');
        onRefresh?.();
        return;
      }

      const res = await lmsService.createAssignment(payload);
      const created = res?.data?.data || res?.data;
      const newAss: AssignmentData = {
        ...payload,
        ...(created || {}),
        id: created?.id || `ass-${Date.now()}`,
        isSubmitted: false,
      };
      updateAssignmentsState((prev) => [newAss, ...prev]);
      setCreateForm(defaultCreateForm());
      setShowCreateModal(false);
      showToast('Đã giao bài tập mới thành công.');
      onRefresh?.();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể lưu bài tập lên máy chủ.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      try {
        const res = await lmsService.autoSplitGroups({
          classId,
          groupSize: splitSize,
          prefix: splitPrefix,
        });
        const rawGroups = res?.data?.data ?? res?.data;
        if (Array.isArray(rawGroups) && rawGroups.length > 0) {
          const normalized = rawGroups.map(normalizeGroup);
          updateGroupsState(() => normalized);
          setShowAutoSplitModal(false);
          showToast(`Đã tự động chia thành ${normalized.length} nhóm thành công!`);
          return;
        }
      } catch (err: any) {
        if (err?.response) {
          showToast(err.response?.data?.message || 'Không thể chia nhóm tự động trên máy chủ.', 'error');
          return;
        }
      }

      if (!classStudents || classStudents.length === 0) {
        showToast('Lớp học phần này chưa có sinh viên đăng ký để chia nhóm.', 'error');
        return;
      }

      const mappedStudents = classStudents.map((item: any, idx: number) => {
        const s = item?.student || item;
        return {
          id: s?.id || item?.studentId || `st-${idx + 1}`,
          studentCode: s?.studentCode || s?.code || `SV${String(idx + 1).padStart(3, '0')}`,
          fullName: s?.user?.profile?.fullName || s?.profile?.fullName || s?.fullName || `Sinh viên ${idx + 1}`,
          email: s?.user?.email || s?.email || '',
        };
      });

      const size = Math.max(1, splitSize);
      const newGroups: AssignmentGroup[] = [];
      for (let i = 0; i < mappedStudents.length; i += size) {
        const groupIdx = Math.floor(i / size) + 1;
        newGroups.push({
          id: `grp-${Date.now()}-${groupIdx}`,
          name: `${splitPrefix} ${String(groupIdx).padStart(2, '0')}`,
          classId,
          members: mappedStudents.slice(i, i + size),
        });
      }

      updateGroupsState(() => newGroups);
      setShowAutoSplitModal(false);
      showToast(`Đã tự động chia ${mappedStudents.length} sinh viên thành ${newGroups.length} nhóm!`);
    } finally {
      setSubmitting(false);
    }
  };

  const myStudentCode = user?.student?.studentCode || user?.studentCode || user?.code || user?.username || '';
  const myStudentId = user?.student?.id || user?.studentId || '';
  const myGroup = groups.find((g) =>
    g.members.some(
      (m) => (myStudentId && m.id === myStudentId) || (myStudentCode && m.studentCode === myStudentCode)
    )
  );

  const handleJoinGroup = async (groupId: string) => {
    if (myGroup) {
      showToast(`Bạn đã thuộc ${myGroup.name} trong lớp này rồi.`, 'error');
      return;
    }
    try {
      await lmsService.joinGroup(groupId);
      const myCode = myStudentCode || 'SV';
      const myName = user?.profile?.fullName || user?.fullName || user?.username || 'Sinh viên hiện tại';
      updateGroupsState((prev) =>
        prev.map((g) => {
          if (g.id === groupId) {
            const already = g.members.some((m) => m.studentCode === myCode);
            if (already) return g;
            return {
              ...g,
              members: [
                ...g.members,
                { id: myStudentId || `st-${Date.now()}`, studentCode: myCode, fullName: myName },
              ],
            };
          }
          return g;
        })
      );
      showToast('Đã tham gia nhóm thành công!');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể tham gia nhóm. Vui lòng thử lại.', 'error');
    }
  };

  const currentSubmission = submissionsList.find((s) => s.id === selectedSubmissionId) || submissionsList[0];

  return (
    <div className="space-y-6">
      {/* Tab Switcher & Top Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex rounded-xl bg-gray-100 p-1 self-start">
          <button
            onClick={() => setActiveTab('assignments')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'assignments' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Danh Sách Bài Tập ({assignments.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('groups')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'groups' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Nhóm Đồ Án ({groups.length} Nhóm)</span>
          </button>
        </div>

        {/* Action button for Teacher/Admin */}
        {isAdminAuditor ? (
          <span className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 shadow-2xs">
            <Shield className="h-4 w-4 text-indigo-600" />
            <span>Thanh Tra Bài Tập & Đồ Án (Auditor Mode)</span>
          </span>
        ) : isTeacher ? (
          <div className="flex items-center gap-2">
            {activeTab === 'assignments' ? (
              <button
                onClick={handleOpenCreateModal}
                className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Giao Bài Tập Mới</span>
              </button>
            ) : (
              <button
                onClick={() => setShowAutoSplitModal(true)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition shadow-xs cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>Tự Động Chia Nhóm (Auto-split)</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* 1. ASSIGNMENTS TAB */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          {assignments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
              <FileText className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Lớp học phần chưa có bài tập / đồ án nào</p>
              <p className="mt-1 text-gray-400">
                {isTeacher
                  ? 'Bấm "+ Giao Bài Tập Mới" để tạo bài tập cho sinh viên.'
                  : 'Giảng viên chưa giao bài tập cho lớp này.'}
              </p>
            </div>
          ) : (
            assignments.map((ass) => {
              const statusInfo = getAssignmentStatusBadge(ass);
              const mySub = ass.id ? mySubmissionsByAssignment[ass.id] : undefined;
              const isSubmitted = Boolean(ass.isSubmitted || mySub);
              const isGraded = mySub?.score !== undefined && mySub?.score !== null;
              const isSubmitDisabled = statusInfo.isLocked || isGraded;
              return (
            <div
              key={ass.id}
              className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs transition hover:border-gray-200"
            >
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        ass.isGroup ? 'bg-indigo-50 text-indigo-700' : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {ass.isGroup ? 'Đồ Án Nhóm' : 'Cá Nhân'}
                    </span>
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${statusInfo.className}`}>
                      {statusInfo.label}
                    </span>
                    <h4 className="text-sm font-bold text-gray-900">{ass.title}</h4>
                    {isSubmitted && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle className="h-3 w-3" /> Đã nộp bài
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-gray-600 leading-relaxed">{ass.description}</p>

                  {isStudent && mySub && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-emerald-900">
                          Bài nộp của bạn ({mySub.submittedAt ? new Date(mySub.submittedAt).toLocaleString('vi-VN') : 'Đã ghi nhận'})
                        </span>
                        {mySub.score !== null && mySub.score !== undefined ? (
                          <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                            Điểm: {mySub.score}/{ass.maxScore || 10}
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Chờ giảng viên chấm điểm
                          </span>
                        )}
                      </div>
                      {mySub.feedback && (
                        <p className="text-gray-700">
                          <strong>Nhận xét GV:</strong> {mySub.feedback}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Rubric preview */}
                  {ass.rubric && ass.rubric.length > 0 && (
                    <div className="mt-3 rounded-xl bg-gray-50/80 p-3 border border-gray-100">
                      <p className="text-[11px] font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                        <Award className="h-3.5 w-3.5 text-amber-500" />
                        Tiêu chí chấm điểm (Rubric):
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {ass.rubric.map((r, rIdx) => (
                          <div
                            key={rIdx}
                            className="rounded-lg bg-white p-2 border border-gray-100 text-[11px] flex justify-between items-center"
                          >
                            <span className="text-gray-700 truncate pr-2">{r.criteria}</span>
                            <span className="font-bold text-blue-600 shrink-0">+{r.maxPoints}đ</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Timeline */}
                  <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 pt-1">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-gray-400" />
                      Hạn nộp:{' '}
                      <strong className="text-gray-800">
                        {ass.deadline && !Number.isNaN(new Date(ass.deadline).getTime())
                          ? new Date(ass.deadline).toLocaleString('vi-VN')
                          : 'Chưa thiết lập'}
                      </strong>
                    </span>
                    {ass.cutOffDate && !Number.isNaN(new Date(ass.cutOffDate).getTime()) && (
                      <span className="flex items-center gap-1 text-rose-600">
                        <Clock className="h-3.5 w-3.5" />
                        Khóa hoàn toàn: {new Date(ass.cutOffDate).toLocaleString('vi-VN')}
                      </span>
                    )}
                    {ass.allowLate && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        Cho phép nộp trễ (bị trừ điểm)
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-row lg:flex-col gap-2 shrink-0 self-end lg:self-center">
                  {isStudent && (
                    <button
                      disabled={isSubmitDisabled}
                      onClick={() => handleOpenSubmit(ass)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition shadow-xs ${
                        isSubmitDisabled
                          ? 'bg-gray-300 cursor-not-allowed'
                          : isSubmitted
                          ? 'bg-amber-600 hover:bg-amber-700 cursor-pointer'
                          : 'bg-blue-600 hover:bg-blue-700 cursor-pointer'
                      }`}
                    >
                      <UploadCloud className="h-4 w-4" />
                      <span>
                        {isGraded
                          ? 'Đã chấm điểm'
                          : statusInfo.isLocked
                          ? statusInfo.label
                          : isSubmitted
                          ? 'Nộp Lại (Resubmit)'
                          : 'Nộp Bài Tập'}
                      </span>
                    </button>
                  )}

                  {isAdminAuditor ? (
                    <button
                      onClick={() => handleOpenGrading(ass)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                    >
                      <Award className="h-4 w-4 text-indigo-600" />
                      <span>Thanh Tra Bài Nộp</span>
                    </button>
                  ) : isTeacher ? (
                    <div className="flex flex-col gap-2">
                      <button
                        onClick={() => handleOpenGrading(ass)}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                      >
                        <Award className="h-4 w-4 text-blue-600" />
                        <span>Chấm Điểm & Phản Hồi</span>
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleOpenEditAssignment(ass)}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition cursor-pointer"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          onClick={() => handleDeleteAssignment(ass.id)}
                          className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
            );
          })
          )}
        </div>
      )}

      {/* 2. GROUPS TAB */}
      {activeTab === 'groups' && (
        groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-xs text-gray-500">
            <p className="font-semibold text-gray-700 mb-1">Chưa có nhóm đồ án nào cho lớp học phần này</p>
            <p>
              {classStudents.length === 0
                ? 'Lớp học phần hiện chưa có sinh viên đăng ký.'
                : isTeacher
                ? `Hiện có ${classStudents.length} sinh viên trong lớp — giảng viên có thể bấm "Tự Động Chia Nhóm (Auto-split)".`
                : 'Giảng viên chưa chia nhóm đồ án cho lớp học phần này.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map((grp) => (
            <div key={grp.id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 font-bold text-xs">
                    <Users className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900">{grp.name}</h4>
                    <p className="text-[10px] text-gray-400">{grp.members.length} Thành viên</p>
                  </div>
                </div>

                {isStudent && (
                  myGroup?.id === grp.id ? (
                    <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      Nhóm của bạn
                    </span>
                  ) : (
                    <button
                      disabled={Boolean(myGroup)}
                      onClick={() => handleJoinGroup(grp.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        myGroup
                          ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer'
                      }`}
                    >
                      {myGroup ? 'Đã có nhóm' : 'Tham gia nhóm'}
                    </button>
                  )
                )}
              </div>

              {/* Members List */}
              <div className="space-y-2">
                {grp.members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg bg-gray-50/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-gray-800">{m.fullName}</p>
                      <p className="text-[10px] text-gray-500 font-mono">MSSV: {m.studentCode}</p>
                    </div>
                    <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                      Thành viên
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        )
      )}

      {/* MODAL: Nộp bài tập (Sinh viên) */}
      {showSubmitModal && selectedAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {selectedAssignment.isSubmitted ? 'Nộp Lại Bài Tập (Resubmit)' : 'Nộp Bài Tập'}
                </h3>
                <p className="text-xs text-gray-500 truncate max-w-md">{selectedAssignment.title}</p>
              </div>
              <button
                onClick={() => setShowSubmitModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAssignment} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Tải Tệp Bài Nộp Từ Thiết Bị (Tối đa 4MB)
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50/70 px-3 py-2.5 cursor-pointer hover:border-blue-400 hover:bg-blue-50/40 transition mb-2">
                  <div className="flex items-center gap-2 text-gray-600 truncate">
                    <UploadCloud className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="truncate">
                      {uploadingSubmissionFile
                        ? 'Đang tải tệp lên máy chủ...'
                        : uploadedSubmissionFileName || 'Chọn file PDF, Office, Ảnh, Video/Audio, ZIP/RAR từ máy...'}
                    </span>
                  </div>
                  <span className="rounded-lg bg-white border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-gray-700 shrink-0">
                    {uploadingSubmissionFile ? 'Đang tải...' : 'Chọn file'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.rar,.7z,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.json"
                    disabled={uploadingSubmissionFile}
                    onChange={handleSelectSubmissionFile}
                    className="hidden"
                  />
                </label>

                <label className="font-semibold text-gray-700 block mb-1">
                  Hoặc Đường dẫn Báo cáo / File URL (Cloud Storage / Drive)
                </label>
                <input
                  type="text"
                  placeholder="https://storage.preskool.edu.vn/... hoặc chọn tệp ở trên"
                  value={submitForm.fileUrl}
                  onChange={(e) => setSubmitForm({ ...submitForm, fileUrl: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Kho mã nguồn Github / Gitlab (Link Repo)
                </label>
                <input
                  type="url"
                  placeholder="https://github.com/..."
                  value={submitForm.linkUrl}
                  onChange={(e) => setSubmitForm({ ...submitForm, linkUrl: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nội dung ghi chú trực tuyến</label>
                <textarea
                  rows={3}
                  placeholder="Mô tả kết quả đạt được, tài khoản đăng nhập demo..."
                  value={submitForm.onlineText}
                  onChange={(e) => setSubmitForm({ ...submitForm, onlineText: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nhật ký cập nhật (Version Comments)</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Đã sửa lỗi kết nối DB và bổ sung test cases..."
                  value={submitForm.comments}
                  onChange={(e) => setSubmitForm({ ...submitForm, comments: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton
                  loading={submitting || uploadingSubmissionFile}
                  label="Xác Nhận Nộp Bài"
                  loadingLabel={uploadingSubmissionFile ? 'Đang tải tệp...' : 'Đang nộp bài...'}
                />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Chấm điểm bài nộp theo Rubric (Giảng viên) */}
      {showGradingModal && selectedAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Chấm Điểm Theo Tiêu Chí (Rubric)</h3>
                <p className="text-xs text-gray-500 truncate max-w-md">{selectedAssignment.title}</p>
              </div>
              <button
                onClick={() => setShowGradingModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isAdminAuditor && (
              <div className="mt-3 rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-indigo-900 text-xs flex items-center gap-2">
                <Shield className="h-4 w-4 text-indigo-600 shrink-0" />
                <span>
                  <strong>Chế độ Thanh tra Đào tạo (Auditor Mode):</strong> Quản trị viên chỉ xem xét bài nộp và barem điểm, không được can thiệp vào kết quả đánh giá của giảng viên.
                </span>
              </div>
            )}

            {submissionsList.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-gray-200 bg-gray-50 p-6 text-center text-xs text-gray-500">
                <p className="font-semibold text-gray-700 mb-1">Chưa có bài nộp nào cho bài tập này</p>
                <p>Khi sinh viên nộp bài, danh sách bài nộp và bảng chấm Rubric sẽ hiển thị tại đây.</p>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setShowGradingModal(false)}
                    className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            ) : (
            <form onSubmit={handleGradeSubmit} className="mt-4 space-y-4 text-xs">
              {/* Chọn bài nộp của sinh viên/nhóm */}
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Chọn bài nộp cần chấm:</label>
                <select
                  value={selectedSubmissionId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedSubmissionId(nextId);
                    const found = submissionsList.find((s) => s.id === nextId);
                    if (found) {
                      const emptyRubric: Record<string, number> = {};
                      selectedAssignment.rubric?.forEach((_, rIdx) => {
                        emptyRubric[rIdx.toString()] = 0;
                      });
                      setGradingForm({
                        score: typeof found.score === 'number' ? found.score : 0,
                        feedback: found.feedback || '',
                        rubricScores: found.rubricScores || emptyRubric,
                      });
                    }
                  }}
                  className="w-full rounded-lg border border-gray-200 bg-gray-50/70 p-2.5 outline-none focus:border-blue-500 font-medium"
                >
                  {submissionsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentName} ({s.studentCode}) {s.score !== null && s.score !== undefined ? `- Đã chấm: ${s.score}đ` : '- Chưa chấm'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Thông tin bài nộp của sinh viên */}
              {currentSubmission && (
                <div className="rounded-xl bg-gray-50 p-3.5 border border-gray-100 space-y-2">
                  <p className="font-bold text-gray-800">Nội dung bài nộp của sinh viên:</p>
                  {currentSubmission.onlineText && (
                    <p className="text-gray-600 italic">"{currentSubmission.onlineText}"</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {currentSubmission.fileUrl && (
                      <a
                        href={currentSubmission.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-white border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        <ExternalLink className="h-3 w-3" /> Xem File Báo Cáo
                      </a>
                    )}
                    {currentSubmission.linkUrl && (
                      <a
                        href={currentSubmission.linkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-white border border-gray-200 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                      >
                        <ExternalLink className="h-3 w-3" /> Mở Source Code Repo
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-blue-50 p-3.5 border border-blue-100 flex items-center justify-between">
                <span className="font-bold text-blue-900">Tổng điểm tổng kết (Thang {selectedAssignment.maxScore || 10}):</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max={selectedAssignment.maxScore || 10}
                  disabled={isAdminAuditor}
                  value={gradingForm.score}
                  onChange={(e) =>
                    setGradingForm((prev) => ({ ...prev, score: parseFloat(e.target.value) || 0 }))
                  }
                  className="w-24 rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-right text-base font-bold text-blue-700 font-mono outline-none disabled:bg-gray-100 disabled:text-gray-500"
                />
              </div>

              {/* Rubric scores */}
              {selectedAssignment.rubric && selectedAssignment.rubric.length > 0 && (
                <div className="space-y-3">
                  <p className="font-bold text-gray-800">Chấm điểm từng tiêu chí (Tự động cộng tổng):</p>
                  {selectedAssignment.rubric.map((rub, rIdx) => (
                    <div key={rIdx} className="rounded-lg bg-gray-50 p-3 border border-gray-100 space-y-1">
                      <div className="flex justify-between font-semibold text-gray-700">
                        <span>{rub.criteria}</span>
                        <span className="text-blue-600">Tối đa: {rub.maxPoints}đ</span>
                      </div>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        max={rub.maxPoints}
                        disabled={isAdminAuditor}
                        value={gradingForm.rubricScores?.[rIdx.toString()] ?? 0}
                        onChange={(e) => {
                          const val = Math.min(rub.maxPoints, Math.max(0, parseFloat(e.target.value) || 0));
                          setGradingForm((prev) => {
                            const nextRubric = { ...prev.rubricScores, [rIdx.toString()]: val };
                            const nextTotal = Object.values(nextRubric).reduce((acc, v) => acc + (Number(v) || 0), 0);
                            return {
                              ...prev,
                              rubricScores: nextRubric,
                              score: Math.round(nextTotal * 100) / 100,
                            };
                          });
                        }}
                        className="w-full rounded-md border border-gray-200 bg-white p-2 outline-none focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nhận xét chi tiết & Phản hồi</label>
                <textarea
                  rows={3}
                  readOnly={isAdminAuditor}
                  value={gradingForm.feedback}
                  onChange={(e) => setGradingForm({ ...gradingForm, feedback: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500 read-only:bg-gray-50 read-only:text-gray-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowGradingModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  {isAdminAuditor ? 'Đóng (Chỉ Xem)' : 'Hủy'}
                </button>
                {!isAdminAuditor && (
                  <LmsSubmitButton loading={submitting} label="Lưu & Công Bố Điểm" loadingLabel="Đang lưu điểm..." />
                )}
              </div>
            </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Tạo / Sửa bài tập (Giảng viên / Admin) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {editingAssignmentId ? 'Chỉnh Sửa Bài Tập / Đồ Án' : 'Giao Bài Tập / Đồ Án Mới'}
              </h3>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingAssignmentId(null);
                }}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu Đề Bài Tập</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Đồ án cuối kỳ: Xây dựng hệ thống thương mại điện tử..."
                  value={createForm.title}
                  onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mô Tả Yêu Cầu Đề Bài</label>
                <textarea
                  rows={3}
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Hạn Nộp (Deadline)</label>
                  <input
                    type="datetime-local"
                    value={createForm.deadline}
                    onChange={(e) => setCreateForm({ ...createForm, deadline: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Khóa Hoàn Toàn (Cut-off Date)</label>
                  <input
                    type="datetime-local"
                    value={createForm.cutOffDate}
                    onChange={(e) => setCreateForm({ ...createForm, cutOffDate: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                  />
                </div>
              </div>

              {/* Cấu hình Rubric tiêu chí chấm điểm */}
              <div className="space-y-2 rounded-xl bg-gray-50 p-3 border border-gray-100">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-700">Tiêu chí chấm điểm (Rubric)</label>
                  <button
                    type="button"
                    onClick={() =>
                      setCreateForm((prev) => ({
                        ...prev,
                        rubric: [...(prev.rubric || []), { criteria: '', maxPoints: 2 }],
                      }))
                    }
                    className="text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    + Thêm tiêu chí
                  </button>
                </div>
                {createForm.rubric?.map((r, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Tên tiêu chí..."
                      value={r.criteria}
                      onChange={(e) => {
                        const updated = [...(createForm.rubric || [])];
                        updated[idx] = { ...updated[idx], criteria: e.target.value };
                        setCreateForm({ ...createForm, rubric: updated });
                      }}
                      className="flex-1 rounded-lg border border-gray-200 bg-white p-2 outline-none"
                      required
                    />
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="10"
                      value={r.maxPoints}
                      onChange={(e) => {
                        const updated = [...(createForm.rubric || [])];
                        updated[idx] = { ...updated[idx], maxPoints: parseFloat(e.target.value) || 0 };
                        setCreateForm({ ...createForm, rubric: updated });
                      }}
                      className="w-16 rounded-lg border border-gray-200 bg-white p-2 text-center outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCreateForm((prev) => ({
                          ...prev,
                          rubric: prev.rubric?.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-gray-400 hover:text-rose-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createForm.isGroup}
                    onChange={(e) => setCreateForm({ ...createForm, isGroup: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-semibold text-gray-700">Đồ án làm theo Nhóm</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createForm.allowLate}
                    onChange={(e) => setCreateForm({ ...createForm, allowLate: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-semibold text-gray-700">Cho phép nộp trễ</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingAssignmentId(null);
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
                  {submitting ? 'Đang lưu...' : editingAssignmentId ? 'Lưu Thay Đổi' : 'Tạo Bài Tập'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Auto split groups */}
      {showAutoSplitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Tự Động Chia Nhóm Lớp Học</h3>
              <button
                onClick={() => setShowAutoSplitModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAutoSplit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Số sinh viên mỗi nhóm</label>
                <input
                  type="number"
                  min="2"
                  max="10"
                  value={splitSize}
                  onChange={(e) => setSplitSize(parseInt(e.target.value) || 4)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiền tố tên nhóm</label>
                <input
                  type="text"
                  value={splitPrefix}
                  onChange={(e) => setSplitPrefix(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAutoSplitModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton
                  loading={submitting}
                  label="Bắt Đầu Chia Nhóm"
                  loadingLabel="Đang chia nhóm..."
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                />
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

export default LmsAssignments;
