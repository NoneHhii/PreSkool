import React, { useState, useEffect, useRef } from 'react';
import {
  teamsService,
  type TeamData,
  type TeamChannel,
  type ChatMessage,
  type ChannelFileItem,
  type ChannelTask,
  type TaskStatus,
  type TaskPriority,
  type CodeSnippet,
  type MessageAttachment,
} from '../../../../services/teams.service';
import { socketService } from '../../../../services/socket.service';
import {
  Hash,
  Lock,
  Send,
  Video,
  Pin,
  Reply,
  Code,
  Copy,
  Check,
  ExternalLink,
  FileText,
  CheckSquare,
  Plus,
  X,
  AlertCircle,
  Trash2,
  Folder,
  Calendar,
  RefreshCw,
} from 'lucide-react';

// ============================================================
// 1. HELPER FUNCTIONS AN TOÀN DỮ LIỆU (CHỐNG CRASH)
// ============================================================

// 1. Lấy tên người gửi an toàn
export const getSenderName = (msg: any): string => {
  const name =
    msg?.sender?.profile?.fullName ||
    msg?.senderName ||
    msg?.sender?.fullName ||
    msg?.sender?.username ||
    msg?.sender?.email ||
    'Người dùng';
  return String(name).trim() || 'Người dùng';
};

// 2. Lấy chữ cái đầu an toàn (không bao giờ crash .charAt)
export const getInitial = (name?: string | null): string => {
  const safe = String(name || 'U').trim();
  return (safe.charAt(0) || 'U').toUpperCase();
};

// 3. Chuẩn hóa reactions từ DB (Record<string, string[]> hoặc mảng) về mảng hiển thị
export const normalizeReactions = (
  rawReactions: any,
  currentUserId: string
): { emoji: string; count: number; users: string[]; hasReacted: boolean }[] => {
  if (!rawReactions) return [];
  if (Array.isArray(rawReactions)) {
    return rawReactions
      .map((r: any) => {
        const users = Array.isArray(r?.users) ? r.users : [];
        const count = typeof r?.count === 'number' ? r.count : users.length;
        return {
          emoji: String(r?.reaction || r?.emoji || ''),
          count,
          users,
          hasReacted: Boolean(r?.hasReacted || users.includes(currentUserId)),
        };
      })
      .filter((r) => r.emoji && r.count > 0);
  }
  if (typeof rawReactions === 'object') {
    return Object.entries(rawReactions)
      .map(([emoji, users]) => {
        const userList = Array.isArray(users) ? (users as string[]) : [];
        return {
          emoji,
          count: userList.length,
          users: userList,
          hasReacted: userList.includes(currentUserId),
        };
      })
      .filter((r) => r.emoji && r.count > 0);
  }
  return [];
};

// 4. Chuẩn hóa toàn bộ tin nhắn từ Backend hoặc Socket
export const normalizeChatMessage = (raw: any, currentUserId: string): ChatMessage => {
  const senderName = getSenderName(raw);
  const replyRaw = raw?.replyToMessage || raw?.replyTo;
  const replyToMessage = replyRaw
    ? {
        id: String(replyRaw.id || ''),
        senderName: getSenderName(replyRaw),
        content: String(replyRaw.content || ''),
      }
    : undefined;

  const normalizedReactions = normalizeReactions(raw?.reactions, currentUserId).map((r) => ({
    reaction: r.emoji,
    count: r.count,
    users: r.users,
    hasReacted: r.hasReacted,
  }));

  return {
    ...raw,
    id: String(raw?.id || `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    channelId: String(raw?.channelId || ''),
    senderId: String(raw?.senderId || raw?.sender?.id || ''),
    senderName,
    senderAvatar: raw?.senderAvatar || raw?.sender?.profile?.avatarUrl,
    senderRole: raw?.senderRole || raw?.sender?.role,
    content: String(raw?.content || ''),
    isPinned: Boolean(raw?.isPinned),
    codeSnippet:
      raw?.codeSnippet && typeof raw.codeSnippet === 'object' && raw.codeSnippet.code
        ? raw.codeSnippet
        : undefined,
    attachments: Array.isArray(raw?.attachments) ? raw.attachments : undefined,
    replyToId: raw?.replyToId || replyRaw?.id,
    replyToMessage,
    reactions: normalizedReactions,
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
};

// ============================================================
// 2. MAIN COMPONENT PROPS & COMPONENT
// ============================================================

export interface TeamsChannelChatProps {
  team: TeamData;
  channel: TeamChannel;
  user: any;
  onStartMeeting?: (roomCode?: string, title?: string) => void;
}

export const TeamsChannelChat: React.FC<TeamsChannelChatProps> = ({
  team,
  channel,
  user,
  onStartMeeting,
}) => {
  const currentUserId = String(user?.id || '');
  const currentUserName = user?.profile?.fullName || user?.fullName || user?.username || 'Bạn';
  const currentUserRole = String(user?.role || '').toUpperCase();
  const isTeacherOrAdmin =
    currentUserRole === 'TEACHER' || currentUserRole === 'ADMIN' || team?.role === 'OWNER';

  // Tabs: 'posts' | 'files' | 'tasks'
  const [activeTab, setActiveTab] = useState<'posts' | 'files' | 'tasks'>('posts');

  // Channel announcement check
  const isAnnouncementOnly = Boolean(
    channel.isAnnouncementOnly ||
    channel.isGeneral ||
    (channel.name || '').toLowerCase() === 'general' ||
    (channel.displayName || '').toLowerCase().includes('chung')
  );

  // Channel Chat Lock state
  const [isChannelChatLocked, setIsChannelChatLocked] = useState<boolean>(() => {
    try {
      const map = JSON.parse(localStorage.getItem('preskool_locked_channels') || '{}');
      return Boolean(map[channel?.id]);
    } catch {
      return false;
    }
  });

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);

  // Code snippet state
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [codeLang, setCodeLang] = useState('typescript');
  const [codeBody, setCodeBody] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Typing indicators
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageInputRef = useRef<HTMLInputElement | null>(null);

  // Files tab state
  const [files, setFiles] = useState<ChannelFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [showAddFileModal, setShowAddFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileUrl, setNewFileUrl] = useState('');
  const [newFileFolder, setNewFileFolder] = useState('Tài Liệu Chung');
  const [submittingFile, setSubmittingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Tasks tab state
  const [tasks, setTasks] = useState<ChannelTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>('TODO');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('MEDIUM');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [submittingTask, setSubmittingTask] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);

  // ============================================================
  // 3. LOAD DATA & SOCKET LIFECYCLE
  // ============================================================
  useEffect(() => {
    if (!channel?.id) return;

    setReplyingTo(null);

    // Sync lock state from localStorage
    try {
      const map = JSON.parse(localStorage.getItem('preskool_locked_channels') || '{}');
      setIsChannelChatLocked(Boolean(map[channel.id]));
    } catch {
      setIsChannelChatLocked(false);
    }

    // Join Socket.IO channel room
    socketService.emit('join_channel', channel.id);

    // 1. Fetch Channel Messages
    setLoadingMessages(true);
    teamsService
      .getChannelMessages(channel.id)
      .then((res: any) => {
        if (Array.isArray(res.data?.data)) {
          setMessages(res.data.data.map((m: any) => normalizeChatMessage(m, currentUserId)));
        } else {
          setMessages([]);
        }
      })
      .catch((err: any) => {
        console.error('Lỗi khi tải tin nhắn kênh:', err);
        setMessages([]);
      })
      .finally(() => {
        setLoadingMessages(false);
      });

    // 2. Fetch Channel Files
    setLoadingFiles(true);
    teamsService
      .getChannelFiles(channel.id)
      .then((res: any) => {
        if (Array.isArray(res.data?.data)) {
          setFiles(res.data.data);
        } else {
          setFiles([]);
        }
      })
      .catch((err: any) => {
        console.error('Lỗi khi tải tài liệu kênh:', err);
        setFiles([]);
      })
      .finally(() => {
        setLoadingFiles(false);
      });

    // 3. Fetch Channel Kanban Tasks
    setLoadingTasks(true);
    teamsService
      .getChannelTasks(channel.id)
      .then((res: any) => {
        const raw = res.data?.data;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          const flattened = Object.values(raw).flat() as ChannelTask[];
          setTasks(flattened);
        } else if (Array.isArray(raw)) {
          setTasks(raw);
        } else {
          setTasks([]);
        }
      })
      .catch((err: any) => {
        console.error('Lỗi khi tải công việc kênh:', err);
        setTasks([]);
      })
      .finally(() => {
        setLoadingTasks(false);
      });

    // Listen for new messages via Socket.IO
    const handleNewMessage = (rawMsg: any) => {
      if (!rawMsg) return;
      if (rawMsg?.__controlType === 'CHANNEL_CHAT_LOCK' && rawMsg.channelId === channel.id) {
        const locked = Boolean(rawMsg.isLocked);
        setIsChannelChatLocked(locked);
        try {
          const map = JSON.parse(localStorage.getItem('preskool_locked_channels') || '{}');
          map[channel.id] = locked;
          localStorage.setItem('preskool_locked_channels', JSON.stringify(map));
        } catch {}
        return;
      }
      const msg = normalizeChatMessage(rawMsg, currentUserId);
      if (msg.channelId === channel.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    };

    // Listen for typing events from Socket.IO
    const handleUserTyping = (data: { userId: string; userName: string; isTyping: boolean }) => {
      if (!data?.userId || data.userId === currentUserId) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (data.isTyping) {
          next[data.userId] = data.userName || 'Thành viên';
        } else {
          delete next[data.userId];
        }
        return next;
      });
    };

    socketService.on('new_channel_message', handleNewMessage);
    socketService.on('user_typing', handleUserTyping);

    return () => {
      socketService.emit('leave_channel', channel.id);
      socketService.off('new_channel_message', handleNewMessage);
      socketService.off('user_typing', handleUserTyping);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [channel.id, currentUserId]);

  // Auto scroll to bottom when messages update
  useEffect(() => {
    if (activeTab === 'posts') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeTab]);

  // ============================================================
  // 4. CHAT ACTIONS
  // ============================================================
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputMessage(val);

    // Emit typing indicator to socket
    socketService.emit('typing', {
      channelId: channel.id,
      isTyping: true,
      userName: currentUserName,
    });

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketService.emit('typing', {
        channelId: channel.id,
        isTyping: false,
        userName: currentUserName,
      });
    }, 1500);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() && !codeBody.trim()) return;

    // Check announcement constraint
    if (isAnnouncementOnly && !isTeacherOrAdmin && !replyingTo) {
      alert(
        'Kênh Chung (#General) chỉ dành cho Giảng viên đăng thông báo chính thức. Bạn chỉ có thể trả lời (Reply) vào thông báo hiện có!'
      );
      return;
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    socketService.emit('typing', {
      channelId: channel.id,
      isTyping: false,
      userName: currentUserName,
    });

    setSendingMessage(true);
    const snippet: CodeSnippet | undefined = codeBody.trim()
      ? { language: codeLang, code: codeBody }
      : undefined;

    try {
      const res = await teamsService.sendChannelMessage(channel.id, {
        content: inputMessage.trim(),
        codeSnippet: snippet,
        replyToId: replyingTo?.id,
      });

      const savedMsg = res.data?.data;
      if (savedMsg) {
        const enrichedSavedMsg = replyingTo
          ? {
              ...savedMsg,
              replyToId: savedMsg.replyToId || replyingTo.id,
              replyToMessage: {
                id: replyingTo.id,
                senderName: getSenderName(replyingTo),
                content: replyingTo.content,
              },
            }
          : savedMsg;
        const normalized = normalizeChatMessage(enrichedSavedMsg, currentUserId);
        // Emit to socket for peers in the channel room
        socketService.emit('channel_message', {
          channelId: channel.id,
          message: enrichedSavedMsg,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === normalized.id) ? prev : [...prev, normalized]
        );
      }

      setInputMessage('');
      setCodeBody('');
      setShowCodeInput(false);
      setReplyingTo(null);
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Không thể gửi tin nhắn.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleReaction = async (msgId: string, emoji: string) => {
    try {
      const res = await teamsService.reactMessage(msgId, emoji, true);
      const updated = res.data?.data;
      if (updated?.reactions) {
        const nextReactions = normalizeReactions(updated.reactions, currentUserId).map((r) => ({
          reaction: r.emoji,
          count: r.count,
          users: r.users,
          hasReacted: r.hasReacted,
        }));
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: nextReactions } : m))
        );
      }
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Lỗi khi thả cảm xúc.');
    }
  };

  const handleTogglePin = async (msg: ChatMessage) => {
    try {
      const nextPinned = !msg.isPinned;
      await teamsService.pinMessage(msg.id, nextPinned, true);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isPinned: nextPinned } : m))
      );
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Lỗi khi ghim tin nhắn.');
    }
  };

  const handleToggleChannelChatLock = () => {
    const nextLock = !isChannelChatLocked;
    setIsChannelChatLocked(nextLock);
    try {
      const map = JSON.parse(localStorage.getItem('preskool_locked_channels') || '{}');
      map[channel.id] = nextLock;
      localStorage.setItem('preskool_locked_channels', JSON.stringify(map));
    } catch {}

    // Emit socket event to notify other clients in the channel
    socketService.emit('channel_message', {
      channelId: channel.id,
      message: {
        __controlType: 'CHANNEL_CHAT_LOCK',
        channelId: channel.id,
        isLocked: nextLock,
      },
    });
  };

  const handleMeetNowInChannel = async () => {
    const meetingTitle = `Họp trực tuyến trong kênh #${channel.displayName || channel.name}`;
    const startTime = new Date().toISOString();
    const endTime = new Date(Date.now() + 7200000).toISOString();

    let realMeetingId = '';
    try {
      const res = await teamsService.scheduleMeeting({
        title: meetingTitle,
        teamId: team.id,
        channelId: channel.id,
        startTime,
        endTime,
      });
      realMeetingId = res.data?.data?.id || '';
    } catch (err: any) {
      console.warn('Lỗi khi tạo cuộc họp với teamsService.scheduleMeeting:', err);
    }

    if (!realMeetingId) {
      alert('Không thể khởi tạo cuộc họp trên hệ thống máy chủ.');
      return;
    }

    try {
      const res = await teamsService.sendChannelMessage(channel.id, {
        content: `📢 Đã bắt đầu phiên họp trực tuyến trong kênh #${channel.displayName || channel.name}!`,
        attachments: [
          {
            name: `Tham gia phòng họp: ${meetingTitle}`,
            url: `https://meet.preskool.edu.vn/room/${realMeetingId}`,
            type: 'MEETING_CARD',
          },
        ],
      });

      const savedMsg = res.data?.data;
      if (savedMsg) {
        const normalized = normalizeChatMessage(savedMsg, currentUserId);
        socketService.emit('channel_message', {
          channelId: channel.id,
          message: savedMsg,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === normalized.id) ? prev : [...prev, normalized]
        );
      }

      onStartMeeting?.(realMeetingId, meetingTitle);
    } catch {
      onStartMeeting?.(realMeetingId, meetingTitle);
    }
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  // ============================================================
  // 5. FILES TAB ACTIONS
  // ============================================================
  const reloadFiles = async () => {
    setLoadingFiles(true);
    try {
      const res = await teamsService.getChannelFiles(channel.id);
      if (Array.isArray(res.data?.data)) {
        setFiles(res.data.data);
      }
    } catch (err: any) {
      console.error('Lỗi khi tải tài liệu:', err);
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleAddFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim() || !newFileUrl.trim()) return;

    setSubmittingFile(true);
    setFileError(null);
    try {
      await teamsService.registerChannelFile(channel.id, {
        name: newFileName.trim(),
        url: newFileUrl.trim(),
        folder: newFileFolder.trim() || 'Tài Liệu Chung',
      });
      await reloadFiles();
      setNewFileName('');
      setNewFileUrl('');
      setShowAddFileModal(false);
    } catch (err: any) {
      setFileError(err.response?.data?.message || err.message || 'Không thể lưu tài liệu.');
    } finally {
      setSubmittingFile(false);
    }
  };

  // ============================================================
  // 6. TASKS TAB ACTIONS
  // ============================================================
  const reloadTasks = async () => {
    setLoadingTasks(true);
    try {
      const res = await teamsService.getChannelTasks(channel.id);
      const raw = res.data?.data;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const flattened = Object.values(raw).flat() as ChannelTask[];
        setTasks(flattened);
      } else if (Array.isArray(raw)) {
        setTasks(raw);
      }
    } catch (err: any) {
      console.error('Lỗi khi tải công việc:', err);
    } finally {
      setLoadingTasks(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    setSubmittingTask(true);
    setTaskError(null);
    try {
      await teamsService.createChannelTask(channel.id, {
        title: newTaskTitle.trim(),
        description: newTaskDesc.trim() || undefined,
        status: newTaskStatus,
        priority: newTaskPriority,
        dueDate: newTaskDueDate || undefined,
      });
      await reloadTasks();
      setNewTaskTitle('');
      setNewTaskDesc('');
      setShowAddTaskModal(false);
    } catch (err: any) {
      setTaskError(err.response?.data?.message || err.message || 'Không thể tạo công việc.');
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (taskId: string, nextStatus: TaskStatus) => {
    try {
      await teamsService.updateTask(taskId, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t))
      );
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Không thể cập nhật trạng thái.');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa công việc này?')) return;
    try {
      await teamsService.deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Không thể xóa công việc.');
    }
  };

  const kanbanColumns: { status: TaskStatus; label: string; color: string }[] = [
    { status: 'TODO', label: 'Cần làm', color: 'border-blue-400 bg-blue-50/50' },
    { status: 'IN_PROGRESS', label: 'Đang làm', color: 'border-amber-400 bg-amber-50/50' },
    { status: 'REVIEW', label: 'Đang duyệt', color: 'border-purple-400 bg-purple-50/50' },
    { status: 'DONE', label: 'Hoàn thành', color: 'border-emerald-400 bg-emerald-50/50' },
  ];

  return (
    <div className="flex h-full flex-col bg-white overflow-hidden text-gray-800">
      {/* ============================================================ */}
      {/* 1. CHANNEL HEADER & TABS BAR */}
      {/* ============================================================ */}
      <div className="border-b border-gray-200 px-6 pt-3.5 pb-0 shrink-0 bg-white shadow-2xs">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-[#464775] font-bold shrink-0">
              {channel.type === 'PRIVATE' ? (
                <Lock className="h-4 w-4" />
              ) : isAnnouncementOnly ? (
                <span className="text-sm">📢</span>
              ) : (
                <Hash className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-gray-900 truncate">
                  {channel.displayName || channel.name}
                </h2>
                {isAnnouncementOnly && (
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                    Kênh Thông Báo
                  </span>
                )}
                {channel.type === 'PRIVATE' && (
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                    Riêng Tư
                  </span>
                )}
                {isChannelChatLocked && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 flex items-center gap-1">
                    <Lock className="h-2.5 w-2.5" /> Đã Khóa Chat
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 truncate">
                {channel.description || team.name}
              </p>
            </div>
          </div>

          {/* Quick Meet & Channel Chat Lock Buttons */}
          <div className="flex items-center gap-2">
            {isTeacherOrAdmin && (
              <button
                onClick={handleToggleChannelChatLock}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-xs cursor-pointer shrink-0 ${
                  isChannelChatLocked
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                }`}
                title={
                  isChannelChatLocked
                    ? 'Mở lại quyền thảo luận cho sinh viên'
                    : 'Tạm thời cấm sinh viên chat trong kênh'
                }
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{isChannelChatLocked ? 'Mở lại chat' : 'Cấm chat'}</span>
              </button>
            )}

            {isTeacherOrAdmin && (
              <button
                onClick={handleMeetNowInChannel}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition shadow-xs cursor-pointer shrink-0"
              >
                <Video className="h-4 w-4" />
                <span>Họp Trong Kênh</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-6 mt-3 text-xs font-medium border-t border-gray-100 pt-1">
          <button
            onClick={() => setActiveTab('posts')}
            className={`flex items-center gap-1.5 py-2.5 border-b-2 transition cursor-pointer ${
              activeTab === 'posts'
                ? 'border-[#464775] text-[#464775] font-bold'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>Bài Đăng Thảo Luận</span>
            <span className="rounded-full bg-gray-100 px-1.5 py-0.2 text-[10px] font-bold text-gray-600">
              {messages.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('files')}
            className={`flex items-center gap-1.5 py-2.5 border-b-2 transition cursor-pointer ${
              activeTab === 'files'
                ? 'border-[#464775] text-[#464775] font-bold'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Tệp Tài Liệu</span>
            <span className="rounded-full bg-gray-100 px-1.5 py-0.2 text-[10px] font-bold text-gray-600">
              {files.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('tasks')}
            className={`flex items-center gap-1.5 py-2.5 border-b-2 transition cursor-pointer ${
              activeTab === 'tasks'
                ? 'border-[#464775] text-[#464775] font-bold'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>Công Việc Kanban</span>
            <span className="rounded-full bg-gray-100 px-1.5 py-0.2 text-[10px] font-bold text-gray-600">
              {tasks.length}
            </span>
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. TAB: POSTS & DISCUSSION */}
      {/* ============================================================ */}
      {activeTab === 'posts' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-gray-50/40">
          {/* Messages list */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {loadingMessages && messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-gray-400 text-xs space-y-2">
                <RefreshCw className="h-6 w-6 animate-spin text-[#464775]" />
                <p>Đang tải tin nhắn thảo luận...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-gray-400 text-xs space-y-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-gray-200 text-gray-300">
                  <Hash className="h-6 w-6" />
                </div>
                <p className="font-semibold text-gray-700">Chưa có bài đăng nào trong kênh này</p>
                <p className="text-[11px] text-gray-400 max-w-sm">
                  {isAnnouncementOnly && !isTeacherOrAdmin
                    ? 'Kênh này chỉ dành cho Giảng viên đăng thông báo chính thức.'
                    : 'Hãy bắt đầu cuộc thảo luận đầu tiên để kết nối với lớp học!'}
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-2xl border border-gray-200/90 bg-white p-4 shadow-2xs hover:shadow-xs transition space-y-2.5 group"
                >
                  {/* Header of message */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-100 text-[#464775] font-bold text-xs shrink-0">
                        {getInitial(msg.senderName)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-gray-900">
                            {msg.senderName}
                          </span>
                          {msg.senderRole && (
                            <span
                              className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                                msg.senderRole === 'TEACHER'
                                  ? 'bg-amber-100 text-amber-800'
                                  : msg.senderRole === 'ADMIN'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-indigo-50 text-indigo-700'
                              }`}
                            >
                              {msg.senderRole}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-gray-400">
                          {new Date(msg.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {msg.isPinned && (
                        <span className="flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 text-[10px] font-bold">
                          <Pin className="h-3 w-3" /> Đã ghim
                        </span>
                      )}
                      {isTeacherOrAdmin && (
                        <button
                          onClick={() => handleTogglePin(msg)}
                          className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-amber-600 transition p-1 cursor-pointer"
                          title={msg.isPinned ? 'Bỏ ghim bài viết' : 'Ghim bài viết này'}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quoted reply */}
                  {(() => {
                    const rawReplyTo = (msg as any).replyTo || msg.replyToMessage;
                    const parentMsg = msg.replyToId
                      ? messages.find((m) => m.id === msg.replyToId)
                      : undefined;
                    if (!msg.replyToId && !rawReplyTo) return null;

                    const quotedSender = rawReplyTo
                      ? getSenderName(rawReplyTo)
                      : parentMsg
                      ? getSenderName(parentMsg)
                      : null;
                    const quotedText =
                      rawReplyTo?.content ||
                      parentMsg?.content ||
                      (rawReplyTo?.codeSnippet || parentMsg?.codeSnippet
                        ? '[Đoạn mã Code]'
                        : null);

                    return (
                      <div className="border-l-4 border-[#6264A7] bg-gray-100/80 px-3 py-1.5 rounded-r-lg text-[11px] text-gray-600 truncate">
                        {quotedSender && quotedText ? (
                          <>
                            <span className="font-bold text-[#6264A7]">{quotedSender}: </span>
                            <span className="text-gray-600">{quotedText}</span>
                          </>
                        ) : (
                          <span className="italic text-gray-500">Tin nhắn gốc</span>
                        )}
                      </div>
                    );
                  })()}

                  {/* Content */}
                  <p className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </p>

                  {/* Code snippet block */}
                  {msg.codeSnippet && (
                    <div className="relative rounded-xl bg-gray-900 text-gray-100 p-3.5 font-mono text-xs overflow-x-auto shadow-inner">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-800 text-[10px] text-violet-400 uppercase font-bold">
                        <span>{msg.codeSnippet.language}</span>
                        <button
                          onClick={() => handleCopyCode(msg.id, msg.codeSnippet!.code)}
                          className="flex items-center gap-1 text-gray-400 hover:text-white transition cursor-pointer"
                        >
                          {copiedCodeId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span className="text-emerald-400">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="whitespace-pre">{msg.codeSnippet.code}</pre>
                    </div>
                  )}

                  {/* Attachments / Meeting Card */}
                  {msg.attachments?.map((att: MessageAttachment, idx: number) => (
                    <div key={idx} className="mt-2">
                      {att.type === 'MEETING_CARD' ? (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-emerald-950 flex items-center justify-between gap-3 shadow-2xs">
                          <div>
                            <p className="font-bold text-xs flex items-center gap-1.5 text-emerald-900">
                              <Video className="h-4 w-4 text-emerald-600" />
                              {att.name}
                            </p>
                            <p className="text-[10px] text-emerald-700 mt-0.5">
                              Cuộc họp trực tuyến trong kênh
                            </p>
                          </div>
                          <button
                            onClick={async () => {
                              const code = (att.url || '').replace(/^https?:\/\/.*\/room\//, '').trim();
                              try {
                                const endedList: string[] = JSON.parse(
                                  localStorage.getItem('preskool_ended_meetings') || '[]'
                                );
                                if (code && endedList.includes(code)) {
                                  alert('Cuộc họp này đã kết thúc. Bạn không thể tham gia lại.');
                                  return;
                                }
                              } catch {}

                              const UUID_REGEX =
                                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
                              if (code && UUID_REGEX.test(code)) {
                                try {
                                  const detailRes = await teamsService.getMeetingDetail(code);
                                  const meetingData = detailRes.data?.data;
                                  if (meetingData?.status === 'ENDED') {
                                    try {
                                      const endedList: string[] = JSON.parse(
                                        localStorage.getItem('preskool_ended_meetings') || '[]'
                                      );
                                      if (!endedList.includes(code)) {
                                        endedList.push(code);
                                        localStorage.setItem(
                                          'preskool_ended_meetings',
                                          JSON.stringify(endedList)
                                        );
                                      }
                                    } catch {}
                                    alert('Cuộc họp này đã kết thúc. Bạn không thể tham gia lại.');
                                    return;
                                  }
                                } catch (err: any) {
                                  console.warn('Lỗi kiểm tra trạng thái cuộc họp:', err);
                                }
                              }

                              onStartMeeting?.(code, att.name);
                            }}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white transition cursor-pointer shrink-0"
                          >
                            Tham Gia Phòng Họp
                          </button>
                        </div>
                      ) : (
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-violet-700 hover:bg-violet-50 transition font-medium"
                        >
                          <ExternalLink className="h-4 w-4 shrink-0" />
                          <span>{att.name}</span>
                        </a>
                      )}
                    </div>
                  ))}

                  {/* Reactions & Reply button bar */}
                  <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {['👍', '❤️', '😂', '😮', '🎉'].map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => handleReaction(msg.id, emoji)}
                          className="rounded-full bg-gray-50 hover:bg-gray-100 px-2 py-0.5 text-xs cursor-pointer transition hover:scale-110"
                        >
                          {emoji}
                        </button>
                      ))}

                      {msg.reactions?.map((r, i: number) => (
                        <span
                          key={i}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                            r.hasReacted
                              ? 'bg-violet-100 text-violet-800 border border-violet-200'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                          onClick={() => handleReaction(msg.id, r.reaction)}
                        >
                          {r.reaction} {r.count}
                        </span>
                      ))}
                    </div>

                    <button
                      onClick={() => {
                        setReplyingTo(msg);
                        setTimeout(() => {
                          messageInputRef.current?.focus();
                        }, 0);
                      }}
                      className="flex items-center gap-1 text-[11px] font-semibold text-[#464775] hover:underline cursor-pointer"
                    >
                      <Reply className="h-3.5 w-3.5" />
                      <span>Trả Lời</span>
                    </button>
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Typing indicator */}
          {Object.keys(typingUsers).length > 0 && (
            <div className="px-6 py-1 text-[11px] text-gray-500 italic bg-white/70 border-t border-gray-100">
              {Object.values(typingUsers).join(', ')} đang nhập tin nhắn...
            </div>
          )}

          {/* Replying quote banner */}
          {replyingTo && (
            <div className="bg-violet-50/90 px-6 py-2 border-t border-violet-200 flex items-center justify-between gap-3 text-xs text-violet-950">
              <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate border-l-3 border-[#6264A7] pl-2.5">
                <Reply className="h-3.5 w-3.5 text-[#6264A7] shrink-0" />
                <span className="font-bold text-[#6264A7] shrink-0">
                  Đang trả lời {getSenderName(replyingTo)}:
                </span>
                <span className="text-gray-600 italic truncate">
                  {replyingTo.content || (replyingTo.codeSnippet ? '[Đoạn mã Code]' : 'Tin nhắn')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-gray-400 hover:text-gray-700 cursor-pointer shrink-0 p-0.5 rounded hover:bg-violet-100 transition"
                title="Hủy trả lời"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Code snippet panel */}
          {showCodeInput && (
            <div className="border-t border-gray-200 bg-gray-900 p-4 text-white text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-violet-300 flex items-center gap-1.5">
                  <Code className="h-4 w-4" /> Chèn đoạn mã (Code Snippet)
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={codeLang}
                    onChange={(e) => setCodeLang(e.target.value)}
                    className="rounded-lg bg-gray-800 border border-gray-700 px-2 py-1 text-xs text-gray-200 outline-none"
                  >
                    <option value="typescript">TypeScript</option>
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="html">HTML</option>
                    <option value="css">CSS</option>
                    <option value="sql">SQL</option>
                    <option value="json">JSON</option>
                    <option value="java">Java</option>
                    <option value="csharp">C#</option>
                  </select>
                  <button
                    onClick={() => setShowCodeInput(false)}
                    className="text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={codeBody}
                onChange={(e) => setCodeBody(e.target.value)}
                placeholder="Dán hoặc viết mã code tại đây..."
                className="w-full rounded-xl bg-gray-800 border border-gray-700 p-3 font-mono text-xs text-gray-100 outline-none focus:border-violet-500"
              />
            </div>
          )}

          {/* Bottom input form */}
          <div className="border-t border-gray-200 bg-white p-4">
            {isChannelChatLocked && !isTeacherOrAdmin ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-center text-xs text-rose-700 font-medium flex items-center justify-center gap-2">
                <Lock className="h-4 w-4 text-rose-600 shrink-0" />
                <span>
                  🔒 Giảng viên đã tạm thời cấm chat trong kênh này. Vui lòng chờ Giảng viên mở lại chat.
                </span>
              </div>
            ) : isAnnouncementOnly && !isTeacherOrAdmin && !replyingTo ? (
              <div className="rounded-xl bg-gray-100 p-3 text-center text-xs text-gray-500 font-medium">
                📢 Kênh này chỉ dành cho Giảng viên đăng thông báo. Bạn có thể bấm{' '}
                <span className="font-bold text-[#464775]">"Trả Lời"</span> trên từng thông báo để trao đổi.
              </div>
            ) : (
              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCodeInput((prev) => !prev)}
                  className={`rounded-xl p-2.5 transition cursor-pointer ${
                    showCodeInput
                      ? 'bg-violet-100 text-[#464775]'
                      : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'
                  }`}
                  title="Chèn đoạn mã code"
                >
                  <Code className="h-4 w-4" />
                </button>

                <input
                  ref={messageInputRef}
                  type="text"
                  placeholder={
                    replyingTo
                      ? `Trả lời ${getSenderName(replyingTo)}...`
                      : `Đăng bài viết mới trong kênh #${channel.displayName || channel.name}...`
                  }
                  value={inputMessage}
                  onChange={handleInputChange}
                  className="flex-1 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-2.5 text-xs text-gray-800 outline-none transition focus:border-[#464775] focus:bg-white"
                />

                <button
                  type="submit"
                  disabled={(!inputMessage.trim() && !codeBody.trim()) || sendingMessage}
                  className="flex items-center gap-1.5 rounded-xl bg-[#464775] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#3b3c63] disabled:opacity-40 transition cursor-pointer shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingMessage ? 'Đang gửi...' : 'Gửi'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 3. TAB: FILES */}
      {/* ============================================================ */}
      {activeTab === 'files' && (
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gray-50/40">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
              <Folder className="h-4 w-4 text-[#464775]" />
              <span>Tài Liệu Của Kênh</span>
            </h3>
            <button
              onClick={() => {
                setFileError(null);
                setShowAddFileModal(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#464775] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3b3c63] transition shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Thêm Tài Liệu</span>
            </button>
          </div>

          {loadingFiles && files.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-gray-400 text-xs space-y-2">
              <RefreshCw className="h-6 w-6 animate-spin text-[#464775]" />
              <p>Đang tải danh sách tài liệu...</p>
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-gray-400 text-xs space-y-2 bg-white rounded-2xl border border-gray-200">
              <FileText className="h-8 w-8 text-gray-300" />
              <p className="font-semibold text-gray-700">Chưa có tài liệu nào trong kênh này</p>
              <p className="text-[11px] text-gray-400">
                Bấm "+ Thêm Tài Liệu" ở trên để chia sẻ tài liệu học tập cho lớp!
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold">
                  <tr>
                    <th className="p-3.5">Tên Tài Liệu</th>
                    <th className="p-3.5">Thư Mục</th>
                    <th className="p-3.5">Ngày Tải Lên</th>
                    <th className="p-3.5 text-right">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {files.map((file) => (
                    <tr key={file.id} className="hover:bg-gray-50/70 transition">
                      <td className="p-3.5 font-medium text-gray-800 flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[#464775] shrink-0" />
                        <span className="truncate">{file.name}</span>
                      </td>
                      <td className="p-3.5 text-gray-500">
                        <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                          {file.folder || 'Tài Liệu Chung'}
                        </span>
                      </td>
                      <td className="p-3.5 text-gray-400">
                        {file.uploadedAt || (file as any).createdAt
                          ? new Date(file.uploadedAt || (file as any).createdAt).toLocaleDateString('vi-VN')
                          : 'Hôm nay'}
                      </td>
                      <td className="p-3.5 text-right">
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-[#464775] hover:bg-violet-100 transition"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Mở</span>
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Modal: Thêm Tài Liệu */}
          {showAddFileModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#464775]" />
                    <span>Thêm Tài Liệu Mới</span>
                  </h3>
                  <button
                    onClick={() => setShowAddFileModal(false)}
                    className="text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {fileError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{fileError}</span>
                  </div>
                )}

                <form onSubmit={handleAddFile} className="space-y-4 text-xs">
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">
                      Tên Tài Liệu *
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Slide Bài Giảng Tuần 1.pdf"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      required
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">
                      Đường Dẫn Tài Liệu (URL) *
                    </label>
                    <input
                      type="url"
                      placeholder="https://drive.google.com/..."
                      value={newFileUrl}
                      onChange={(e) => setNewFileUrl(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      required
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">
                      Thư Mục
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Bài Giảng, Đề Cương, Tài Liệu Tham Khảo"
                      value={newFileFolder}
                      onChange={(e) => setNewFileFolder(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setShowAddFileModal(false)}
                      className="rounded-xl border border-gray-200 px-4 py-2 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={submittingFile}
                      className="rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] disabled:opacity-50 transition cursor-pointer"
                    >
                      {submittingFile ? 'Đang lưu...' : 'Lưu Tài Liệu'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* 4. TAB: TASKS (KANBAN BOARD) */}
      {/* ============================================================ */}
      {activeTab === 'tasks' && (
        <div className="flex-1 overflow-x-auto p-6 bg-gray-50/40">
          <div className="flex items-center justify-between mb-4 min-w-[800px]">
            <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#464775]" />
              <span>Bảng Công Việc Nhóm (Kanban)</span>
            </h3>
            <button
              onClick={() => {
                setTaskError(null);
                setShowAddTaskModal(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#464775] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3b3c63] transition shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Thêm Công Việc</span>
            </button>
          </div>

          {loadingTasks && tasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-gray-400 text-xs space-y-2">
              <RefreshCw className="h-6 w-6 animate-spin text-[#464775]" />
              <p>Đang tải bảng công việc...</p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-4 min-w-[800px] h-[calc(100%-48px)]">
              {kanbanColumns.map((col) => {
                const colTasks = tasks.filter((t) => t.status === col.status);
                return (
                  <div
                    key={col.status}
                    className={`rounded-2xl border-t-4 ${col.color} bg-white p-3.5 shadow-2xs flex flex-col h-full`}
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                      <span className="font-bold text-xs text-gray-800">{col.label}</span>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                        {colTasks.length}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                      {colTasks.length === 0 ? (
                        <p className="text-center text-[11px] text-gray-400 italic py-6">
                          Chưa có việc
                        </p>
                      ) : (
                        colTasks.map((task) => (
                          <div
                            key={task.id}
                            className="rounded-xl border border-gray-200 bg-white p-3 shadow-2xs hover:shadow-xs transition space-y-2 group"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-bold text-xs text-gray-900 leading-snug">
                                {task.title}
                              </h4>
                              <button
                                onClick={() => handleDeleteTask(task.id)}
                                className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-rose-600 transition p-0.5 cursor-pointer"
                                title="Xóa công việc này"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>

                            {task.description && (
                              <p className="text-[11px] text-gray-500 line-clamp-2">
                                {task.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                              {task.priority && (
                                <span
                                  className={`rounded px-1.5 py-0.2 font-bold ${
                                    task.priority === 'URGENT'
                                      ? 'bg-rose-100 text-rose-800'
                                      : task.priority === 'HIGH'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-gray-100 text-gray-700'
                                  }`}
                                >
                                  {task.priority}
                                </span>
                              )}

                              {task.dueDate && (
                                <span className="flex items-center gap-0.5 text-gray-400">
                                  <Calendar className="h-3 w-3" />
                                  {new Date(task.dueDate).toLocaleDateString('vi-VN')}
                                </span>
                              )}
                            </div>

                            {/* Move status buttons */}
                            <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[10px]">
                              <span className="text-gray-400">Chuyển:</span>
                              <div className="flex items-center gap-1">
                                {col.status !== 'TODO' && (
                                  <button
                                    onClick={() => handleUpdateTaskStatus(task.id, 'TODO')}
                                    className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold cursor-pointer"
                                  >
                                    Cần làm
                                  </button>
                                )}
                                {col.status !== 'IN_PROGRESS' && (
                                  <button
                                    onClick={() => handleUpdateTaskStatus(task.id, 'IN_PROGRESS')}
                                    className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                                  >
                                    Đang làm
                                  </button>
                                )}
                                {col.status !== 'REVIEW' && (
                                  <button
                                    onClick={() => handleUpdateTaskStatus(task.id, 'REVIEW')}
                                    className="px-1.5 py-0.5 rounded bg-purple-50 hover:bg-purple-100 text-purple-800 font-semibold cursor-pointer"
                                  >
                                    Duyệt
                                  </button>
                                )}
                                {col.status !== 'DONE' && (
                                  <button
                                    onClick={() => handleUpdateTaskStatus(task.id, 'DONE')}
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold cursor-pointer"
                                  >
                                    Xong
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Modal: Thêm Task */}
          {showAddTaskModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-[#464775]" />
                    <span>Thêm Công Việc Mới</span>
                  </h3>
                  <button
                    onClick={() => setShowAddTaskModal(false)}
                    className="text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {taskError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{taskError}</span>
                  </div>
                )}

                <form onSubmit={handleCreateTask} className="space-y-4 text-xs">
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">
                      Tiêu Đề Công Việc *
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Thiết kế giao diện Dashboard Teams..."
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      required
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">Mô Tả</label>
                    <textarea
                      rows={3}
                      placeholder="Chi tiết yêu cầu công việc..."
                      value={newTaskDesc}
                      onChange={(e) => setNewTaskDesc(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">Trạng Thái</label>
                      <select
                        value={newTaskStatus}
                        onChange={(e) => setNewTaskStatus(e.target.value as TaskStatus)}
                        className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      >
                        <option value="TODO">Cần làm</option>
                        <option value="IN_PROGRESS">Đang làm</option>
                        <option value="REVIEW">Đang duyệt</option>
                        <option value="DONE">Hoàn thành</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-semibold text-gray-700 block mb-1">Mức Độ Ưu Tiên</label>
                      <select
                        value={newTaskPriority}
                        onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                        className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      >
                        <option value="LOW">Thấp (LOW)</option>
                        <option value="MEDIUM">Vừa (MEDIUM)</option>
                        <option value="HIGH">Cao (HIGH)</option>
                        <option value="URGENT">Khẩn cấp (URGENT)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">Hạn Chót</label>
                    <input
                      type="date"
                      value={newTaskDueDate}
                      onChange={(e) => setNewTaskDueDate(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setShowAddTaskModal(false)}
                      className="rounded-xl border border-gray-200 px-4 py-2 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={submittingTask}
                      className="rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] disabled:opacity-50 transition cursor-pointer"
                    >
                      {submittingTask ? 'Đang tạo...' : 'Tạo Task'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TeamsChannelChat;
