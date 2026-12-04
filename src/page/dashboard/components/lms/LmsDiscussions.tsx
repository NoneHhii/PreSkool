import React, { useState, useEffect } from 'react';
import {
  lmsService,
  type ForumThread,
  type ForumComment,
  type VirtualClassroomData,
} from '../../../../services/lms.service';
import {
  MessageSquare,
  Video,
  Pin,
  CheckCircle,
  ThumbsUp,
  Plus,
  Send,
  ExternalLink,
  Calendar,
  Clock,
  X,
} from 'lucide-react';
import { LmsSubmitButton, LmsToast, useEscapeKey, useLmsToast } from './LmsFeedback';

interface LmsDiscussionsProps {
  classId: string;
  user: any;
  isAdminAuditor?: boolean;
}

const normalizeThread = (th: any): ForumThread => ({
  ...th,
  authorName:
    th?.author?.profile?.fullName ||
    th?.authorName ||
    th?.author?.email ||
    'Người dùng',
  authorRole: th?.authorRole || th?.author?.role || 'MEMBER',
  votes: Number(th?.upvotes ?? th?.votes ?? 0),
  commentCount: Number(
    th?._count?.comments ??
      th?.commentCount ??
      (Array.isArray(th?.comments) ? th.comments.length : 0)
  ),
  hasVoted: Boolean(th?.hasVoted),
  isPinned: Boolean(th?.isPinned),
  isResolved: Boolean(th?.isResolved),
});

const normalizeComment = (c: any, fallbackThreadId: string): ForumComment => ({
  ...c,
  threadId: c?.threadId || fallbackThreadId,
  authorName:
    c?.author?.profile?.fullName ||
    c?.authorName ||
    c?.author?.email ||
    'Người dùng',
  authorRole: c?.authorRole || c?.author?.role || 'MEMBER',
  isResolvedAnswer: Boolean(c?.isCorrectAnswer ?? c?.isResolvedAnswer),
});

const getRoomStatusBadge = (room: VirtualClassroomData) => {
  const now = Date.now();
  const start = room.startTime ? new Date(room.startTime).getTime() : NaN;
  const end = room.endTime ? new Date(room.endTime).getTime() : NaN;
  if (!Number.isNaN(start) && now < start) {
    return { label: 'Sắp diễn ra', className: 'bg-emerald-50 text-emerald-700' };
  }
  if (!Number.isNaN(end) && now > end) {
    return { label: 'Đã kết thúc', className: 'bg-gray-100 text-gray-600' };
  }
  if (!Number.isNaN(start)) {
    return { label: 'Đang diễn ra', className: 'bg-blue-50 text-blue-700' };
  }
  return { label: 'Trực tuyến', className: 'bg-emerald-50 text-emerald-700' };
};

export const LmsDiscussions: React.FC<LmsDiscussionsProps> = ({ classId, user, isAdminAuditor = false }) => {
  const isAdmin = user?.role === 'ADMIN' && !isAdminAuditor;
  const isTeacher = user?.role === 'TEACHER' && !isAdminAuditor;
  const { toast, showToast, clearToast } = useLmsToast();
  const [submitting, setSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<'forum' | 'virtual'>('forum');

  // Forum Threads & Comments (always fetched from BE)
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<ForumThread | null>(null);
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [newCommentText, setNewCommentText] = useState('');

  // Virtual Classrooms
  const [rooms, setRooms] = useState<VirtualClassroomData[]>([]);

  useEffect(() => {
    let active = true;
    setSelectedThread(null);
    setComments([]);
    setThreads([]);
    setRooms([]);

    const fetchDiscussions = async () => {
      const [thRes, roomRes] = await Promise.allSettled([
        lmsService.getForumThreads(classId),
        lmsService.getVirtualClassrooms(classId),
      ]);
      if (!active) return;

      if (thRes.status === 'fulfilled') {
        const thData = thRes.value?.data?.data ?? thRes.value?.data;
        let votedMap: Record<string, boolean> = {};
        try {
          const rawVoted = localStorage.getItem(`lms_forum_voted_${user?.id || 'anon'}`);
          if (rawVoted) votedMap = JSON.parse(rawVoted);
        } catch {
          votedMap = {};
        }
        setThreads(
          Array.isArray(thData)
            ? thData.map((th: any) => {
                const norm = normalizeThread(th);
                return {
                  ...norm,
                  hasVoted: Boolean(th?.hasVoted ?? votedMap[norm.id]),
                };
              })
            : []
        );
      }
      if (roomRes.status === 'fulfilled') {
        const roomData = roomRes.value?.data?.data ?? roomRes.value?.data;
        setRooms(Array.isArray(roomData) ? roomData : []);
      }
    };
    fetchDiscussions();
    return () => {
      active = false;
    };
  }, [classId]);

  // Modals
  const [showNewThreadModal, setShowNewThreadModal] = useState(false);
  const [threadTitle, setThreadTitle] = useState('');
  const [threadContent, setThreadContent] = useState('');

  const [showCreateRoomModal, setShowCreateRoomModal] = useState(false);
  const [roomForm, setRoomForm] = useState<VirtualClassroomData>({
    classId,
    title: '',
    platform: 'JITSI',
    meetingUrl: '',
    startTime: '',
    endTime: '',
  });

  // Add Recording Modal
  const [recordingRoomId, setRecordingRoomId] = useState<string | null>(null);
  const [recForm, setRecForm] = useState({ title: '', url: '', duration: '1h 30m' });

  useEscapeKey(showNewThreadModal, () => setShowNewThreadModal(false));
  useEscapeKey(showCreateRoomModal, () => setShowCreateRoomModal(false));
  useEscapeKey(Boolean(recordingRoomId), () => setRecordingRoomId(null));

  const handleOpenThread = async (th: ForumThread) => {
    setSelectedThread(th);
    setLoadingComments(true);
    try {
      const res = await lmsService.getForumThreadDetail(th.id);
      const detail = res?.data?.data || res?.data;
      if (Array.isArray(detail?.comments)) {
        const normalized = detail.comments.map((c: any) => normalizeComment(c, th.id));
        setComments((prev) => [
          ...prev.filter((c) => c.threadId !== th.id),
          ...normalized,
        ]);
      }
    } catch {
      // keep currently loaded comments
    } finally {
      setLoadingComments(false);
    }
  };

  const handleVoteThread = async (threadId: string) => {
    if (isAdminAuditor) return;
    const target = threads.find((t) => t.id === threadId);
    const nextVote = target?.hasVoted ? 0 : 1;

    try {
      const res = await lmsService.voteForum({ threadId, vote: nextVote });
      const data = res?.data?.data || res?.data;
      const nextHasVoted = nextVote === 1;
      try {
        const key = `lms_forum_voted_${user?.id || 'anon'}`;
        const raw = localStorage.getItem(key);
        const map: Record<string, boolean> = raw ? JSON.parse(raw) : {};
        if (nextHasVoted) map[threadId] = true;
        else delete map[threadId];
        localStorage.setItem(key, JSON.stringify(map));
      } catch {
        // ignore storage error
      }
      setThreads((prev) =>
        prev.map((t) => {
          if (t.id === threadId) {
            const serverCount =
              typeof data?.upvotes === 'number'
                ? data.upvotes
                : t.hasVoted
                ? Math.max(0, t.votes - 1)
                : t.votes + 1;
            return { ...t, votes: serverCount, hasVoted: nextHasVoted };
          }
          return t;
        })
      );
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể bình chọn bài thảo luận.', 'error');
    }
  };

  const handlePinThread = async (threadId: string) => {
    if (isAdminAuditor) return;
    const target = threads.find((t) => t.id === threadId);
    const nextPinned = !target?.isPinned;
    try {
      await lmsService.pinForumThread(threadId, nextPinned);
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, isPinned: nextPinned } : t))
      );
      showToast(nextPinned ? 'Đã ghim bài thảo luận lên đầu.' : 'Đã bỏ ghim bài thảo luận.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể cập nhật trạng thái ghim.', 'error');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || !selectedThread || isAdminAuditor) return;

    try {
      const res = await lmsService.createForumComment(selectedThread.id, { content: newCommentText.trim() });
      const created = res?.data?.data || res?.data;
      const newCom: ForumComment = normalizeComment(
        {
          ...(created || {}),
          id: created?.id || `com-${Date.now()}`,
          threadId: selectedThread.id,
          authorName:
            created?.author?.profile?.fullName ||
            created?.authorName ||
            user?.profile?.fullName ||
            user?.fullName ||
            user?.email ||
            'Người dùng hiện tại',
          authorRole: created?.author?.role || created?.authorRole || user?.role || 'STUDENT',
          content: created?.content || newCommentText.trim(),
          createdAt: created?.createdAt || new Date().toISOString(),
          isResolvedAnswer: Boolean(created?.isCorrectAnswer ?? created?.isResolvedAnswer),
        },
        selectedThread.id
      );

      setComments((prev) => [...prev, newCom]);
      setThreads((prev) =>
        prev.map((t) => (t.id === selectedThread.id ? { ...t, commentCount: t.commentCount + 1 } : t))
      );
      setNewCommentText('');
      showToast('Đã gửi bình luận thành công.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể gửi bình luận lên máy chủ.', 'error');
    }
  };

  const handleMarkResolved = async (commentId: string) => {
    if (isAdminAuditor) return;
    try {
      await lmsService.markCommentResolved(commentId, true);
      setComments((prev) =>
        prev.map((c) => ({ ...c, isResolvedAnswer: c.id === commentId ? true : c.isResolvedAnswer }))
      );
      if (selectedThread) {
        setSelectedThread({ ...selectedThread, isResolved: true });
        setThreads((prev) =>
          prev.map((t) => (t.id === selectedThread.id ? { ...t, isResolved: true } : t))
        );
      }
      showToast('Đã đánh dấu câu trả lời hữu ích.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể đánh dấu câu trả lời.', 'error');
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isAdminAuditor) return;
    setSubmitting(true);
    try {
      const res = await lmsService.createForumThread(classId, {
        title: threadTitle.trim(),
        content: threadContent.trim(),
      });
      const created = res?.data?.data || res?.data;
      const newTh: ForumThread = normalizeThread({
        ...(created || {}),
        id: created?.id || `th-${Date.now()}`,
        classId,
        title: created?.title || threadTitle.trim(),
        content: created?.content || threadContent.trim(),
        authorName:
          created?.author?.profile?.fullName ||
          created?.authorName ||
          user?.profile?.fullName ||
          user?.fullName ||
          user?.email ||
          'Người dùng hiện tại',
        authorRole: created?.author?.role || created?.authorRole || user?.role || 'STUDENT',
        isPinned: Boolean(created?.isPinned),
        isResolved: Boolean(created?.isResolved),
        votes: Number(created?.upvotes ?? created?.votes ?? 0),
        commentCount: Number(created?._count?.comments ?? created?.commentCount ?? 0),
        createdAt: created?.createdAt || new Date().toISOString(),
      });

      setThreads((prev) => [newTh, ...prev]);
      setThreadTitle('');
      setThreadContent('');
      setShowNewThreadModal(false);
      showToast('Đã đăng câu hỏi thảo luận mới.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể đăng câu hỏi thảo luận.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isAdminAuditor) return;
    const startDate = new Date(roomForm.startTime);
    if (!roomForm.startTime || Number.isNaN(startDate.getTime())) {
      showToast('Vui lòng chọn thời gian bắt đầu hợp lệ.', 'error');
      return;
    }
    const endDate = roomForm.endTime ? new Date(roomForm.endTime) : null;
    if (endDate && (Number.isNaN(endDate.getTime()) || endDate <= startDate)) {
      showToast('Thời gian kết thúc phải sau thời gian bắt đầu.', 'error');
      return;
    }

    const payload: VirtualClassroomData = {
      ...roomForm,
      classId,
      startTime: startDate.toISOString(),
      endTime: endDate
        ? endDate.toISOString()
        : new Date(startDate.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    };

    setSubmitting(true);
    try {
      const res = await lmsService.createVirtualClassroom(classId, payload);
      const created = res?.data?.data || res?.data;
      const newR: VirtualClassroomData = {
        ...payload,
        ...(created || {}),
        id: created?.id || `room-${Date.now()}`,
        recordings: Array.isArray(created?.recordings) ? created.recordings : [],
      };

      setRooms((prev) => [newR, ...prev]);
      setRoomForm({
        classId,
        title: '',
        platform: 'JITSI',
        meetingUrl: '',
        startTime: '',
        endTime: '',
      });
      setShowCreateRoomModal(false);
      showToast('Đã tạo phòng học trực tuyến mới.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể tạo phòng học trực tuyến.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddRecording = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordingRoomId || !recForm.title.trim() || !recForm.url.trim() || submitting) return;

    setSubmitting(true);
    try {
      const res = await lmsService.updateRecording(recordingRoomId, {
        recordingUrl: recForm.url.trim(),
        title: recForm.title.trim(),
        duration: recForm.duration.trim() || '1h 30m',
      });
      const updatedRoom = res?.data?.data || res?.data;
      const newRec = {
        id: `rec-${Date.now()}`,
        title: recForm.title.trim(),
        url: recForm.url.trim(),
        duration: recForm.duration.trim() || '1h 30m',
      };

      setRooms((prev) =>
        prev.map((r) =>
          r.id === recordingRoomId
            ? {
                ...r,
                recordings: Array.isArray(updatedRoom?.recordings)
                  ? updatedRoom.recordings
                  : [...(r.recordings || []), newRec],
              }
            : r
        )
      );
      setRecForm({ title: '', url: '', duration: '1h 30m' });
      setRecordingRoomId(null);
      showToast('Đã gắn video ghi hình vào phòng học thành công.');
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Không thể gắn video ghi hình.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const activeThreadComments = selectedThread
    ? comments.filter((c) => c.threadId === selectedThread.id)
    : [];

  return (
    <div className="space-y-6">
      {/* Tab Switcher & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex rounded-xl bg-gray-100 p-1 self-start">
          <button
            onClick={() => setActiveTab('forum')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'forum' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Diễn Đàn Hỏi Đáp Q&A ({threads.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('virtual')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'virtual' ? 'bg-white text-blue-700 shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Video className="h-4 w-4" />
            <span>Lớp Học Ảo & Video Bài Giảng ({rooms.length})</span>
          </button>
        </div>

        <div>
          {isAdminAuditor ? (
            <span className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 shadow-2xs">
              <span>Thanh Tra Diễn Đàn & Phòng Học (Auditor Mode)</span>
            </span>
          ) : activeTab === 'forum' ? (
            <button
              onClick={() => setShowNewThreadModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Đặt Câu Hỏi Mới</span>
            </button>
          ) : (
            (isTeacher || isAdmin) && (
              <button
                onClick={() => setShowCreateRoomModal(true)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition shadow-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo Phòng Học Trực Tuyến</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* 1. FORUM TAB */}
      {activeTab === 'forum' && (
        <div className="space-y-4">
          {threads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
              <MessageSquare className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Chưa có chủ đề thảo luận nào trong lớp này</p>
              <p className="mt-1 text-gray-400">
                {!isAdminAuditor
                  ? 'Bấm "Đặt Câu Hỏi Mới" để bắt đầu thảo luận cùng giảng viên và lớp.'
                  : 'Giảng viên và sinh viên chưa tạo chủ đề thảo luận nào.'}
              </p>
            </div>
          ) : (
            threads.map((th) => (
            <div
              key={th.id}
              onClick={() => void handleOpenThread(th)}
              className="rounded-2xl border border-gray-100 bg-white p-5 shadow-xs hover:border-gray-200 cursor-pointer transition space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {th.isPinned && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        <Pin className="h-2.5 w-2.5" /> Đã ghim
                      </span>
                    )}
                    {th.isResolved && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <CheckCircle className="h-2.5 w-2.5" /> Đã giải quyết
                      </span>
                    )}
                    <h4 className="text-sm font-bold text-gray-900">{th.title}</h4>
                  </div>
                  <p className="text-xs text-gray-600 line-clamp-2">{th.content}</p>
                </div>

                {/* Vote button */}
                <button
                  disabled={isAdminAuditor}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isAdminAuditor) handleVoteThread(th.id);
                  }}
                  className={`flex flex-col items-center justify-center rounded-xl p-2 min-w-10 border transition ${
                    isAdminAuditor
                      ? 'bg-gray-50 border-gray-100 text-gray-400 cursor-default'
                      : th.hasVoted
                      ? 'bg-blue-50 border-blue-200 text-blue-600 font-bold cursor-pointer'
                      : 'bg-gray-50 border-gray-100 text-gray-600 hover:bg-gray-100 cursor-pointer'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5 mb-0.5" />
                  <span className="text-xs font-mono">{th.votes}</span>
                </button>
              </div>

              {/* Author & Footer */}
              <div className="flex items-center justify-between text-[11px] text-gray-500 border-t border-gray-50 pt-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-gray-700">{th.authorName}</span>
                  <span>•</span>
                  <span>{new Date(th.createdAt).toLocaleDateString('vi-VN')}</span>
                </div>

                <div className="flex items-center gap-3">
                  {!isAdminAuditor && (isAdmin || isTeacher) && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePinThread(th.id);
                      }}
                      className="text-gray-400 hover:text-amber-600 cursor-pointer font-medium"
                    >
                      {th.isPinned ? 'Bỏ ghim' : 'Ghim bài'}
                    </button>
                  )}
                  <span className="flex items-center gap-1 text-blue-600 font-semibold">
                    <MessageSquare className="h-3 w-3" />
                    {th.commentCount} bình luận
                  </span>
                </div>
              </div>
            </div>
          ))
          )}
        </div>
      )}

      {/* 2. VIRTUAL CLASSROOM TAB */}
      {activeTab === 'virtual' && (
        <div className="space-y-6">
          {rooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
              <Video className="mx-auto h-8 w-8 text-gray-300 mb-2" />
              <p className="text-sm font-semibold text-gray-700">Chưa có phòng học trực tuyến nào được tạo</p>
              <p className="mt-1 text-gray-400">
                {isTeacher || isAdmin
                  ? 'Bấm "Tạo Phòng Học Trực Tuyến" để lên lịch học online cho lớp.'
                  : 'Giảng viên chưa tạo lịch phòng học trực tuyến cho lớp này.'}
              </p>
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rooms.map((room) => {
              const roomStatus = getRoomStatusBadge(room);
              return (
              <div
                key={room.id}
                className="rounded-2xl border border-gray-100 bg-white p-6 shadow-xs space-y-4 hover:border-gray-200 transition"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 uppercase">
                        {room.platform}
                      </span>
                      <span className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${roomStatus.className}`}>
                        {roomStatus.label}
                      </span>
                    </div>
                    {!isAdminAuditor && (isAdmin || isTeacher) && room.id && (
                      <button
                        onClick={() => setRecordingRoomId(room.id!)}
                        className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        + Gắn Video Ghi Hình
                      </button>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-gray-900">{room.title}</h4>
                </div>

                <div className="rounded-xl bg-gray-50/70 p-3 text-xs text-gray-600 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-gray-400" />
                    <span>Bắt đầu: {new Date(room.startTime).toLocaleString('vi-VN')}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-gray-400" />
                    <span>Kết thúc: {new Date(room.endTime).toLocaleTimeString('vi-VN')}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <a
                    href={room.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition cursor-pointer shadow-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Tham Gia Buổi Học</span>
                  </a>

                  {room.recordings && room.recordings.length > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-600">
                      Có {room.recordings.length} video ghi hình
                    </span>
                  )}
                </div>

                {/* Recordings list */}
                {room.recordings && room.recordings.length > 0 && (
                  <div className="border-t border-gray-100 pt-3 space-y-2">
                    <p className="text-[11px] font-bold text-gray-700">Video xem lại buổi học:</p>
                    {room.recordings.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Video className="h-3.5 w-3.5 text-rose-500" />
                          <span className="font-medium text-gray-800">{rec.title}</span>
                          <span className="text-[10px] text-gray-400">({rec.duration})</span>
                        </div>
                        <a
                          href={rec.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 font-semibold hover:underline"
                        >
                          Xem lại
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
            })}
          </div>
          )}
        </div>
      )}

      {/* MODAL: Thread Detail & Nested Comments */}
      {selectedThread && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl animate-in fade-in max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between border-b border-gray-100 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {selectedThread.isResolved && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      ✓ Đã có câu trả lời chính xác
                    </span>
                  )}
                  <span className="text-xs text-gray-400">
                    Bởi {selectedThread.authorName} ({selectedThread.authorRole})
                  </span>
                </div>
                <h3 className="text-base font-bold text-gray-900">{selectedThread.title}</h3>
              </div>
              <button
                onClick={() => setSelectedThread(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Question full body */}
            <div className="rounded-xl bg-gray-50/70 p-4 border border-gray-100 text-xs text-gray-700 leading-relaxed">
              {selectedThread.content}
            </div>

            {/* Comments List */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Bình Luận & Câu Trả Lời ({activeThreadComments.length})
              </h4>

              {loadingComments ? (
                <div className="rounded-xl border border-gray-100 p-4 text-center text-xs text-gray-400">
                  Đang tải bình luận từ máy chủ...
                </div>
              ) : activeThreadComments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-200 p-4 text-center text-xs text-gray-400">
                  Chưa có bình luận nào cho câu hỏi này. Hãy là người đầu tiên phản hồi!
                </div>
              ) : (
                activeThreadComments.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-xl p-4 border text-xs space-y-2 transition ${
                      c.isResolvedAnswer
                        ? 'border-emerald-300 bg-emerald-50/50 shadow-2xs'
                        : 'border-gray-100 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-800">{c.authorName}</span>
                        <span
                          className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                            c.authorRole === 'TEACHER' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {c.authorRole}
                        </span>
                        <span className="text-[10px] text-gray-400">
                          {new Date(c.createdAt).toLocaleTimeString('vi-VN')}
                        </span>
                      </div>

                      {c.isResolvedAnswer ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle className="h-3 w-3" /> Đáp án chính xác
                        </span>
                      ) : (
                        !isAdminAuditor && (isAdmin || isTeacher) && (
                          <button
                            onClick={() => handleMarkResolved(c.id)}
                            className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                          >
                            Đánh dấu đúng
                          </button>
                        )
                      )}
                    </div>

                    <p className="text-gray-700 leading-relaxed">{c.content}</p>
                  </div>
                ))
              )}
            </div>

            {/* Add Comment Input */}
            {!isAdminAuditor ? (
              <form onSubmit={handleAddComment} className="flex gap-2 pt-2 border-t border-gray-100">
                <input
                  type="text"
                  placeholder="Nhập câu trả lời hoặc thảo luận của bạn..."
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  className="flex-1 rounded-xl border border-gray-200 px-3.5 py-2 text-xs outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Gửi</span>
                </button>
              </form>
            ) : (
              <div className="pt-2 border-t border-gray-100 text-center text-[11px] text-indigo-600 font-medium">
                Chế độ Thanh tra (Chỉ đọc) — Không thể gửi bình luận hoặc chỉnh sửa thảo luận.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Đặt câu hỏi mới */}
      {showNewThreadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Đặt Câu Hỏi / Tạo Thảo Luận Mới</h3>
              <button
                onClick={() => setShowNewThreadModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateThread} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu Đề Thảo Luận</label>
                <input
                  type="text"
                  placeholder="Mô tả ngắn gọn vấn đề bạn gặp phải..."
                  value={threadTitle}
                  onChange={(e) => setThreadTitle(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Chi Tiết Thắc Mắc</label>
                <textarea
                  rows={4}
                  placeholder="Cung cấp ngữ cảnh, đoạn code hoặc lỗi bạn đang gặp..."
                  value={threadContent}
                  onChange={(e) => setThreadContent(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewThreadModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton loading={submitting} label="Đăng Câu Hỏi" loadingLabel="Đang đăng..." />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Tạo phòng học trực tuyến */}
      {showCreateRoomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Tạo Buổi Học Trực Tuyến Mới</h3>
              <button
                onClick={() => setShowCreateRoomModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Chủ Đề Buổi Học</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Hướng dẫn đồ án & Giải đáp trực tuyến..."
                  value={roomForm.title}
                  onChange={(e) => setRoomForm({ ...roomForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Nền Tảng Trực Tuyến</label>
                <select
                  value={roomForm.platform}
                  onChange={(e: any) => setRoomForm({ ...roomForm, platform: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                >
                  <option value="JITSI">Jitsi Meet (Tích hợp sẵn)</option>
                  <option value="ZOOM">Zoom Meeting</option>
                  <option value="TEAMS">Microsoft Teams</option>
                  <option value="LIVEKIT">LiveKit Stream</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Đường Dẫn Họp Trực Tuyến (URL)</label>
                <input
                  type="url"
                  placeholder="https://meet.jit.si/... / https://zoom.us/..."
                  value={roomForm.meetingUrl}
                  onChange={(e) => setRoomForm({ ...roomForm, meetingUrl: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Bắt đầu</label>
                  <input
                    type="datetime-local"
                    value={roomForm.startTime}
                    onChange={(e) => setRoomForm({ ...roomForm, startTime: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">Kết thúc</label>
                  <input
                    type="datetime-local"
                    value={roomForm.endTime}
                    onChange={(e) => setRoomForm({ ...roomForm, endTime: e.target.value })}
                    className="w-full rounded-lg border border-gray-200 p-2 outline-none"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateRoomModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton
                  loading={submitting}
                  label="Lưu & Lên Lịch"
                  loadingLabel="Đang tạo phòng..."
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                />
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Gắn Video Ghi Hình */}
      {recordingRoomId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Gắn Video Ghi Hình Buổi Học</h3>
              <button
                onClick={() => setRecordingRoomId(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddRecording} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Tiêu đề Video</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Video Ghi hình Buổi 2: Tối ưu SQL..."
                  value={recForm.title}
                  onChange={(e) => setRecForm({ ...recForm, title: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Đường dẫn Video (URL)</label>
                <input
                  type="url"
                  placeholder="https://storage.preskool.edu.vn/recordings/..."
                  value={recForm.url}
                  onChange={(e) => setRecForm({ ...recForm, url: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Thời lượng</label>
                <input
                  type="text"
                  placeholder="Ví dụ: 1h 45m"
                  value={recForm.duration}
                  onChange={(e) => setRecForm({ ...recForm, duration: e.target.value })}
                  className="w-full rounded-lg border border-gray-200 p-2.5 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordingRoomId(null)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <LmsSubmitButton loading={submitting} label="Lưu Video" loadingLabel="Đang lưu..." />
              </div>
            </form>
          </div>
        </div>
      )}

      <LmsToast toast={toast} onClose={clearToast} />
    </div>
  );
};

export default LmsDiscussions;
