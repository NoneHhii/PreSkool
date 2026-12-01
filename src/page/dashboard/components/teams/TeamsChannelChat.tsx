import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  teamsService,
  type TeamData,
  type TeamChannel,
  type TeamMember,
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
  Paperclip,
  Link2,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  UploadCloud,
  Users,
  Search,
} from 'lucide-react';
import { showTeamsToast } from './TeamsToast';
import {
  getSafeHref,
  buildMeetingRoomUrl,
  extractRoomCode,
  getScopedStorageKey,
  getEndedMeetings,
  addEndedMeetings,
} from './teamsSecurity';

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

// 2. Lấy chữ viết tắt Avatar Người Dùng (getUserInitials: 1 từ -> 1 ký tự đầu, >=2 từ -> chữ đầu từ đầu + chữ đầu từ cuối)
export const getUserInitials = (fullName?: string | null): string => {
  const safe = String(fullName || '').trim();
  if (!safe) return 'U';
  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) {
    return (parts[0][0] || 'U').toUpperCase();
  }
  const first = parts[0][0] || '';
  const last = parts[parts.length - 1][0] || '';
  return `${first}${last}`.toUpperCase();
};

export const getInitial = getUserInitials;

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
  'bg-purple-100 text-purple-700',
  'bg-sky-100 text-sky-700',
];

export const getAvatarTone = (name?: string | null): string => {
  const safe = String(name || 'U');
  let hash = 0;
  for (let i = 0; i < safe.length; i++) {
    hash = safe.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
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

// 5. Định dạng dung lượng tệp (KB / B)
export const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

// 6. Phân loại tệp (Word / Excel / PDF / Ảnh / Tệp khác)
export const getFileTypeMeta = (
  name?: string,
  mimeType?: string,
  url?: string
): {
  kind: 'IMAGE' | 'WORD' | 'EXCEL' | 'PDF' | 'FILE';
  label: string;
  badgeClass: string;
} => {
  const lowerName = (name || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerUrl = (url || '').toLowerCase();

  if (
    lowerMime.startsWith('image/') ||
    lowerUrl.startsWith('data:image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(lowerName)
  ) {
    return {
      kind: 'IMAGE',
      label: 'ẢNH',
      badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    };
  }
  if (
    /\.(docx?|rtf)$/.test(lowerName) ||
    lowerMime.includes('word') ||
    lowerMime.includes('officedocument.wordprocessingml')
  ) {
    return {
      kind: 'WORD',
      label: 'WORD',
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }
  if (
    /\.(xlsx?|csv)$/.test(lowerName) ||
    lowerMime.includes('excel') ||
    lowerMime.includes('spreadsheet')
  ) {
    return {
      kind: 'EXCEL',
      label: 'EXCEL',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (/\.pdf$/.test(lowerName) || lowerMime.includes('pdf')) {
    return {
      kind: 'PDF',
      label: 'PDF',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  return {
    kind: 'FILE',
    label: 'TỆP',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
};

// 7. Bộ xử lý tệp dùng chung (Nén ảnh < 60KB & chuyển Word/Excel/PDF <= 58KB sang Data URL sạch)
const MAX_RAW_DOC_BYTES = 58 * 1024; // 58KB (~77KB Base64, an toàn dưới ngưỡng 100KB của express.json())
const MAX_BASE64_LENGTH = 77000;

export const handleFileToAttachment = async (file: File): Promise<MessageAttachment> => {
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);

  if (isImage) {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh từ máy tính.'));
      reader.readAsDataURL(file);
    });

    const cleanRaw = rawDataUrl.replace(/\s+/g, '');
    if (cleanRaw.length <= MAX_BASE64_LENGTH) {
      return {
        name: file.name,
        url: cleanRaw,
        size: file.size,
        type: file.type || 'image/jpeg',
      };
    }

    // Nén ảnh qua HTML5 Canvas xuống dưới ~60KB
    const compressedDataUrl = await new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let maxDim = 900;
        let quality = 0.72;
        let resultUrl = '';

        for (let attempt = 0; attempt < 4; attempt++) {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Trình duyệt không hỗ trợ nén ảnh Canvas.'));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resultUrl = canvas.toDataURL('image/jpeg', quality).replace(/\s+/g, '');
          if (resultUrl.length <= MAX_BASE64_LENGTH) {
            break;
          }
          maxDim = Math.round(maxDim * 0.72);
          quality = Math.max(0.3, quality - 0.15);
        }
        resolve(resultUrl);
      };
      img.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
      img.src = cleanRaw;
    });

    if (compressedDataUrl.length > MAX_BASE64_LENGTH) {
      throw new Error(
        `Ảnh "${file.name}" có độ chi tiết quá lớn sau khi nén. Vui lòng chọn ảnh nhẹ hơn hoặc gửi qua link.`
      );
    }

    const approxBytes = Math.round((compressedDataUrl.length * 3) / 4);
    return {
      name: file.name.replace(/\.(png|webp)$/i, '.jpg'),
      url: compressedDataUrl,
      size: approxBytes,
      type: 'image/jpeg',
    };
  }

  // Đối với tệp Word, Excel, PDF, Text
  if (file.size > MAX_RAW_DOC_BYTES) {
    throw new Error(
      `Tệp "${file.name}" (${formatFileSize(file.size)}) vượt quá giới hạn 58KB tải trực tiếp lên máy chủ. Vui lòng chọn tệp Word/Excel nhẹ hơn (<= 58KB) hoặc chuyển sang chế độ dán liên kết Google Drive / OneDrive.`
    );
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').replace(/\s+/g, ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp từ máy tính.'));
    reader.readAsDataURL(file);
  });

  if (!dataUrl || dataUrl.length > MAX_BASE64_LENGTH) {
    throw new Error(
      `Tệp "${file.name}" sau khi mã hóa vượt quá giới hạn 100KB của máy chủ. Vui lòng chọn tệp <= 58KB hoặc dán link.`
    );
  }

  return {
    name: file.name,
    url: dataUrl,
    size: file.size,
    type: file.type || 'application/octet-stream',
  };
};

// ============================================================
// 2. MAIN COMPONENT PROPS & COMPONENT
// ============================================================

export interface TeamsChannelChatProps {
  team: TeamData;
  channel: TeamChannel;
  user: any;
  members?: TeamMember[];
  onStartMeeting?: (roomCode?: string, title?: string) => void;
  onChannelActivity?: (teamId: string, channelId: string) => void;
}

export const TeamsChannelChat: React.FC<TeamsChannelChatProps> = ({
  team,
  channel,
  user,
  members,
  onStartMeeting,
  onChannelActivity,
}) => {
  const currentUserId = String(user?.id || '');
  const currentUserName = user?.profile?.fullName || user?.fullName || user?.username || 'Bạn';
  const currentUserRole = String(user?.role || '').toUpperCase();
  const isTeacherOrAdmin =
    currentUserRole === 'TEACHER' || currentUserRole === 'ADMIN' || team?.role === 'OWNER';

  // Tabs: 'posts' | 'files' | 'tasks'
  const [activeTab, setActiveTab] = useState<'posts' | 'files' | 'tasks'>('posts');

  // Members side drawer state
  const [showMembersPanel, setShowMembersPanel] = useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');

  // Chuẩn hóa & sắp xếp danh sách thành viên (OWNER / Giảng viên lên đầu -> Sinh viên A-Z)
  const sortedMembers = useMemo(() => {
    const rawList = members && members.length > 0 ? members : team?.members || [];
    return [...rawList].sort((a, b) => {
      const aIsOwner =
        a.role === 'OWNER' ||
        a.user?.role === 'TEACHER' ||
        a.user?.role === 'ADMIN' ||
        Boolean(a.teacherCode);
      const bIsOwner =
        b.role === 'OWNER' ||
        b.user?.role === 'TEACHER' ||
        b.user?.role === 'ADMIN' ||
        Boolean(b.teacherCode);
      if (aIsOwner && !bIsOwner) return -1;
      if (!aIsOwner && bIsOwner) return 1;
      const nameA = a.fullName || a.user?.profile?.fullName || a.email || '';
      const nameB = b.fullName || b.user?.profile?.fullName || b.email || '';
      return nameA.localeCompare(nameB, 'vi');
    });
  }, [members, team?.members]);

  // Lọc danh sách thành viên theo loại kênh (PUBLIC: cả lớp | PRIVATE: chỉ Giảng viên + thành viên kênh)
  const displayedMembers = useMemo(() => {
    if (channel.type !== 'PRIVATE') {
      return sortedMembers;
    }

    const fromChannelMembers = Array.isArray(channel.members)
      ? channel.members.map((m: any) => String(m.userId || m.user?.id || '')).filter(Boolean)
      : [];
    const fromChannelMemberIds = Array.isArray(channel.memberIds)
      ? channel.memberIds.map((id) => String(id)).filter(Boolean)
      : [];

    let fromCachedIds: string[] = [];
    try {
      const cacheKey = getScopedStorageKey('preskool_private_channel_members', currentUserId);
      const cache = JSON.parse(localStorage.getItem(cacheKey) || '{}');
      if (Array.isArray(cache[channel.id])) {
        fromCachedIds = cache[channel.id].map((id: any) => String(id)).filter(Boolean);
      }
    } catch {}

    const allowedUserIds = new Set<string>([
      ...fromChannelMembers,
      ...fromChannelMemberIds,
      ...fromCachedIds,
    ]);

    return sortedMembers.filter((m) => {
      const uid = String(m.user?.id || m.userId || '');
      const isOwnerOrTeacher =
        m.role === 'OWNER' ||
        (team?.ownerId && uid === String(team.ownerId)) ||
        m.user?.role === 'TEACHER' ||
        m.user?.role === 'ADMIN' ||
        Boolean(m.teacherCode);
      if (isOwnerOrTeacher) return true;
      return Boolean(uid && allowedUserIds.has(uid));
    });
  }, [sortedMembers, team?.ownerId, currentUserId, channel.id, channel.type, channel.members, channel.memberIds]);

  const filteredMembers = useMemo(() => {
    const q = memberSearchQuery.trim().toLowerCase();
    if (!q) return displayedMembers;
    return displayedMembers.filter((m) => {
      const fullName = (m.fullName || m.user?.profile?.fullName || '').toLowerCase();
      const studentCode = (m.studentCode || '').toLowerCase();
      return fullName.includes(q) || studentCode.includes(q);
    });
  }, [displayedMembers, memberSearchQuery]);

  const ownerMembers = useMemo(
    () =>
      filteredMembers.filter(
        (m) =>
          m.role === 'OWNER' ||
          m.user?.role === 'TEACHER' ||
          m.user?.role === 'ADMIN' ||
          Boolean(m.teacherCode)
      ),
    [filteredMembers]
  );

  const studentMembers = useMemo(
    () =>
      filteredMembers.filter(
        (m) =>
          !(
            m.role === 'OWNER' ||
            m.user?.role === 'TEACHER' ||
            m.user?.role === 'ADMIN' ||
            Boolean(m.teacherCode)
          )
      ),
    [filteredMembers]
  );

  // Channel announcement check
  const isAnnouncementOnly = Boolean(
    channel.isAnnouncementOnly ||
    channel.isGeneral ||
    (channel.name || '').toLowerCase() === 'general' ||
    (channel.displayName || '').toLowerCase().includes('chung')
  );

  // Messages state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);

  // Danh sách tin nhắn hiển thị
  const visibleMessages = useMemo(() => {
    return messages;
  }, [messages]);

  // Meeting status synchronization map
  const [meetingStatusMap, setMeetingStatusMap] = useState<Record<string, 'LIVE' | 'ENDED' | 'SCHEDULED'>>({});

  // Code snippet state
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [codeLang, setCodeLang] = useState('typescript');
  const [codeBody, setCodeBody] = useState('');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Chat attachments state (File upload & Link attachment)
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  const [processingChatFile, setProcessingChatFile] = useState(false);
  const [showLinkAttachInput, setShowLinkAttachInput] = useState(false);
  const [linkAttachName, setLinkAttachName] = useState('');
  const [linkAttachUrl, setLinkAttachUrl] = useState('');
  const [previewImageModal, setPreviewImageModal] = useState<{ name: string; url: string } | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);

  // Typing indicators
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messageInputRef = useRef<HTMLInputElement | null>(null);

  // Files tab state
  const [files, setFiles] = useState<ChannelFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [showAddFileModal, setShowAddFileModal] = useState(false);
  const [fileModalMode, setFileModalMode] = useState<'UPLOAD' | 'LINK'>('UPLOAD');
  const [newFileName, setNewFileName] = useState('');
  const [newFileUrl, setNewFileUrl] = useState('');
  const [newFileFolder, setNewFileFolder] = useState('Tài Liệu Chung');
  const [newFileSizeBytes, setNewFileSizeBytes] = useState<number | undefined>(undefined);
  const [newFileMimeType, setNewFileMimeType] = useState<string | undefined>(undefined);
  const [processingTabFile, setProcessingTabFile] = useState(false);
  const [submittingFile, setSubmittingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const tabFileInputRef = useRef<HTMLInputElement | null>(null);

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

    let cancelled = false;
    let wasDisconnected = !socketService.connected;

    setReplyingTo(null);
    setPendingAttachments([]);
    setShowLinkAttachInput(false);
    setTypingUsers({});

    // Join Socket.IO channel room
    socketService.emit('join_channel', channel.id);

    const fetchMessages = () => {
      setLoadingMessages(true);
      teamsService
        .getChannelMessages(channel.id)
        .then((res: any) => {
          if (cancelled) return;
          if (Array.isArray(res.data?.data)) {
            setMessages(res.data.data.map((m: any) => normalizeChatMessage(m, currentUserId)));
          } else {
            setMessages([]);
          }
        })
        .catch((err: any) => {
          if (cancelled) return;
          console.error('Lỗi khi tải tin nhắn kênh:', err);
          setMessages([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingMessages(false);
        });
    };

    // 1. Fetch Channel Messages
    fetchMessages();

    // 2. Fetch Channel Files
    setLoadingFiles(true);
    teamsService
      .getChannelFiles(channel.id)
      .then((res: any) => {
        if (cancelled) return;
        if (Array.isArray(res.data?.data)) {
          setFiles(res.data.data);
        } else {
          setFiles([]);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error('Lỗi khi tải tài liệu kênh:', err);
        setFiles([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });

    // 3. Fetch Channel Kanban Tasks
    setLoadingTasks(true);
    teamsService
      .getChannelTasks(channel.id)
      .then((res: any) => {
        if (cancelled) return;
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
        if (cancelled) return;
        console.error('Lỗi khi tải công việc kênh:', err);
        setTasks([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTasks(false);
      });

    // Listen for new messages via Socket.IO / BroadcastChannel
    const handleNewMessage = (rawMsg: any) => {
      if (cancelled || !rawMsg) return;
      const unwrapped =
        rawMsg?.message && typeof rawMsg.message === 'object'
          ? { ...rawMsg.message, channelId: rawMsg.channelId || rawMsg.message.channelId }
          : rawMsg;

      const hasBody = Boolean(
        String(unwrapped?.content || '').trim() ||
          (Array.isArray(unwrapped?.attachments) && unwrapped.attachments.length > 0) ||
          unwrapped?.codeSnippet?.code
      );
      if (!hasBody) return;

      const msg = normalizeChatMessage(unwrapped, currentUserId);
      if (msg.channelId === channel.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    };

    // Listen for typing events (lọc chặt theo channelId & bỏ qua chính mình)
    const handleUserTyping = (data: {
      channelId?: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (cancelled || !data?.userId || data.userId === currentUserId) return;
      if (data.channelId !== channel.id) return;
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

    const handleSocketDisconnect = () => {
      wasDisconnected = true;
    };

    const handleSocketReconnect = () => {
      if (cancelled) return;
      socketService.emit('join_channel', channel.id);
      if (wasDisconnected) {
        wasDisconnected = false;
        fetchMessages();
      }
    };

    socketService.on('new_channel_message', handleNewMessage);
    socketService.on('user_typing', handleUserTyping);
    socketService.on('disconnect', handleSocketDisconnect);
    socketService.on('connect', handleSocketReconnect);

    return () => {
      cancelled = true;
      // Giữ nguyên room subscription (không emit leave_channel) để TeamsTab nhận thông báo tin nhắn mới toàn cục
      socketService.off('new_channel_message', handleNewMessage);
      socketService.off('user_typing', handleUserTyping);
      socketService.off('disconnect', handleSocketDisconnect);
      socketService.off('connect', handleSocketReconnect);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [channel.id, currentUserId]);

  // Auto scroll to bottom when messages update
  useEffect(() => {
    if (activeTab === 'posts') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleMessages.length, activeTab]);

  // Chỉ trích xuất danh sách mã MEETING_CARD duy nhất để cắt N+1 API Storm khi nhận tin nhắn văn bản thường
  const meetingCardCodesKey = useMemo(() => {
    const codes: string[] = [];
    messages.forEach((m) => {
      m.attachments?.forEach((att) => {
        if (att.type === 'MEETING_CARD' && att.url) {
          const code = extractRoomCode(att.url);
          if (code) codes.push(code);
        }
      });
    });
    return Array.from(new Set(codes)).sort().join(',');
  }, [messages]);

  const meetingStatusMapRef = useRef(meetingStatusMap);
  meetingStatusMapRef.current = meetingStatusMap;

  // Automatically synchronize MEETING_CARD statuses from endedList & backend
  useEffect(() => {
    if (!meetingCardCodesKey) return;
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let isCancelled = false;
    const allCodes = meetingCardCodesKey.split(',').filter(Boolean);

    const syncMeetingStatuses = async () => {
      const endedList: string[] = getEndedMeetings(currentUserId);

      const codesToFetch: string[] = [];
      const newStatusUpdates: Record<string, 'LIVE' | 'ENDED' | 'SCHEDULED'> = {};

      allCodes.forEach((code) => {
        if (endedList.includes(code)) {
          newStatusUpdates[code] = 'ENDED';
        } else if (UUID_REGEX.test(code) && meetingStatusMapRef.current[code] !== 'ENDED') {
          codesToFetch.push(code);
        }
      });

      if (Object.keys(newStatusUpdates).length > 0) {
        setMeetingStatusMap((prev) => ({ ...prev, ...newStatusUpdates }));
      }

      if (codesToFetch.length === 0) return;

      const settled = await Promise.allSettled(
        codesToFetch.map((code) =>
          teamsService.getMeetingDetail(code).then((res) => ({ code, detail: res.data?.data }))
        )
      );

      if (isCancelled) return;
      const fetchedUpdates: Record<string, 'LIVE' | 'ENDED' | 'SCHEDULED'> = {};
      const newlyEnded: string[] = [];

      settled.forEach((item) => {
        if (item.status === 'fulfilled' && item.value.detail) {
          const { code, detail } = item.value;
          const status = detail.status || (detail.isLive ? 'LIVE' : 'SCHEDULED');
          fetchedUpdates[code] = status;
          if (status === 'ENDED') {
            newlyEnded.push(code);
          }
        }
      });

      if (Object.keys(fetchedUpdates).length > 0) {
        setMeetingStatusMap((prev) => ({ ...prev, ...fetchedUpdates }));
      }
      if (newlyEnded.length > 0) {
        addEndedMeetings(newlyEnded, currentUserId);
      }
    };

    syncMeetingStatuses();

    const handleStorageOrFocus = () => {
      syncMeetingStatuses();
    };

    window.addEventListener('storage', handleStorageOrFocus);
    window.addEventListener('focus', handleStorageOrFocus);

    return () => {
      isCancelled = true;
      window.removeEventListener('storage', handleStorageOrFocus);
      window.removeEventListener('focus', handleStorageOrFocus);
    };
  }, [meetingCardCodesKey, channel.id, currentUserId]);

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

  const handleChatFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessingChatFile(true);
    try {
      const att = await handleFileToAttachment(file);
      const currentBase64Len = pendingAttachments.reduce(
        (sum, item) => sum + (item.url.startsWith('data:') ? item.url.length : 0),
        0
      );
      if (att.url.startsWith('data:') && currentBase64Len + att.url.length > MAX_BASE64_LENGTH) {
        showTeamsToast(
          'warning',
          'Tổng dung lượng tệp đính kèm trong 1 tin nhắn vượt quá giới hạn 58KB. Vui lòng gửi tin nhắn hiện tại trước khi đính kèm thêm.'
        );
        return;
      }
      setPendingAttachments((prev) => [...prev, att]);
      showTeamsToast('success', `Đã đính kèm tệp "${att.name}" (${formatFileSize(att.size)})`);
      setTimeout(() => {
        messageInputRef.current?.focus();
      }, 0);
    } catch (err: any) {
      showTeamsToast('warning', err.message || 'Không thể đính kèm tệp này.');
    } finally {
      setProcessingChatFile(false);
    }
  };

  const handleAddLinkAttachmentToChat = () => {
    const trimmedUrl = linkAttachUrl.trim();
    if (!trimmedUrl) return;
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      showTeamsToast('warning', 'Liên kết đính kèm phải bắt đầu bằng http:// hoặc https://');
      return;
    }
    const displayName =
      linkAttachName.trim() ||
      trimmedUrl.split('/').filter(Boolean).pop()?.split('?')[0] ||
      'Tài liệu liên kết';
    setPendingAttachments((prev) => [
      ...prev,
      {
        name: displayName,
        url: trimmedUrl,
        type: 'EXTERNAL_LINK',
      },
    ]);
    setLinkAttachName('');
    setLinkAttachUrl('');
    setShowLinkAttachInput(false);
    setTimeout(() => {
      messageInputRef.current?.focus();
    }, 0);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() && !codeBody.trim() && pendingAttachments.length === 0) return;

    // Check announcement constraint
    if (isAnnouncementOnly && !isTeacherOrAdmin && !replyingTo) {
      showTeamsToast(
        'warning',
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

    const finalContent =
      inputMessage.trim() ||
      (pendingAttachments.length > 0
        ? `📎 Đã chia sẻ tệp đính kèm: ${pendingAttachments.map((a) => a.name).join(', ')}`
        : '💻 Đã chia sẻ đoạn mã nguồn');

    try {
      const res = await teamsService.sendChannelMessage(channel.id, {
        content: finalContent,
        codeSnippet: snippet,
        attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
        replyToId: replyingTo?.id,
      });

      const savedMsg = res.data?.data;
      if (savedMsg) {
        const enrichedSavedMsg = {
          ...savedMsg,
          attachments:
            Array.isArray(savedMsg.attachments) && savedMsg.attachments.length > 0
              ? savedMsg.attachments
              : pendingAttachments.length > 0
              ? pendingAttachments
              : undefined,
          ...(replyingTo
            ? {
                replyToId: savedMsg.replyToId || replyingTo.id,
                replyToMessage: {
                  id: replyingTo.id,
                  senderName: getSenderName(replyingTo),
                  content: replyingTo.content,
                },
              }
            : {}),
        };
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
      setPendingAttachments([]);
      setShowLinkAttachInput(false);
      setReplyingTo(null);
      onChannelActivity?.(team.id, channel.id);
    } catch (err: any) {
      const status = err.response?.status;
      if (status === 413) {
        showTeamsToast(
          'error',
          'Tệp đính kèm vượt quá giới hạn 100KB của máy chủ. Vui lòng chọn tệp nhẹ hơn (<= 58KB) hoặc đính kèm bằng liên kết.'
        );
      } else {
        showTeamsToast(
          'error',
          err.response?.data?.message || err.message || 'Không thể gửi tin nhắn.'
        );
      }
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
      showTeamsToast('error', err.response?.data?.message || err.message || 'Lỗi khi thả cảm xúc.');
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
      showTeamsToast('error', err.response?.data?.message || err.message || 'Lỗi khi ghim tin nhắn.');
    }
  };

  const handleMeetNowInChannel = async () => {
    if (!isTeacherOrAdmin) {
      showTeamsToast('warning', 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền mở phòng họp.');
      return;
    }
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
      showTeamsToast('error', 'Không thể khởi tạo cuộc họp trên hệ thống máy chủ.');
      return;
    }

    try {
      const res = await teamsService.sendChannelMessage(channel.id, {
        content: `📢 Đã bắt đầu phiên họp trực tuyến trong kênh #${channel.displayName || channel.name}!`,
        attachments: [
          {
            name: `Tham gia phòng họp: ${meetingTitle}`,
            url: buildMeetingRoomUrl(realMeetingId),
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

      onChannelActivity?.(team.id, channel.id);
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

  const handleTabFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessingTabFile(true);
    setFileError(null);
    try {
      const att = await handleFileToAttachment(file);
      setNewFileName(att.name);
      setNewFileUrl(att.url);
      setNewFileSizeBytes(att.size);
      setNewFileMimeType(att.type);
    } catch (err: any) {
      setFileError(err.message || 'Không thể đọc tệp từ máy tính.');
      setNewFileUrl('');
    } finally {
      setProcessingTabFile(false);
    }
  };

  const handleAddFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim() || !newFileUrl.trim()) {
      setFileError('Vui lòng chọn tệp từ máy tính hoặc nhập đường dẫn URL hợp lệ.');
      return;
    }

    setSubmittingFile(true);
    setFileError(null);
    try {
      await teamsService.registerChannelFile(channel.id, {
        name: newFileName.trim(),
        url: newFileUrl.trim(),
        folder: newFileFolder.trim() || 'Tài Liệu Chung',
        sizeBytes: newFileSizeBytes,
        mimeType: newFileMimeType,
      });
      await reloadFiles();
      setNewFileName('');
      setNewFileUrl('');
      setNewFileSizeBytes(undefined);
      setNewFileMimeType(undefined);
      setShowAddFileModal(false);
      onChannelActivity?.(team.id, channel.id);
      showTeamsToast('success', 'Đã lưu tài liệu vào kênh thành công!');
    } catch (err: any) {
      if (err.response?.status === 413) {
        setFileError(
          'Tệp vượt quá giới hạn 100KB của máy chủ. Vui lòng chọn tệp <= 58KB hoặc chuyển sang tab Dán liên kết.'
        );
      } else {
        setFileError(err.response?.data?.message || err.message || 'Không thể lưu tài liệu.');
      }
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
      onChannelActivity?.(team.id, channel.id);
    } catch (err: any) {
      setTaskError(err.response?.data?.message || err.message || 'Không thể tạo công việc.');
    } finally {
      setSubmittingTask(false);
    }
  };

  const canManageTask = (task: ChannelTask): boolean => {
    if (isTeacherOrAdmin) return true;
    const creatorId = String(
      (task as any).creatorId || (task as any).createdById || (task as any).creator?.id || ''
    );
    return Boolean(currentUserId && creatorId && creatorId === currentUserId);
  };

  const handleUpdateTaskStatus = async (task: ChannelTask, nextStatus: TaskStatus) => {
    if (!canManageTask(task)) {
      showTeamsToast('warning', 'Bạn chỉ có thể cập nhật công việc do mình tạo.');
      return;
    }
    try {
      await teamsService.updateTask(task.id, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
      );
    } catch (err: any) {
      showTeamsToast('error', err.response?.data?.message || err.message || 'Không thể cập nhật trạng thái.');
    }
  };

  const handleDeleteTask = async (task: ChannelTask) => {
    if (!canManageTask(task)) {
      showTeamsToast('warning', 'Bạn chỉ có thể xóa công việc do mình tạo.');
      return;
    }
    if (!window.confirm('Bạn có chắc chắn muốn xóa công việc này?')) return;
    try {
      await teamsService.deleteTask(task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch (err: any) {
      showTeamsToast('error', err.response?.data?.message || err.message || 'Không thể xóa công việc.');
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
      <div className="px-6 py-3 bg-white border-b border-slate-200/80 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#5B5FC7] flex items-center justify-center shrink-0">
            {channel.type === 'PRIVATE' ? (
              <Lock className="h-4 w-4" />
            ) : isAnnouncementOnly ? (
              <span className="text-base">📢</span>
            ) : (
              <Hash className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-bold text-slate-900 truncate">
                {channel.displayName || channel.name}
              </h2>
              {isAnnouncementOnly && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                  Kênh Thông Báo
                </span>
              )}
              {channel.type === 'PRIVATE' && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  Riêng Tư
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {channel.description || team.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Nút Thành viên lớp học / kênh riêng tư (hiển thị cho tất cả role) */}
          <button
            onClick={() => setShowMembersPanel((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              showMembersPanel
                ? 'border-[#5B5FC7] bg-indigo-50 text-[#5B5FC7]'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
            title={
              channel.type === 'PRIVATE'
                ? 'Xem danh sách thành viên kênh riêng tư'
                : 'Xem danh sách thành viên lớp'
            }
          >
            <Users className="w-3.5 h-3.5 text-[#5B5FC7]" />
            <span>
              {channel.type === 'PRIVATE'
                ? `Thành viên kênh (${displayedMembers.length})`
                : `Thành viên (${displayedMembers.length})`}
            </span>
          </button>

          {/* Quick Meet in Channel button */}
          {isTeacherOrAdmin && (
            <button
              onClick={handleMeetNowInChannel}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 shadow-xs transition cursor-pointer"
            >
              <Video className="h-4 w-4" />
              <span>Họp Trong Kênh</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="px-6 bg-white border-b border-slate-200/80 flex items-center gap-6 shrink-0">
        <button
          onClick={() => setActiveTab('posts')}
          className={`cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'posts'
              ? 'py-2.5 text-[13px] font-semibold text-[#5B5FC7] border-b-2 border-[#5B5FC7]'
              : 'py-2.5 text-[13px] font-medium text-slate-500 hover:text-slate-800 border-b-2 border-transparent transition'
          }`}
        >
          <span>Bài Đăng Thảo Luận</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 font-semibold">
            {visibleMessages.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('files')}
          className={`cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'files'
              ? 'py-2.5 text-[13px] font-semibold text-[#5B5FC7] border-b-2 border-[#5B5FC7]'
              : 'py-2.5 text-[13px] font-medium text-slate-500 hover:text-slate-800 border-b-2 border-transparent transition'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Tệp Tài Liệu</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 font-semibold">
            {files.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('tasks')}
          className={`cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'tasks'
              ? 'py-2.5 text-[13px] font-semibold text-[#5B5FC7] border-b-2 border-[#5B5FC7]'
              : 'py-2.5 text-[13px] font-medium text-slate-500 hover:text-slate-800 border-b-2 border-transparent transition'
          }`}
        >
          <CheckSquare className="h-3.5 w-3.5" />
          <span>Công Việc Kanban</span>
          <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 font-semibold">
            {tasks.length}
          </span>
        </button>
      </div>

      {/* Main Content + Right Members Drawer */}
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
      {/* ============================================================ */}
      {/* 2. TAB: POSTS & DISCUSSION */}
      {/* ============================================================ */}
      {activeTab === 'posts' && (
        <div className="flex-1 flex flex-col overflow-hidden bg-[#F5F5F7]">
          {/* Messages list */}
          <div className="flex-1 overflow-y-auto bg-[#F5F5F7] px-6 py-4 space-y-2.5">
            {loadingMessages && visibleMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400 text-xs space-y-2">
                <RefreshCw className="h-6 w-6 animate-spin text-[#5B5FC7]" />
                <p>Đang tải tin nhắn thảo luận...</p>
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400 text-xs space-y-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-slate-200 text-slate-300">
                  <Hash className="h-6 w-6" />
                </div>
                <p className="font-semibold text-slate-700">Chưa có bài đăng nào trong kênh này</p>
                <p className="text-[11px] text-slate-400 max-w-sm">
                  {isAnnouncementOnly && !isTeacherOrAdmin
                    ? 'Kênh này chỉ dành cho Giảng viên đăng thông báo chính thức.'
                    : 'Hãy bắt đầu cuộc thảo luận đầu tiên để kết nối với lớp học!'}
                </p>
              </div>
            ) : (
              visibleMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="group relative bg-white rounded-xl border border-slate-200/75 px-4 py-3 hover:border-slate-300/90 hover:shadow-xs transition"
                >
                  {/* Floating Action Bar (CHỈ HIỆN KHI HOVER) */}
                  <div className="hidden group-hover:flex items-center gap-0.5 absolute -top-3.5 right-3 bg-white border border-slate-200 rounded-lg shadow-md px-1.5 py-1 z-10">
                    {['👍', '❤️', '😂', '😮', '🎉'].map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleReaction(msg.id, emoji)}
                        className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-sm transition cursor-pointer"
                        title={`Thả cảm xúc ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                    <div className="w-px h-4 bg-slate-200 mx-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingTo(msg);
                        setTimeout(() => {
                          messageInputRef.current?.focus();
                        }, 0);
                      }}
                      className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-600 hover:text-[#5B5FC7] transition cursor-pointer"
                      title="Trả lời tin nhắn"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    {isTeacherOrAdmin && (
                      <button
                        type="button"
                        onClick={() => handleTogglePin(msg)}
                        className={`w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 transition cursor-pointer ${
                          msg.isPinned ? 'text-amber-600' : 'text-slate-600 hover:text-amber-600'
                        }`}
                        title={msg.isPinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Header of message */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${getAvatarTone(
                          msg.senderName
                        )}`}
                      >
                        {getUserInitials(msg.senderName)}
                      </div>
                      <div className="flex items-center flex-wrap">
                        <span className="text-[13px] font-semibold text-slate-900">
                          {msg.senderName}
                        </span>
                        {msg.senderRole && (
                          <span
                            className={`rounded px-1.5 py-0.2 text-[9px] font-bold ml-1.5 ${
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
                        <span className="text-[11px] text-slate-400 ml-2">
                          {new Date(msg.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                    </div>

                    {msg.isPinned && (
                      <span className="flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 text-[10px] font-bold">
                        <Pin className="h-3 w-3" /> Đã ghim
                      </span>
                    )}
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
                      <div className="ml-10 mt-1.5 border-l-4 border-[#6264A7] bg-slate-100/80 px-3 py-1.5 rounded-r-lg text-[11px] text-slate-600 flex items-center gap-2 truncate">
                        {quotedSender && (
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[8px] font-bold ${getAvatarTone(
                              quotedSender
                            )}`}
                          >
                            {getUserInitials(quotedSender)}
                          </span>
                        )}
                        <div className="truncate">
                          {quotedSender && quotedText ? (
                            <>
                              <span className="font-bold text-[#6264A7]">{quotedSender}: </span>
                              <span className="text-slate-600">{quotedText}</span>
                            </>
                          ) : (
                            <span className="italic text-slate-500">Tin nhắn gốc</span>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Content */}
                  <p className="text-[13.5px] text-slate-700 leading-relaxed mt-1 pl-10 whitespace-pre-wrap">
                    {msg.content}
                  </p>

                  {/* Code snippet block */}
                  {msg.codeSnippet && (
                    <div className="ml-10 mt-2 relative rounded-xl bg-gray-900 text-gray-100 p-3.5 font-mono text-xs overflow-x-auto shadow-inner">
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
                  {msg.attachments?.map((att: MessageAttachment, idx: number) => {
                    const code = extractRoomCode(att.url);
                    const isMeetingEnded = meetingStatusMap[code] === 'ENDED';

                    return (
                      <div key={idx} className="pl-10 mt-2">
                        {att.type === 'MEETING_CARD' ? (
                          isMeetingEnded ? (
                            <div className="rounded-xl bg-slate-100 border border-slate-200 p-3.5 text-slate-600 flex items-center justify-between gap-3">
                              <div>
                                <p className="font-semibold text-xs flex items-center gap-1.5 text-slate-600">
                                  <Video className="h-4 w-4 text-slate-400" />
                                  {att.name}
                                </p>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  Phiên họp trực tuyến này đã đóng và không thể tham gia lại
                                </p>
                              </div>
                              <span className="rounded-lg bg-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-500 cursor-not-allowed shrink-0">
                                Đã Kết Thúc
                              </span>
                            </div>
                          ) : (
                            <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3.5 text-emerald-950 flex items-center justify-between gap-3 shadow-2xs">
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-xs flex items-center gap-1.5 text-emerald-900">
                                    <Video className="h-4 w-4 text-emerald-600" />
                                    {att.name}
                                  </p>
                                  <span className="rounded-full bg-emerald-100 border border-emerald-300 text-emerald-800 text-[10px] font-bold px-2 py-0.5 flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                                    LIVE
                                  </span>
                                </div>
                                <p className="text-[11px] text-emerald-700 mt-0.5">
                                  Cuộc họp trực tuyến đang diễn ra trong kênh
                                </p>
                              </div>
                              <button
                                onClick={async () => {
                                  const endedList: string[] = getEndedMeetings(currentUserId);
                                  if (code && endedList.includes(code)) {
                                    setMeetingStatusMap((prev) => ({ ...prev, [code]: 'ENDED' }));
                                    showTeamsToast('warning', 'Cuộc họp này đã kết thúc. Bạn không thể tham gia lại.');
                                    return;
                                  }

                                  const UUID_REGEX =
                                    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
                                  if (code && UUID_REGEX.test(code)) {
                                    try {
                                      const detailRes = await teamsService.getMeetingDetail(code);
                                      const meetingData = detailRes.data?.data;
                                      if (meetingData?.status === 'ENDED') {
                                        setMeetingStatusMap((prev) => ({ ...prev, [code]: 'ENDED' }));
                                        addEndedMeetings([code], currentUserId);
                                        showTeamsToast('warning', 'Cuộc họp này đã kết thúc. Bạn không thể tham gia lại.');
                                        return;
                                      }
                                    } catch (err: any) {
                                      console.warn('Lỗi kiểm tra trạng thái cuộc họp:', err);
                                    }
                                  }

                                  onStartMeeting?.(code, att.name);
                                }}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white transition cursor-pointer shrink-0 shadow-xs"
                              >
                                Tham Gia Phòng Họp
                              </button>
                            </div>
                          )
                        ) : (
                          (() => {
                            const meta = getFileTypeMeta(att.name, att.type, att.url);
                            const safeAttUrl = getSafeHref(att.url);
                            const isDataUrl = Boolean(safeAttUrl && safeAttUrl.startsWith('data:'));

                            if (meta.kind === 'IMAGE' && safeAttUrl) {
                              return (
                                <div className="inline-block max-w-xs sm:max-w-sm rounded-xl border border-slate-200 bg-slate-50/70 p-2 space-y-1.5 shadow-2xs">
                                  <img
                                    src={safeAttUrl}
                                    alt={att.name}
                                    onClick={() =>
                                      setPreviewImageModal({ name: att.name, url: safeAttUrl })
                                    }
                                    className="max-h-56 w-auto rounded-lg object-contain cursor-zoom-in mx-auto bg-white"
                                  />
                                  <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
                                    <span className="font-medium text-slate-700 truncate">
                                      {att.name}
                                      {att.size ? ` (${formatFileSize(att.size)})` : ''}
                                    </span>
                                    <a
                                      href={safeAttUrl}
                                      download={att.name || 'image.jpg'}
                                      target={isDataUrl ? undefined : '_blank'}
                                      rel={isDataUrl ? undefined : 'noreferrer'}
                                      className="inline-flex items-center gap-1 font-semibold text-[#5B5FC7] hover:underline shrink-0"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      <span>Tải về</span>
                                    </a>
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div className="max-w-md rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/70 px-3.5 py-2.5 flex items-center justify-between gap-3 transition shadow-2xs">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`h-9 w-9 rounded-lg border flex flex-col items-center justify-center shrink-0 font-bold text-[10px] ${meta.badgeClass}`}
                                  >
                                    {meta.kind === 'EXCEL' ? (
                                      <FileSpreadsheet className="h-4 w-4" />
                                    ) : (
                                      <FileText className="h-4 w-4" />
                                    )}
                                    <span className="text-[8px] leading-none mt-0.5">
                                      {meta.label}
                                    </span>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-slate-800 truncate">
                                      {att.name}
                                    </p>
                                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                                      <span
                                        className={`rounded px-1.5 py-0.1 border font-bold text-[9px] ${meta.badgeClass}`}
                                      >
                                        {meta.label}
                                      </span>
                                      {att.size ? (
                                        <span>• {formatFileSize(att.size)}</span>
                                      ) : (
                                        <span>• {isDataUrl ? 'Tệp đính kèm' : 'Liên kết ngoài'}</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {safeAttUrl ? (
                                  <a
                                    href={safeAttUrl}
                                    download={isDataUrl ? att.name : undefined}
                                    target={isDataUrl ? undefined : '_blank'}
                                    rel={isDataUrl ? undefined : 'noreferrer'}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#5B5FC7] px-3 py-1.5 text-xs font-semibold text-[#5B5FC7] hover:bg-indigo-50 transition shrink-0 shadow-2xs"
                                  >
                                    {isDataUrl ? (
                                      <>
                                        <Download className="h-3.5 w-3.5" />
                                        <span>Tải xuống</span>
                                      </>
                                    ) : (
                                      <>
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        <span>Mở tệp</span>
                                      </>
                                    )}
                                  </a>
                                ) : (
                                  <span className="text-[11px] font-semibold text-rose-500 shrink-0">
                                    Link không hợp lệ
                                  </span>
                                )}
                              </div>
                            );
                          })()
                        )}
                      </div>
                    );
                  })}

                  {/* Reaction Pills (CHỈ RENDER KHI CÓ REACTION count > 0) */}
                  {msg.reactions && msg.reactions.filter((r) => r.count > 0).length > 0 && (
                    <div className="pl-10 mt-2 flex flex-wrap gap-1.5">
                      {msg.reactions
                        .filter((r) => r.count > 0)
                        .map((r, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleReaction(msg.id, r.reaction)}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border transition cursor-pointer ${
                              r.hasReacted
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span>{r.reaction}</span>
                            <span>{r.count}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Typing indicator */}
          {Object.keys(typingUsers).length > 0 && (
            <div className="px-6 py-1 text-[11px] text-slate-500 italic bg-white/70 border-t border-slate-100">
              {Object.values(typingUsers).join(', ')} đang nhập tin nhắn...
            </div>
          )}

          {/* Replying quote banner */}
          {replyingTo && (
            <div className="bg-indigo-50/90 px-6 py-2 border-t border-indigo-200 flex items-center justify-between gap-3 text-xs text-indigo-950">
              <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate border-l-3 border-[#6264A7] pl-2.5">
                <Reply className="h-3.5 w-3.5 text-[#6264A7] shrink-0" />
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${getAvatarTone(
                    getSenderName(replyingTo)
                  )}`}
                >
                  {getUserInitials(getSenderName(replyingTo))}
                </span>
                <span className="font-bold text-[#6264A7] shrink-0">
                  Đang trả lời {getSenderName(replyingTo)}:
                </span>
                <span className="text-slate-600 italic truncate">
                  {replyingTo.content || (replyingTo.codeSnippet ? '[Đoạn mã Code]' : 'Tin nhắn')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0 p-0.5 rounded hover:bg-indigo-100 transition"
                title="Hủy trả lời"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Code snippet panel */}
          {showCodeInput && (
            <div className="border-t border-slate-200 bg-gray-900 p-4 text-white text-xs space-y-3">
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

          {/* Link attachment quick panel */}
          {showLinkAttachInput && (
            <div className="border-t border-slate-200 bg-slate-50 px-6 py-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-[#5B5FC7]" />
                  <span>Đính kèm liên kết tài liệu (Word, Excel, Google Drive, OneDrive...)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowLinkAttachInput(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  placeholder="Tên hiển thị (VD: Báo cáo nhóm 1.docx)"
                  value={linkAttachName}
                  onChange={(e) => setLinkAttachName(e.target.value)}
                  className="sm:w-64 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#5B5FC7]"
                />
                <input
                  type="url"
                  placeholder="https://docs.google.com/... hoặc link tài liệu"
                  value={linkAttachUrl}
                  onChange={(e) => setLinkAttachUrl(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-[#5B5FC7]"
                />
                <button
                  type="button"
                  onClick={handleAddLinkAttachmentToChat}
                  className="rounded-lg bg-[#5B5FC7] hover:bg-[#464775] text-white font-semibold px-3.5 py-1.5 transition cursor-pointer shrink-0"
                >
                  Đính kèm
                </button>
              </div>
            </div>
          )}

          {/* Pending attachments preview bar */}
          {pendingAttachments.length > 0 && (
            <div className="border-t border-indigo-100 bg-indigo-50/60 px-6 py-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#464775] mr-1">
                Tệp đính kèm ({pendingAttachments.length}):
              </span>
              {pendingAttachments.map((att, index) => {
                const meta = getFileTypeMeta(att.name, att.type, att.url);
                return (
                  <div
                    key={index}
                    className="inline-flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-xs shadow-2xs"
                  >
                    <span
                      className={`rounded px-1.5 py-0.2 border text-[9px] font-bold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-medium text-slate-700 truncate max-w-[180px]">
                      {att.name}
                    </span>
                    {att.size && (
                      <span className="text-[10px] text-slate-400">
                        ({formatFileSize(att.size)})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((_, idx) => idx !== index))
                      }
                      className="text-slate-400 hover:text-rose-600 transition cursor-pointer"
                      title="Gỡ tệp này"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom input form */}
          <div className="border-t border-slate-200 bg-white p-4">
            {isAnnouncementOnly && !isTeacherOrAdmin && !replyingTo ? (
              <div className="rounded-xl bg-slate-100 p-3 text-center text-xs text-slate-500 font-medium">
                📢 Kênh này chỉ dành cho Giảng viên đăng thông báo. Bạn có thể bấm{' '}
                <span className="font-bold text-[#5B5FC7]">"Trả Lời"</span> trên từng thông báo để trao đổi.
              </div>
            ) : (
              <form onSubmit={handleSendMessage} className="flex items-center gap-1.5">
                {/* Hidden File Input for Word, Excel, PDF, Images */}
                <input
                  ref={chatFileInputRef}
                  type="file"
                  accept=".doc,.docx,.xls,.xlsx,.csv,.pdf,.txt,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={handleChatFileSelect}
                />

                <button
                  type="button"
                  disabled={processingChatFile}
                  onClick={() => chatFileInputRef.current?.click()}
                  className="rounded-xl p-2.5 text-slate-400 hover:bg-slate-100 hover:text-[#5B5FC7] transition cursor-pointer disabled:opacity-40"
                  title="Đính kèm tệp Word, Excel, PDF, Ảnh từ máy tính (<= 58KB)"
                >
                  <Paperclip className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowLinkAttachInput((prev) => !prev)}
                  className={`rounded-xl p-2.5 transition cursor-pointer ${
                    showLinkAttachInput
                      ? 'bg-indigo-50 text-[#5B5FC7]'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-[#5B5FC7]'
                  }`}
                  title="Đính kèm liên kết tài liệu (Google Drive, OneDrive...)"
                >
                  <Link2 className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowCodeInput((prev) => !prev)}
                  className={`rounded-xl p-2.5 transition cursor-pointer ${
                    showCodeInput
                      ? 'bg-indigo-50 text-[#5B5FC7]'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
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
                      : pendingAttachments.length > 0
                      ? 'Nhập lời nhắn kèm theo tệp (hoặc bấm Gửi ngay)...'
                      : `Đăng bài viết mới trong kênh #${channel.displayName || channel.name}...`
                  }
                  value={inputMessage}
                  onChange={handleInputChange}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-800 outline-none transition focus:border-[#5B5FC7] focus:bg-white"
                />

                <button
                  type="submit"
                  disabled={
                    (!inputMessage.trim() &&
                      !codeBody.trim() &&
                      pendingAttachments.length === 0) ||
                    sendingMessage ||
                    processingChatFile
                  }
                  className="flex items-center gap-1.5 rounded-xl bg-[#5B5FC7] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#464775] disabled:opacity-40 transition cursor-pointer shrink-0"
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
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#F5F5F7]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Folder className="h-4 w-4 text-[#5B5FC7]" />
                <span>Kho Tệp & Tài Liệu Kênh</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Hỗ trợ tải trực tiếp tệp Word (.doc/.docx), Excel (.xls/.xlsx), PDF, Ảnh hoặc gắn liên kết tài liệu
              </p>
            </div>
            <button
              onClick={() => {
                setFileError(null);
                setNewFileName('');
                setNewFileUrl('');
                setNewFileSizeBytes(undefined);
                setNewFileMimeType(undefined);
                setFileModalMode('UPLOAD');
                setShowAddFileModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B5FC7] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#464775] transition shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm Tài Liệu</span>
            </button>
          </div>

          {loadingFiles && files.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400 text-xs space-y-2">
              <RefreshCw className="h-6 w-6 animate-spin text-[#5B5FC7]" />
              <p>Đang tải danh sách tài liệu...</p>
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400 text-xs space-y-2 bg-white rounded-2xl border border-slate-200">
              <FileText className="h-8 w-8 text-slate-300" />
              <p className="font-semibold text-slate-700">Chưa có tài liệu nào trong kênh này</p>
              <p className="text-[11px] text-slate-400">
                Bấm "Thêm Tài Liệu" ở trên để tải tệp Word, Excel, PDF hoặc chia sẻ link tài liệu cho lớp!
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="p-3.5">Tên Tài Liệu</th>
                    <th className="p-3.5">Phân Loại</th>
                    <th className="p-3.5">Thư Mục</th>
                    <th className="p-3.5">Người Đăng / Ngày</th>
                    <th className="p-3.5 text-right">Thao Tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {files.map((file) => {
                    const meta = getFileTypeMeta(file.name, file.mimeType, file.url);
                    const isDataUrl = Boolean(file.url && file.url.startsWith('data:'));
                    const sizeBytes = file.sizeBytes || file.size;
                    const uploaderName =
                      file.uploader?.profile?.fullName ||
                      file.uploader?.email ||
                      file.uploadedBy ||
                      'Thành viên';
                    const dateStr =
                      file.createdAt || file.uploadedAt
                        ? new Date(file.createdAt || file.uploadedAt).toLocaleDateString('vi-VN')
                        : 'Hôm nay';

                    return (
                      <tr key={file.id} className="hover:bg-slate-50/80 transition">
                        <td className="p-3.5 font-medium text-slate-800">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                            >
                              {meta.kind === 'EXCEL' ? (
                                <FileSpreadsheet className="h-4 w-4" />
                              ) : meta.kind === 'IMAGE' ? (
                                <ImageIcon className="h-4 w-4" />
                              ) : (
                                <FileText className="h-4 w-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate max-w-xs">
                                {file.name}
                              </p>
                              {sizeBytes ? (
                                <p className="text-[10px] text-slate-400">
                                  {formatFileSize(sizeBytes)}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-500">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {file.folder || 'Tài Liệu Chung'}
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-500">
                          <p className="text-xs font-medium text-slate-700">{uploaderName}</p>
                          <p className="text-[10px] text-slate-400">{dateStr}</p>
                        </td>
                        <td className="p-3.5 text-right">
                          {(() => {
                            const safeFileHref = getSafeHref(file.url);
                            return (
                              <div className="inline-flex items-center gap-1.5">
                                {meta.kind === 'IMAGE' && safeFileHref && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewImageModal({ name: file.name, url: safeFileHref })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                                  >
                                    <ImageIcon className="h-3 w-3" />
                                    <span>Xem</span>
                                  </button>
                                )}
                                {safeFileHref ? (
                                  <a
                                    href={safeFileHref}
                                    download={isDataUrl ? file.name : undefined}
                                    target={isDataUrl ? undefined : '_blank'}
                                    rel={isDataUrl ? undefined : 'noreferrer'}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-[#5B5FC7] hover:bg-indigo-100 transition"
                                  >
                                    {isDataUrl ? (
                                      <>
                                        <Download className="h-3 w-3" />
                                        <span>Tải xuống</span>
                                      </>
                                    ) : (
                                      <>
                                        <ExternalLink className="h-3 w-3" />
                                        <span>Mở / Tải về</span>
                                      </>
                                    )}
                                  </a>
                                ) : (
                                  <span className="text-[11px] font-semibold text-rose-500">
                                    Link không hợp lệ
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Modal: Thêm Tài Liệu (2 chế độ: Tải tệp từ máy tính & Dán liên kết) */}
          {showAddFileModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#5B5FC7]" />
                    <span>Thêm Tài Liệu Vào Kênh</span>
                  </h3>
                  <button
                    onClick={() => setShowAddFileModal(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Mode Tabs */}
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setFileModalMode('UPLOAD');
                      setFileError(null);
                      setNewFileUrl('');
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition cursor-pointer ${
                      fileModalMode === 'UPLOAD'
                        ? 'bg-white text-[#5B5FC7] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>Tải tệp từ máy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFileModalMode('LINK');
                      setFileError(null);
                      setNewFileUrl('');
                      setNewFileSizeBytes(undefined);
                      setNewFileMimeType(undefined);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition cursor-pointer ${
                      fileModalMode === 'LINK'
                        ? 'bg-white text-[#5B5FC7] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Dán liên kết ngoài</span>
                  </button>
                </div>

                {fileError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{fileError}</span>
                  </div>
                )}

                <form onSubmit={handleAddFile} className="space-y-4 text-xs">
                  {fileModalMode === 'UPLOAD' ? (
                    <div className="space-y-3">
                      <input
                        ref={tabFileInputRef}
                        type="file"
                        accept=".doc,.docx,.xls,.xlsx,.csv,.pdf,.txt,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={handleTabFileSelect}
                      />

                      <div
                        onClick={() => tabFileInputRef.current?.click()}
                        className="rounded-xl border-2 border-dashed border-indigo-200 hover:border-[#5B5FC7] bg-indigo-50/40 hover:bg-indigo-50/70 p-5 text-center cursor-pointer transition space-y-1.5"
                      >
                        <UploadCloud className="h-7 w-7 text-[#5B5FC7] mx-auto" />
                        <p className="font-semibold text-slate-800">
                          {processingTabFile
                            ? 'Đang xử lý tệp...'
                            : 'Bấm để chọn tệp Word, Excel, PDF hoặc Ảnh'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Hỗ trợ .doc, .docx, .xls, .xlsx, .pdf (tệp nhẹ &le; 58KB) &amp; Ảnh (tự động nén)
                        </p>
                      </div>

                      {newFileUrl && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-emerald-900 truncate">{newFileName}</p>
                            <p className="text-[10px] text-emerald-700 mt-0.5">
                              {newFileSizeBytes
                                ? `Dung lượng: ${formatFileSize(newFileSizeBytes)} • Sẵn sàng tải lên`
                                : 'Sẵn sàng tải lên'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setNewFileUrl('');
                              setNewFileName('');
                              setNewFileSizeBytes(undefined);
                              setNewFileMimeType(undefined);
                            }}
                            className="text-emerald-700 hover:text-rose-600 p-1 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">
                        Đường Dẫn Tài Liệu (URL) *
                      </label>
                      <input
                        type="url"
                        placeholder="https://docs.google.com/... hoặc link OneDrive"
                        value={newFileUrl}
                        onChange={(e) => setNewFileUrl(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-[#5B5FC7]"
                        required
                      />
                    </div>
                  )}

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Tên Hiển Thị Tài Liệu *
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Danh_sach_nhom.xlsx hoặc De_cuong_mon_hoc.docx"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-[#5B5FC7]"
                      required
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Thư Mục Phân Loại
                    </label>
                    <input
                      type="text"
                      placeholder="Ví dụ: Bài Giảng, Biểu Mẫu Word/Excel, Tài Liệu Tham Khảo"
                      value={newFileFolder}
                      onChange={(e) => setNewFileFolder(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 p-2.5 outline-none focus:border-[#5B5FC7]"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowAddFileModal(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={submittingFile || processingTabFile || !newFileUrl.trim()}
                      className="rounded-xl bg-[#5B5FC7] px-4 py-2 font-bold text-white hover:bg-[#464775] disabled:opacity-50 transition cursor-pointer"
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
              <span>Thêm Công Việc</span>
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
                              {canManageTask(task) && (
                                <button
                                  onClick={() => handleDeleteTask(task)}
                                  className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-rose-600 transition p-0.5 cursor-pointer"
                                  title="Xóa công việc này"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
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

                            {/* Move status buttons (Chỉ hiển thị cho người tạo task hoặc Giảng viên/Admin) */}
                            {canManageTask(task) && (
                              <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[10px]">
                                <span className="text-gray-400">Chuyển:</span>
                                <div className="flex items-center gap-1">
                                  {col.status !== 'TODO' && (
                                    <button
                                      onClick={() => handleUpdateTaskStatus(task, 'TODO')}
                                      className="px-1.5 py-0.5 rounded bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold cursor-pointer"
                                    >
                                      Cần làm
                                    </button>
                                  )}
                                  {col.status !== 'IN_PROGRESS' && (
                                    <button
                                      onClick={() => handleUpdateTaskStatus(task, 'IN_PROGRESS')}
                                      className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                                    >
                                      Đang làm
                                    </button>
                                  )}
                                  {col.status !== 'REVIEW' && (
                                    <button
                                      onClick={() => handleUpdateTaskStatus(task, 'REVIEW')}
                                      className="px-1.5 py-0.5 rounded bg-purple-50 hover:bg-purple-100 text-purple-800 font-semibold cursor-pointer"
                                    >
                                      Duyệt
                                    </button>
                                  )}
                                  {col.status !== 'DONE' && (
                                    <button
                                      onClick={() => handleUpdateTaskStatus(task, 'DONE')}
                                      className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold cursor-pointer"
                                    >
                                      Xong
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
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

        {/* Ngăn trượt danh sách Thành viên lớp học / kênh bên phải */}
        {showMembersPanel && (
          <div className="w-80 shrink-0 border-l border-slate-200 bg-white flex flex-col h-full">
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#5B5FC7]" />
                  <h4 className="text-xs font-bold text-slate-800">
                    {channel.type === 'PRIVATE'
                      ? 'Thành viên kênh riêng tư'
                      : 'Thành viên lớp học'}
                  </h4>
                  <span className="inline-flex items-center justify-center rounded-full bg-[#EEF0FF] px-2 py-0.5 text-[11px] font-bold text-[#5B5FC7]">
                    {displayedMembers.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMembersPanel(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
                  title="Đóng danh sách thành viên"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {channel.type === 'PRIVATE' && (
                <p className="text-[11px] text-slate-500 mt-1">
                  Chỉ giảng viên và các sinh viên được chỉ định mới thấy kênh này.
                </p>
              )}
            </div>

            {/* Ô tìm kiếm nhanh */}
            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearchQuery}
                  onChange={(e) => setMemberSearchQuery(e.target.value)}
                  placeholder="Tìm theo họ tên hoặc MSSV..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#5B5FC7] focus:bg-white transition"
                />
                {memberSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setMemberSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Danh sách phân nhóm */}
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {filteredMembers.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Không tìm thấy thành viên phù hợp.
                </div>
              ) : (
                <>
                  {/* Nhóm Giảng viên / Quản trị */}
                  {ownerMembers.length > 0 && (
                    <div>
                      <div className="px-1.5 mb-2 flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Giảng viên / Quản trị ({ownerMembers.length})
                        </span>
                      </div>
                      <div className="space-y-1">
                        {ownerMembers.map((m) => {
                          const displayName =
                            m.fullName || m.user?.profile?.fullName || m.email || m.user?.email || 'Giảng viên';
                          const displayEmail = m.email || m.user?.email || '';
                          const presence = m.presence || m.user?.presenceStatus || 'OFFLINE';
                          const dotColor =
                            presence === 'ONLINE'
                              ? 'bg-emerald-500'
                              : presence === 'BUSY' || presence === 'IN_A_CALL'
                                ? 'bg-rose-500'
                                : presence === 'AWAY'
                                  ? 'bg-amber-500'
                                  : 'bg-slate-300';

                          return (
                            <div
                              key={m.id || m.userId}
                              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-slate-50 transition"
                            >
                              <div className="relative shrink-0">
                                <div
                                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${getAvatarTone(
                                    displayName
                                  )}`}
                                >
                                  {getUserInitials(displayName)}
                                </div>
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${dotColor}`}
                                  title={`Trạng thái: ${presence}`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-semibold text-slate-800 truncate">
                                    {displayName}
                                  </p>
                                  <span className="shrink-0 rounded-md bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                                    Giảng viên
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {m.teacherCode ? `${m.teacherCode} • ` : ''}
                                  {displayEmail}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Nhóm Sinh viên */}
                  {studentMembers.length > 0 && (
                    <div>
                      <div className="px-1.5 mb-2 flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Sinh viên ({studentMembers.length})
                        </span>
                      </div>
                      <div className="space-y-1">
                        {studentMembers.map((m) => {
                          const displayName =
                            m.fullName || m.user?.profile?.fullName || m.email || m.user?.email || 'Sinh viên';
                          const displayEmail = m.email || m.user?.email || '';
                          const presence = m.presence || m.user?.presenceStatus || 'OFFLINE';
                          const dotColor =
                            presence === 'ONLINE'
                              ? 'bg-emerald-500'
                              : presence === 'BUSY' || presence === 'IN_A_CALL'
                                ? 'bg-rose-500'
                                : presence === 'AWAY'
                                  ? 'bg-amber-500'
                                  : 'bg-slate-300';

                          return (
                            <div
                              key={m.id || m.userId}
                              className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-slate-50 transition"
                            >
                              <div className="relative shrink-0">
                                <div
                                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${getAvatarTone(
                                    displayName
                                  )}`}
                                >
                                  {getUserInitials(displayName)}
                                </div>
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${dotColor}`}
                                  title={`Trạng thái: ${presence}`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-800 truncate">
                                  {displayName}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {m.studentCode ? `${m.studentCode} • ` : ''}
                                  {displayEmail}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox xem phóng to ảnh đính kèm */}
      {previewImageModal && (
        <div
          onClick={() => setPreviewImageModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-white text-xs">
              <span className="font-bold text-slate-800 truncate max-w-md">
                {previewImageModal.name}
              </span>
              <div className="flex items-center gap-2">
                {getSafeHref(previewImageModal.url) && (
                  <a
                    href={getSafeHref(previewImageModal.url)!}
                    download={previewImageModal.name || 'image.jpg'}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#5B5FC7] px-3 py-1.5 font-semibold text-white hover:bg-[#464775] transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải ảnh về</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewImageModal(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-900 flex items-center justify-center overflow-auto">
              <img
                src={previewImageModal.url}
                alt={previewImageModal.name}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamsChannelChat;
