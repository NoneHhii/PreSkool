import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  teamsService,
  type TeamData,
  type TeamChannel,
  type MeetingData,
  type PresenceStatus,
  type DirectoryUser,
} from '../../../services/teams.service';
import { academicService, type Class, type HomeroomClass } from '../../../services/academic.service';
import { studentService } from '../../../services/student.service';
import { userService } from '../../../services/user.service';
import { socketService } from '../../../services/socket.service';
import {
  Users,
  Video,
  Hash,
  Lock,
  Plus,
  RefreshCw,
  ChevronDown,
  AlertCircle,
  CheckCircle,
  Wifi,
  WifiOff,
  X,
  Search,
  MessageSquare,
  Calendar,
  Bell,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import TeamsChannelChat, { getUserInitials, getAvatarTone } from './teams/TeamsChannelChat';
import TeamsMeetingsHub from './teams/TeamsMeetingsHub';
import TeamsMeetingRoom from './teams/TeamsMeetingRoom';
import { TeamsDirectChat } from './teams/TeamsDirectChat';
import { TeamsCalendarAppointments } from './teams/TeamsCalendarAppointments';
import { TeamsActivityFeed } from './teams/TeamsActivityFeed';
import { getApiErrorMessage } from '../../../utils/apiError';
import { showTeamsToast, TeamsToastContainer } from './teams/TeamsToast';
import { extractRoomCode, getScopedStorageKey } from './teams/teamsSecurity';

const TEAM_GRADIENTS = [
  'from-[#5B5FC7] to-[#464775]', // Indigo
  'from-sky-500 to-blue-600',     // Blue
  'from-emerald-500 to-teal-600', // Emerald
  'from-violet-500 to-purple-700',// Violet
  'from-amber-500 to-orange-600', // Amber
  'from-rose-500 to-pink-600',    // Rose
];

export const getTeamBadgeInfo = (team: { id?: string; name?: string }): { initials: string; gradient: string } => {
  const rawName = String(team?.name || '').trim();
  const stripped = rawName
    .replace(/^(lớp\s+học\s+phần|lớp\s+sinh\s+hoạt|lớp)\s*[:\-–]?\s*/i, '')
    .trim();
  const target = stripped || rawName || 'TM';
  const words = target.split(/\s+/).filter(Boolean);

  let initials = 'TM';
  if (words.length >= 2) {
    initials = `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
  } else if (words.length === 1) {
    initials = words[0].slice(0, 2).toUpperCase();
  }

  const hashKey = String(team?.id || team?.name || 'team');
  let hash = 0;
  for (let i = 0; i < hashKey.length; i++) {
    hash = hashKey.charCodeAt(i) + ((hash << 5) - hash);
  }
  const gradient = TEAM_GRADIENTS[Math.abs(hash) % TEAM_GRADIENTS.length];

  return { initials, gradient };
};

export default function TeamsTab({ user }: { user: any }) {
  // Current user normalized with real UUID
  const [currentUser, setCurrentUser] = useState<any>(user);

  const normalizedRole = String(currentUser?.role || user?.role || 'STUDENT').toUpperCase();
  const isAdmin = normalizedRole === 'ADMIN';
  const isTeacher = normalizedRole === 'TEACHER';
  const isStudent = normalizedRole === 'STUDENT';
  const isFacultyOrAdmin = isAdmin || isTeacher;

  // Active view: channels | direct | meetings | calendar | activity
  const [activeView, setActiveView] = useState<
    'channels' | 'direct' | 'meetings' | 'calendar' | 'activity'
  >('channels');
  const [adminSupervisionMode, setAdminSupervisionMode] = useState(false);

  // Channel members management (DB-backed)
  const [manageMembersChannel, setManageMembersChannel] = useState<{
    teamId: string;
    channel: TeamChannel;
  } | null>(null);
  const [channelMembers, setChannelMembers] = useState<any[]>([]);
  const [loadingChannelMembers, setLoadingChannelMembers] = useState(false);
  const [memberActionUserId, setMemberActionUserId] = useState<string | null>(null);

  // Real Socket.IO connection status & presence
  const [socketConnected, setSocketConnected] = useState<boolean>(socketService.connected);
  const [presence, setPresence] = useState<PresenceStatus>('ONLINE');
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceStatus>>({});

  // Teams & Channels state
  const [teams, setTeams] = useState<TeamData[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [teamsLoadError, setTeamsLoadError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const initialUserId = String(user?.id || '');
  const activityStorageKey = getScopedStorageKey('preskool_team_activity', currentUser?.id || initialUserId);
  const unreadStorageKey = getScopedStorageKey('preskool_unread_channels', currentUser?.id || initialUserId);
  const privateChannelStorageKey = getScopedStorageKey('preskool_private_channel_members', currentUser?.id || initialUserId);

  // Team activity timestamp map (teamId -> epoch ms) for auto-sorting most recent teams to top
  const [teamActivityMap, setTeamActivityMap] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(getScopedStorageKey('preskool_team_activity', user?.id));
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Unread messages count per channel (channelId -> count)
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(getScopedStorageKey('preskool_unread_channels', user?.id));
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const lastToastTimeRef = useRef<number>(0);

  const bumpTeamActivity = useCallback((teamId: string, timestamp = Date.now()) => {
    if (!teamId) return;
    setTeamActivityMap((prev) => {
      const next = { ...prev, [teamId]: Math.max(timestamp, prev[teamId] || 0) };
      try {
        localStorage.setItem(activityStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [activityStorageKey]);

  const clearChannelUnread = useCallback((channelId: string) => {
    if (!channelId) return;
    setUnreadByChannel((prev) => {
      if (!prev[channelId]) return prev;
      const next = { ...prev };
      delete next[channelId];
      try {
        localStorage.setItem(unreadStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [unreadStorageKey]);

  // ERP Classes & Homerooms for creating team & directory lookup
  const [erpClasses, setErpClasses] = useState<Class[]>([]);
  const [erpHomerooms, setErpHomerooms] = useState<HomeroomClass[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);

  // Active Video Meeting state (Fullscreen overlay)
  const [activeMeeting, setActiveMeeting] = useState<MeetingData | null>(null);

  // Modal: Tạo nhóm từ Lớp học
  const [showCreateFromClassModal, setShowCreateFromClassModal] = useState(false);
  const [syncType, setSyncType] = useState<'CLASS' | 'HOMEROOM'>('CLASS');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedHomeroomId, setSelectedHomeroomId] = useState('');
  const [creatingTeamFromClass, setCreatingTeamFromClass] = useState(false);
  const [createTeamError, setCreateTeamError] = useState<string | null>(null);
  const [createTeamSuccessMsg, setCreateTeamSuccessMsg] = useState<string | null>(null);

  // Modal: Tạo kênh mới
  const [showCreateChannelModal, setShowCreateChannelModal] = useState(false);
  const [newChannelDisplayName, setNewChannelDisplayName] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [selectedChannelMemberIds, setSelectedChannelMemberIds] = useState<string[]>([]);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [createChannelError, setCreateChannelError] = useState<string | null>(null);

  // Filter classes & homerooms based on Teacher role & currentUser identity (STRICT ID matching only)
  const currentUserId = String(currentUser?.id || user?.id || '');
  const currentTeacherId = String(currentUser?.teacher?.id || currentUser?.teacherId || '');

  const filteredClasses = useMemo(() => {
    if (isAdmin) return erpClasses;
    if (!isTeacher) return [];

    return erpClasses.filter((cls: Class) => {
      return Boolean(
        (cls.teacherId && (cls.teacherId === currentUserId || (currentTeacherId && cls.teacherId === currentTeacherId))) ||
        (cls.teacher?.id && (cls.teacher.id === currentUserId || (currentTeacherId && cls.teacher.id === currentTeacherId))) ||
        (cls.teacher?.userId && cls.teacher.userId === currentUserId) ||
        (cls.teacher?.user?.id && cls.teacher.user.id === currentUserId)
      );
    });
  }, [erpClasses, isAdmin, isTeacher, currentUserId, currentTeacherId]);

  const filteredHomerooms = useMemo(() => {
    if (isAdmin) return erpHomerooms;
    if (!isTeacher) return [];

    return erpHomerooms.filter((hr: HomeroomClass) => {
      return Boolean(
        (hr.advisorId && (hr.advisorId === currentUserId || (currentTeacherId && hr.advisorId === currentTeacherId))) ||
        (hr.advisor?.id && (hr.advisor.id === currentUserId || (currentTeacherId && hr.advisor.id === currentTeacherId))) ||
        (hr.advisor?.userId && hr.advisor.userId === currentUserId) ||
        (hr.advisor?.user?.id && hr.advisor.user.id === currentUserId)
      );
    });
  }, [erpHomerooms, isAdmin, isTeacher, currentUserId, currentTeacherId]);

  // Danh sách lớp được phép xem trong Phòng họp trực tuyến (không đổ lớp toàn trường cho GV thường / SV)
  const accessibleMeetingClasses = useMemo(() => {
    if (isAdmin) return erpClasses;
    const memberClassIds = new Set(
      teams.map((t) => t.classId).filter((id): id is string => Boolean(id))
    );
    if (isTeacher) {
      return erpClasses.filter(
        (cls) =>
          filteredClasses.some((fc) => fc.id === cls.id) ||
          memberClassIds.has(cls.id)
      );
    }
    // STUDENT: chỉ hiển thị lớp mà sinh viên là thành viên nhóm lớp
    return erpClasses.filter((cls) => memberClassIds.has(cls.id));
  }, [erpClasses, filteredClasses, teams, isAdmin, isTeacher]);

  // Đồng bộ chọn lớp khi danh sách lớp lọc thay đổi
  useEffect(() => {
    if (filteredClasses.length > 0) {
      if (!selectedClassId || !filteredClasses.some((c) => c.id === selectedClassId)) {
        setSelectedClassId(filteredClasses[0].id);
      }
    } else {
      setSelectedClassId('');
    }
  }, [filteredClasses, selectedClassId]);

  useEffect(() => {
    if (filteredHomerooms.length > 0) {
      if (!selectedHomeroomId || !filteredHomerooms.some((h) => h.id === selectedHomeroomId)) {
        setSelectedHomeroomId(filteredHomerooms[0].id);
      }
    } else {
      setSelectedHomeroomId('');
    }
  }, [filteredHomerooms, selectedHomeroomId]);

  // ============================================================
  // 1. SOCKET.IO & PRESENCE HANDLERS
  // ============================================================
  useEffect(() => {
    const handleConnect = () => setSocketConnected(true);
    const handleDisconnect = () => setSocketConnected(false);
    const handleConnectError = () => setSocketConnected(false);
    const handlePresenceChange = (data: { userId: string; status: PresenceStatus }) => {
      if (data?.userId && data?.status) {
        setPresenceMap((prev) => ({
          ...prev,
          [data.userId]: data.status,
        }));
      }
    };

    socketService.on('connect', handleConnect);
    socketService.on('disconnect', handleDisconnect);
    socketService.on('connect_error', handleConnectError);
    socketService.on('presence_change', handlePresenceChange);

    return () => {
      socketService.off('connect', handleConnect);
      socketService.off('disconnect', handleDisconnect);
      socketService.off('connect_error', handleConnectError);
      socketService.off('presence_change', handlePresenceChange);
    };
  }, []);

  const handleManualReconnect = () => {
    const latestToken =
      localStorage.getItem('accessToken') || localStorage.getItem('token') || '';
    socketService.connect(latestToken);
  };

  const handlePresenceChange = async (newStatus: PresenceStatus) => {
    const prevStatus = presence;
    setPresence(newStatus);
    try {
      await teamsService.updatePresence(newStatus);
      if (currentUser?.id) {
        setPresenceMap((prev) => ({
          ...prev,
          [currentUser.id]: newStatus,
        }));
      }
    } catch (err: any) {
      setPresence(prevStatus);
      showTeamsToast(
        'error',
        err.response?.data?.message ||
          err.message ||
          'Không thể cập nhật trạng thái trực tuyến.'
      );
    }
  };

  // ============================================================
  // 2. DATA LOADERS & MAPPERS
  // ============================================================
  const mapRawTeamSummary = (t: any): TeamData => {
    const ownerFullName =
      t.owner?.profile?.fullName || t.owner?.email || 'Giảng viên';
    const initialMembers = t.owner
      ? [
          {
            id: t.owner.id,
            userId: t.owner.id,
            role: 'OWNER' as const,
            fullName: ownerFullName,
            avatarUrl: t.owner.profile?.avatarUrl,
            email: t.owner.email,
          },
        ]
      : [];

    return {
      id: t.id,
      name: t.name,
      description: t.description || '',
      avatarUrl: t.avatarUrl,
      ownerId: t.ownerId || t.owner?.id,
      classId: t.classId || undefined,
      homeroomClassId: t.homeroomClassId || undefined,
      role: t.ownerId === currentUser?.id ? 'OWNER' : 'MEMBER',
      membersCount: t._count?.members ?? (initialMembers.length || 1),
      channelsCount: t._count?.channels ?? 0,
      channels: [],
      members: initialMembers,
    };
  };

  const fetchTeamDetail = async (teamId: string, currentList?: TeamData[]) => {
    if (!teamId) return;
    const teamList = currentList || teams;
    const isMemberOfTeam = teamList.some((t) => t.id === teamId);
    if (!isMemberOfTeam && teamList.length > 0) {
      return;
    }

    setLoadingDetail(true);
    try {
      const res = await teamsService.getTeamDetail(teamId);
      const detail = res.data?.data;
      if (!detail) return;

      let cachedPrivateMap: Record<string, string[]> = {};
      try {
        cachedPrivateMap = JSON.parse(
          localStorage.getItem(privateChannelStorageKey) || '{}'
        );
      } catch {}
      const mappedChannels: TeamChannel[] = Array.isArray(detail.channels)
        ? detail.channels.map((ch: any) => {
            const rawChMembers = Array.isArray(ch.members) ? ch.members : [];
            const mergedMemberIds =
              ch.type === 'PRIVATE'
                ? Array.from(
                    new Set([
                      ...(cachedPrivateMap[ch.id] || []),
                      ...rawChMembers.map((m: any) => m.userId || m.user?.id).filter(Boolean),
                    ])
                  )
                : [];
            return {
              id: ch.id,
              teamId: ch.teamId || detail.id,
              name: ch.name,
              displayName: ch.displayName || ch.name,
              description: ch.description || '',
              type: ch.type === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
              isAnnouncementOnly: Boolean(ch.isAnnouncementOnly),
              isGeneral: Boolean(ch.isAnnouncementOnly) || ch.name === 'general',
              assignmentGroupId: ch.assignmentGroupId || undefined,
              members: rawChMembers,
              memberIds: mergedMemberIds,
            };
          })
        : [];

      const mappedMembers = Array.isArray(detail.members)
        ? detail.members.map((m: any) => ({
            id: m.id,
            userId: m.userId,
            role: (m.role === 'OWNER' ? 'OWNER' : 'MEMBER') as 'OWNER' | 'MEMBER',
            fullName: m.user?.profile?.fullName || m.user?.email || 'Thành viên',
            avatarUrl: m.user?.profile?.avatarUrl,
            email: m.user?.email,
            presence: m.user?.presenceStatus || 'OFFLINE',
            joinedAt: m.joinedAt,
            user: m.user,
          }))
        : [];

      setTeams((prev) =>
        prev.map((item) =>
          item.id === teamId
            ? {
                ...item,
                name: detail.name || item.name,
                description: detail.description ?? item.description,
                ownerId: detail.ownerId || detail.owner?.id || item.ownerId,
                classId: detail.classId || item.classId,
                homeroomClassId: detail.homeroomClassId || item.homeroomClassId,
                channels: mappedChannels,
                channelsCount: mappedChannels.length,
                members: mappedMembers.length > 0 ? mappedMembers : item.members,
                membersCount:
                  mappedMembers.length > 0 ? mappedMembers.length : item.membersCount,
              }
            : item
        )
      );

      setSelectedChannelId((prevChanId) => {
        if (prevChanId && mappedChannels.some((c) => c.id === prevChanId)) {
          return prevChanId;
        }
        const generalChan = mappedChannels.find(
          (c) => c.name === 'general' || c.isGeneral
        );
        return generalChan?.id || mappedChannels[0]?.id || '';
      });
    } catch (err) {
      console.error('Lỗi khi tải chi tiết nhóm:', err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const fetchMyTeams = async (overrideSupervision?: boolean): Promise<TeamData[]> => {
    setLoadingTeams(true);
    setTeamsLoadError(null);
    let mappedList: TeamData[] = [];
    const fallbackTimestamps: Record<string, number> = {};
    const useSupervision =
      overrideSupervision !== undefined ? overrideSupervision : isAdmin && adminSupervisionMode;

    try {
      const res = useSupervision
        ? await teamsService.getAdminAllTeams()
        : await teamsService.getMyTeams();
      if (Array.isArray(res.data?.data)) {
        res.data.data.forEach((raw: any, index: number) => {
          const ts = new Date(raw.updatedAt || raw.createdAt || 0).getTime();
          // Giữ khoảng cách nhỏ theo thứ tự trả về nếu timestamp trùng nhau
          fallbackTimestamps[raw.id] = ts > 0 ? ts - index : Date.now() - index * 1000;
        });
        mappedList = res.data.data.map(mapRawTeamSummary);
      }
    } catch (err: any) {
      console.error('Không thể tải danh sách nhóm:', err);
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      setTeamsLoadError(
        serverMsg ||
          (status ? `Máy chủ trả về lỗi (${status}). Không thể tải danh sách nhóm.` : 'Không thể kết nối máy chủ để tải danh sách nhóm.')
      );
      mappedList = [];
    }

    // Khởi tạo mốc thời gian mặc định cho những nhóm chưa có trong localStorage theo userId
    let mergedActivityMap: Record<string, number> = {};
    setTeamActivityMap((prev) => {
      const next = { ...prev };
      Object.entries(fallbackTimestamps).forEach(([tId, ts]) => {
        if (!next[tId]) {
          next[tId] = ts;
        }
      });
      mergedActivityMap = next;
      try {
        localStorage.setItem(activityStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Tải song song danh sách kênh của TẤT CẢ các nhóm để lắng nghe Socket & đếm tin chưa đọc toàn cục
    if (mappedList.length > 0) {
      const detailResults = await Promise.allSettled(
        mappedList.map((t) => teamsService.getTeamDetail(t.id))
      );

      mappedList = mappedList.map((teamItem, idx) => {
        const resItem = detailResults[idx];
        if (resItem.status === 'fulfilled' && resItem.value?.data?.data) {
          const detail = resItem.value.data.data;
          let cachedPrivateMap: Record<string, string[]> = {};
          try {
            cachedPrivateMap = JSON.parse(
              localStorage.getItem(privateChannelStorageKey) || '{}'
            );
          } catch {}
          const mappedChannels: TeamChannel[] = Array.isArray(detail.channels)
            ? detail.channels.map((ch: any) => {
                const rawChMembers = Array.isArray(ch.members) ? ch.members : [];
                const mergedMemberIds =
                  ch.type === 'PRIVATE'
                    ? Array.from(
                        new Set([
                          ...(cachedPrivateMap[ch.id] || []),
                          ...rawChMembers.map((m: any) => m.userId || m.user?.id).filter(Boolean),
                        ])
                      )
                    : [];
                return {
                  id: ch.id,
                  teamId: ch.teamId || detail.id,
                  name: ch.name,
                  displayName: ch.displayName || ch.name,
                  description: ch.description || '',
                  type: ch.type === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
                  isAnnouncementOnly: Boolean(ch.isAnnouncementOnly),
                  isGeneral: Boolean(ch.isAnnouncementOnly) || ch.name === 'general',
                  assignmentGroupId: ch.assignmentGroupId || undefined,
                  members: rawChMembers,
                  memberIds: mergedMemberIds,
                };
              })
            : [];

          const mappedMembers = Array.isArray(detail.members)
            ? detail.members.map((m: any) => ({
                id: m.id,
                userId: m.userId,
                role: (m.role === 'OWNER' ? 'OWNER' : 'MEMBER') as 'OWNER' | 'MEMBER',
                fullName: m.user?.profile?.fullName || m.user?.email || 'Thành viên',
                avatarUrl: m.user?.profile?.avatarUrl,
                email: m.user?.email,
                presence: m.user?.presenceStatus || 'OFFLINE',
                joinedAt: m.joinedAt,
                user: m.user,
              }))
            : [];

          return {
            ...teamItem,
            name: detail.name || teamItem.name,
            description: detail.description ?? teamItem.description,
            ownerId: detail.ownerId || detail.owner?.id || teamItem.ownerId,
            classId: detail.classId || teamItem.classId,
            homeroomClassId: detail.homeroomClassId || teamItem.homeroomClassId,
            channels: mappedChannels,
            channelsCount: mappedChannels.length,
            members: mappedMembers.length > 0 ? mappedMembers : teamItem.members,
            membersCount:
              mappedMembers.length > 0 ? mappedMembers.length : teamItem.membersCount,
          };
        }
        return teamItem;
      });
    }

    setTeams(mappedList);

    if (mappedList.length > 0) {
      const sortedInitial = [...mappedList].sort(
        (a, b) =>
          (mergedActivityMap[b.id] || fallbackTimestamps[b.id] || 0) -
          (mergedActivityMap[a.id] || fallbackTimestamps[a.id] || 0)
      );
      const targetTeam =
        sortedInitial.find((t) => t.id === selectedTeamId) || sortedInitial[0];
      setSelectedTeamId(targetTeam.id);

      const channels = targetTeam.channels || [];
      if (channels.length > 0) {
        const generalChan = channels.find((c) => c.name === 'general' || c.isGeneral);
        const chosenChanId =
          selectedChannelId && channels.some((c) => c.id === selectedChannelId)
            ? selectedChannelId
            : generalChan?.id || channels[0].id;
        setSelectedChannelId(chosenChanId);
        clearChannelUnread(chosenChanId);
      }
    } else {
      setSelectedTeamId('');
      setSelectedChannelId('');
    }

    setLoadingTeams(false);
    return mappedList;
  };

  const loadWorkspaceResources = async () => {
    const dirMap = new Map<string, DirectoryUser>();

    try {
      const clsRes = await academicService.getClasses();
      if (Array.isArray(clsRes.data)) {
        const myStudentProfileId = String(currentUser?.student?.id || '');
        // Chỉ đưa vào danh bạ/workspace các lớp thuộc phạm vi của người dùng.
        const scopedClasses = isAdmin
          ? clsRes.data
          : isTeacher
          ? clsRes.data.filter(
              (cls: Class) =>
                cls.teacher?.user?.id === currentUserId ||
                (currentTeacherId && (cls.teacher?.id === currentTeacherId || cls.teacherId === currentTeacherId))
            )
          : clsRes.data.filter(
              (cls: Class) =>
                Array.isArray(cls.students) &&
                cls.students.some(
                  (st: any) =>
                    st?.student?.userId === currentUserId ||
                    (myStudentProfileId && (st?.studentId === myStudentProfileId || st?.student?.id === myStudentProfileId))
                )
            );
        setErpClasses(scopedClasses);
        if (scopedClasses.length > 0) {
          setSelectedClassId((prev) => prev || scopedClasses[0].id);
        }
        scopedClasses.forEach((cls) => {
          if (cls.teacher?.user) {
            const u = cls.teacher.user;
            dirMap.set(u.id, {
              id: u.id,
              fullName: u.profile?.fullName || 'Giảng viên',
              email: u.email,
              avatarUrl: u.profile?.avatarUrl,
              role: 'TEACHER',
              teacherCode: cls.teacher.teacherCode,
              teacherProfileId: cls.teacher.id,
              presence: presenceMap[u.id] || 'OFFLINE',
            });
          }
          if (Array.isArray(cls.students)) {
            cls.students.forEach((stWrapper) => {
              const su = stWrapper.student?.user;
              if (su) {
                dirMap.set(su.id, {
                  id: su.id,
                  fullName: su.profile?.fullName || 'Sinh viên',
                  email: su.email,
                  avatarUrl: su.profile?.avatarUrl,
                  role: 'STUDENT',
                  studentCode: stWrapper.student?.studentCode,
                  studentProfileId: stWrapper.student?.id,
                  presence: presenceMap[su.id] || 'OFFLINE',
                });
              }
            });
          }
        });
      }
    } catch {
      // ignore
    }

    try {
      const hrRes = await academicService.getHomerooms();
      if (Array.isArray(hrRes.data)) {
        setErpHomerooms(hrRes.data);
        if (hrRes.data.length > 0) {
          setSelectedHomeroomId((prev) => prev || hrRes.data[0].id);
        }
        hrRes.data.forEach((hr) => {
          if (hr.advisor?.user) {
            const au = hr.advisor.user;
            dirMap.set(au.id, {
              id: au.id,
              fullName: au.profile?.fullName || 'Cố vấn học tập',
              email: au.email,
              avatarUrl: au.profile?.avatarUrl,
              role: 'TEACHER',
              teacherCode: hr.advisor.teacherCode,
              teacherProfileId: hr.advisor.id,
              presence: presenceMap[au.id] || 'OFFLINE',
            });
          }
        });
      }
    } catch {
      // ignore
    }

    if (isAdmin) {
      try {
        const stRes = await studentService.getStudents({ limit: 200 });
        if (Array.isArray(stRes.data?.data)) {
          stRes.data.data.forEach((st: any) => {
            const uid = st.userId || st.user?.id || st.id;
            if (uid && !dirMap.has(uid)) {
              dirMap.set(uid, {
                id: uid,
                fullName: st.user?.profile?.fullName || st.fullName || 'Sinh viên',
                email: st.user?.email || st.email,
                avatarUrl: st.user?.profile?.avatarUrl,
                role: 'STUDENT',
                studentCode: st.studentCode,
                studentProfileId: st.id,
                presence: presenceMap[uid] || 'OFFLINE',
              });
            }
          });
        }
      } catch {
        // ignore
      }
    }

    setDirectoryUsers(Array.from(dirMap.values()));
  };

  useEffect(() => {
    const initData = async () => {
      try {
        const meRes = await userService.getMe();
        if (meRes.data) {
          setCurrentUser(meRes.data);
        }
      } catch {
        // fallback to prop
      }

      loadWorkspaceResources();
      await fetchMyTeams();
    };

    initData();
  }, [user]);

  useEffect(() => {
    if (!isAdmin) return;
    fetchMyTeams(adminSupervisionMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminSupervisionMode]);

  // ============================================================
  // 2B. GLOBAL CHANNEL SOCKET SUBSCRIPTION & UNREAD / ACTIVITY SORTING
  // ============================================================
  // Tự động join tất cả các phòng kênh của mọi nhóm mà user là thành viên
  useEffect(() => {
    if (!teams || teams.length === 0) return;
    teams.forEach((teamItem) => {
      teamItem.channels?.forEach((ch) => {
        if (ch.id) {
          socketService.emit('join_channel', ch.id);
        }
      });
    });
  }, [teams, socketConnected]);

  // Hỗ trợ deep-link ?tab=teams&room=<roomCode> (link mời họp chia sẻ ra ngoài).
  const [searchParams] = useSearchParams();
  const roomFromUrl = searchParams.get('room') || '';
  const joinedFromUrlRef = useRef(false);
  useEffect(() => {
    if (!roomFromUrl || joinedFromUrlRef.current) return;
    joinedFromUrlRef.current = true;
    void handleStartInstantMeeting('Cuộc họp được chia sẻ', extractRoomCode(roomFromUrl));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomFromUrl]);

  // Xóa unread của kênh đang mở khi người dùng đang ở tab 'channels'
  useEffect(() => {
    if (activeView === 'channels' && selectedChannelId) {
      clearChannelUnread(selectedChannelId);
    }
  }, [activeView, selectedChannelId, clearChannelUnread]);

  // Lắng nghe tin nhắn mới trên toàn bộ các kênh để đẩy nhóm lên đầu & tăng badge chưa đọc
  useEffect(() => {
    const handleGlobalNewChannelMessage = (rawMsg: any) => {
      if (!rawMsg || rawMsg.__controlType) return;

      const incomingChannelId = String(rawMsg.channelId || '');
      if (!incomingChannelId) return;

      const senderId = String(rawMsg.senderId || rawMsg.sender?.id || '');
      const senderName =
        rawMsg.sender?.profile?.fullName ||
        rawMsg.senderName ||
        rawMsg.sender?.fullName ||
        rawMsg.sender?.username ||
        rawMsg.sender?.email ||
        'Thành viên';

      // Tìm nhóm và kênh chứa tin nhắn này
      let ownerTeam: TeamData | undefined;
      let targetChannel: TeamChannel | undefined;
      for (const t of teams) {
        const foundChan = t.channels?.find((c) => c.id === incomingChannelId);
        if (foundChan) {
          ownerTeam = t;
          targetChannel = foundChan;
          break;
        }
      }

      if (ownerTeam) {
        // 1. Đẩy nhóm lớp học này lên đầu danh sách Sidebar ngay lập tức
        bumpTeamActivity(ownerTeam.id, Date.now());
      }

      // Bỏ qua thông báo unread nếu chính user hiện tại là người gửi
      if (senderId && senderId === currentUserId) {
        return;
      }

      // 2. Nếu người dùng không đang mở trực tiếp kênh này -> tăng unread & hiện Toast
      const isViewingThisChannel =
        activeView === 'channels' && selectedChannelId === incomingChannelId;

      if (!isViewingThisChannel) {
        setUnreadByChannel((prev) => {
          const next = {
            ...prev,
            [incomingChannelId]: (prev[incomingChannelId] || 0) + 1,
          };
          try {
            localStorage.setItem(unreadStorageKey, JSON.stringify(next));
          } catch {}
          return next;
        });

        const now = Date.now();
        if (now - lastToastTimeRef.current >= 2500) {
          lastToastTimeRef.current = now;
          const chanLabel = targetChannel?.displayName || targetChannel?.name || 'kênh';
          const teamLabel = ownerTeam?.name ? ` (${ownerTeam.name})` : '';
          showTeamsToast(
            'info',
            `Tin nhắn mới từ ${senderName} trong #${chanLabel}${teamLabel}`
          );
        }
      }
    };

    socketService.on('new_channel_message', handleGlobalNewChannelMessage);
    return () => {
      socketService.off('new_channel_message', handleGlobalNewChannelMessage);
    };
  }, [teams, currentUserId, activeView, selectedChannelId, bumpTeamActivity, unreadStorageKey]);

  // Danh sách nhóm đã sắp xếp giảm dần theo thời gian hoạt động gần nhất
  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => {
      const timeA = teamActivityMap[a.id] || 0;
      const timeB = teamActivityMap[b.id] || 0;
      return timeB - timeA;
    });
  }, [teams, teamActivityMap]);

  // ============================================================
  // 3. ACTION HANDLERS
  // ============================================================
  const handleSelectChannel = (teamId: string, channelId: string) => {
    setSelectedTeamId(teamId);
    setSelectedChannelId(channelId);
    clearChannelUnread(channelId);
  };

  const handleSelectTeam = async (teamId: string) => {
    if (selectedTeamId === teamId) return;
    setSelectedTeamId(teamId);
    const target = teams.find((t) => t.id === teamId);
    if (target?.channels && target.channels.length > 0) {
      const generalChan = target.channels.find((c) => c.name === 'general' || c.isGeneral);
      const nextChanId = generalChan?.id || target.channels[0].id;
      setSelectedChannelId(nextChanId);
      clearChannelUnread(nextChanId);
    } else {
      await fetchTeamDetail(teamId);
    }
  };

  const handleStartInstantMeeting = async (title?: string, customRoomCode?: string) => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const defaultTitle =
      title ||
      (activeChannel
        ? `Họp: ${activeChannel.displayName || activeChannel.name}`
        : 'Họp Trực Tuyến Nhanh');

    // Trường hợp tham gia phòng họp có sẵn UUID (VD: bấm Tham gia trên thẻ cuộc họp trong kênh)
    if (customRoomCode && UUID_REGEX.test(customRoomCode)) {
      try {
        const detailRes = await teamsService.getMeetingDetail(customRoomCode);
        const detail = detailRes.data?.data;
        if (detail?.status === 'ENDED') {
          showTeamsToast('warning', 'Buổi họp này đã kết thúc và không thể tham gia lại.');
          return;
        }
        setActiveMeeting({
          id: detail?.id || customRoomCode,
          title: detail?.title || defaultTitle,
          startTime: detail?.startTime || new Date().toISOString(),
          endTime: detail?.endTime || new Date(Date.now() + 7200000).toISOString(),
          roomCode: detail?.id || customRoomCode,
          status: detail?.status || 'LIVE',
          isLive: true,
          hostId: detail?.hostId,
          hostName:
            detail?.host?.profile?.fullName ||
            detail?.host?.email ||
            'Chủ tọa',
          passcode: detail?.passcode || undefined,
        });
        return;
      } catch (err: any) {
        showTeamsToast(
          'error',
          err?.response?.data?.message || 'Không thể truy cập cuộc họp này (không tồn tại hoặc bạn không có quyền).'
        );
        return;
      }
    }

    // Trường hợp tạo cuộc họp mới: chỉ Giảng viên / Quản trị viên được phép tạo phòng thật trên BE
    if (!isFacultyOrAdmin) {
      showTeamsToast('warning', 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền tạo phòng họp mới.');
      return;
    }

    try {
      const targetChannel =
        activeChannel ||
        activeTeam?.channels?.find((c) => c.name === 'general' || c.isGeneral) ||
        activeTeam?.channels?.[0];
      const now = new Date();
      const end = new Date(now.getTime() + 7200000);
      const res = await teamsService.scheduleMeeting({
        title: defaultTitle,
        teamId: activeTeam?.id,
        channelId: targetChannel?.id,
        startTime: now.toISOString(),
        endTime: end.toISOString(),
      });
      const created = res.data?.data;
      if (!created?.id) {
        showTeamsToast('error', 'Không thể khởi tạo phòng họp trên máy chủ.');
        return;
      }
      setActiveMeeting({
        id: created.id,
        title: created.title || defaultTitle,
        startTime: created.startTime || now.toISOString(),
        endTime: created.endTime || end.toISOString(),
        roomCode: created.id,
        status: 'LIVE',
        isLive: true,
        hostId: created.hostId || currentUserId,
        hostName: currentUser?.fullName || currentUser?.profile?.fullName || 'Chủ tọa',
      });
    } catch (err: any) {
      showTeamsToast(
        'error',
        err.response?.data?.message || err.message || 'Không thể khởi tạo cuộc họp trực tuyến.'
      );
    }
  };

  const handleDeleteTeam = async (teamId: string, teamName: string) => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn nhóm "${teamName}" và toàn bộ kênh bên trong?`)) {
      return;
    }
    try {
      await teamsService.deleteTeam(teamId);
      showTeamsToast('success', `Đã xóa nhóm "${teamName}".`);
      if (selectedTeamId === teamId) {
        setSelectedTeamId('');
        setSelectedChannelId('');
      }
      await fetchMyTeams();
    } catch (err: any) {
      showTeamsToast('error', getApiErrorMessage(err, 'Không thể xóa nhóm Teams.'));
    }
  };

  const handleDeleteChannel = async (teamId: string, channelId: string, channelName: string) => {
    if (!window.confirm(`Xác nhận xóa kênh "#${channelName}"?`)) return;
    try {
      await teamsService.deleteChannel(channelId);
      showTeamsToast('success', `Đã xóa kênh "#${channelName}".`);
      if (selectedChannelId === channelId) {
        setSelectedChannelId('');
      }
      await fetchTeamDetail(teamId);
    } catch (err: any) {
      showTeamsToast('error', getApiErrorMessage(err, 'Không thể xóa kênh.'));
    }
  };

  const openChannelMembersModal = async (teamId: string, channel: TeamChannel) => {
    setManageMembersChannel({ teamId, channel });
    setLoadingChannelMembers(true);
    setChannelMembers([]);
    try {
      const res = await teamsService.getChannelMembers(channel.id);
      const raw = res?.data?.data ?? res?.data;
      setChannelMembers(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      showTeamsToast('error', getApiErrorMessage(err, 'Không thể tải danh sách thành viên kênh.'));
    } finally {
      setLoadingChannelMembers(false);
    }
  };

  const handleAddChannelMember = async (userId: string) => {
    if (!manageMembersChannel) return;
    setMemberActionUserId(userId);
    try {
      await teamsService.addChannelMember(manageMembersChannel.channel.id, userId);
      const res = await teamsService.getChannelMembers(manageMembersChannel.channel.id);
      const raw = res?.data?.data ?? res?.data;
      setChannelMembers(Array.isArray(raw) ? raw : []);
      showTeamsToast('success', 'Đã thêm thành viên vào kênh.');
      await fetchTeamDetail(manageMembersChannel.teamId);
    } catch (err: any) {
      showTeamsToast('error', getApiErrorMessage(err, 'Không thể thêm thành viên vào kênh.'));
    } finally {
      setMemberActionUserId(null);
    }
  };

  const handleRemoveChannelMember = async (userId: string) => {
    if (!manageMembersChannel) return;
    setMemberActionUserId(userId);
    try {
      await teamsService.removeChannelMember(manageMembersChannel.channel.id, userId);
      const res = await teamsService.getChannelMembers(manageMembersChannel.channel.id);
      const raw = res?.data?.data ?? res?.data;
      setChannelMembers(Array.isArray(raw) ? raw : []);
      showTeamsToast('success', 'Đã xóa thành viên khỏi kênh.');
      await fetchTeamDetail(manageMembersChannel.teamId);
    } catch (err: any) {
      showTeamsToast('error', getApiErrorMessage(err, 'Không thể xóa thành viên khỏi kênh.'));
    } finally {
      setMemberActionUserId(null);
    }
  };

  const handleCreateTeamFromClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateTeamError(null);
    setCreateTeamSuccessMsg(null);

    const payload =
      syncType === 'CLASS'
        ? { classId: selectedClassId }
        : { homeroomClassId: selectedHomeroomId };

    if (syncType === 'CLASS' && !selectedClassId) {
      setCreateTeamError('Vui lòng chọn Lớp học phần cần tạo nhóm.');
      return;
    }
    if (syncType === 'HOMEROOM' && !selectedHomeroomId) {
      setCreateTeamError('Vui lòng chọn Lớp sinh hoạt cần tạo nhóm.');
      return;
    }

    setCreatingTeamFromClass(true);
    try {
      const res = await teamsService.syncTeamFromErp(payload);
      const createdTeam = res.data?.data;

      // Làm mới danh sách nhóm từ GET /api/v1/teams/my
      const updatedMyTeams = await fetchMyTeams();

      const isMember = updatedMyTeams.some((t) => t.id === createdTeam?.id);

      if (createdTeam?.id) {
        bumpTeamActivity(createdTeam.id, Date.now());
      }

      if (isMember && createdTeam?.id) {
        setSelectedTeamId(createdTeam.id);
        await fetchTeamDetail(createdTeam.id, updatedMyTeams);
        setCreateTeamSuccessMsg('Đã tạo nhóm lớp học thành công!');
        setTimeout(() => {
          setShowCreateFromClassModal(false);
          setCreateTeamSuccessMsg(null);
        }, 800);
      } else {
        // ADMIN không nằm trong danh sách thành viên của lớp này: KHÔNG gọi fetchTeamDetail
        setCreateTeamSuccessMsg(
          'Đã tạo nhóm lớp học thành công! Giảng viên phụ trách và sinh viên của lớp đã được thêm vào nhóm.'
        );
      }
    } catch (err: any) {
      setCreateTeamError(
        err.response?.data?.message ||
          err.message ||
          'Không thể tạo nhóm từ lớp học này.'
      );
    } finally {
      setCreatingTeamFromClass(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFacultyOrAdmin) {
      showTeamsToast('warning', 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền tạo kênh.');
      return;
    }
    if (!newChannelDisplayName.trim() || !selectedTeamId) return;

    if (newChannelType === 'PRIVATE' && selectedChannelMemberIds.length === 0) {
      showTeamsToast('warning', 'Vui lòng chọn ít nhất 1 sinh viên cho kênh riêng tư.');
      return;
    }

    const cleanName = newChannelName.trim()
      ? newChannelName.trim().toLowerCase().replace(/\s+/g, '-')
      : newChannelDisplayName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `channel-${Date.now()}`;

    setCreatingChannel(true);
    setCreateChannelError(null);

    try {
      const res = await teamsService.createChannel(selectedTeamId, {
        name: cleanName,
        displayName: newChannelDisplayName.trim(),
        description: newChannelDesc.trim() || undefined,
        type: newChannelType,
        ...(newChannelType === 'PRIVATE' ? { memberIds: selectedChannelMemberIds } : {}),
      });

      const created = res.data?.data;
      bumpTeamActivity(selectedTeamId, Date.now());
      await fetchTeamDetail(selectedTeamId);

      // Bảo toàn toàn bộ danh sách thành viên kênh vừa tạo từ response createChannel
      if (created?.id) {
        const createdMembers = Array.isArray(created.members) ? created.members : [];
        const createdMemberIds = Array.from(
          new Set([
            ...selectedChannelMemberIds,
            ...createdMembers.map((m: any) => m.userId || m.user?.id).filter(Boolean),
          ])
        );
        if (newChannelType === 'PRIVATE' && createdMemberIds.length > 0) {
          try {
            const cache = JSON.parse(
              localStorage.getItem(privateChannelStorageKey) || '{}'
            );
            cache[created.id] = createdMemberIds;
            localStorage.setItem(privateChannelStorageKey, JSON.stringify(cache));
          } catch {}
        }
        setTeams((prev) =>
          prev.map((t) =>
            t.id === selectedTeamId
              ? {
                  ...t,
                  channels: (t.channels || []).map((c) =>
                    c.id === created.id
                      ? {
                          ...c,
                          members: createdMembers.length > 0 ? createdMembers : c.members,
                          memberIds: createdMemberIds,
                        }
                      : c
                  ),
                }
              : t
          )
        );
        setSelectedChannelId(created.id);
        clearChannelUnread(created.id);
      }

      setNewChannelName('');
      setNewChannelDisplayName('');
      setNewChannelDesc('');
      setNewChannelType('PUBLIC');
      setSelectedChannelMemberIds([]);
      setMemberSearchQuery('');
      setShowCreateChannelModal(false);
      showTeamsToast('success', 'Đã tạo kênh mới thành công!');
    } catch (err: any) {
      setCreateChannelError(
        err.response?.data?.message || err.message || 'Không thể tạo kênh mới.'
      );
    } finally {
      setCreatingChannel(false);
    }
  };

  const canUserCreateChannel = (team: TeamData) => {
    if (!currentUser?.id) return false;
    if (
      isStudent &&
      (team.type === 'CLASS' ||
        team.type === 'HOMEROOM' ||
        Boolean(team.classId) ||
        Boolean(team.homeroomClassId))
    ) {
      return false;
    }
    if (isAdmin || team.role === 'OWNER' || team.ownerId === currentUser.id) return true;
    if (team.members && team.members.some((m) => m.userId === currentUser.id)) {
      return true;
    }
    return false;
  };

  const roleFilteredErpClasses = useMemo(() => {
    if (isAdmin) return erpClasses;
    if (isTeacher) {
      const myTeacherId = currentUser?.teacher?.id;
      return erpClasses.filter(
        (c) =>
          c.teacher?.user?.id === currentUser?.id ||
          c.teacher?.userId === currentUser?.id ||
          (myTeacherId && (c.teacher?.id === myTeacherId || c.teacherId === myTeacherId)) ||
          c.teacherId === currentUser?.id
      );
    }
    const myStudentId = currentUser?.student?.id;
    return erpClasses.filter((c) =>
      c.students?.some(
        (st: any) =>
          st.student?.user?.id === currentUser?.id ||
          st.student?.userId === currentUser?.id ||
          (myStudentId && (st.studentId === myStudentId || st.id === myStudentId))
      )
    );
  }, [erpClasses, isAdmin, isTeacher, currentUser]);

  const activeTeam = teams.find((t) => t.id === selectedTeamId);
  const activeChannel =
    activeTeam?.channels?.find((c) => c.id === selectedChannelId) ||
    activeTeam?.channels?.[0];

  // Chuẩn hóa & sắp xếp danh sách thành viên của nhóm đang chọn (OWNER/Giảng viên lên đầu -> Sinh viên A-Z)
  const activeTeamMembers = useMemo(() => {
    const rawMembers = activeTeam?.members || [];
    const enriched = rawMembers.map((m) => {
      const dirUser = directoryUsers.find((d) => d.id === m.userId);
      const livePresence =
        presenceMap[m.userId] ||
        m.presence ||
        (m.user?.presenceStatus as PresenceStatus) ||
        dirUser?.presence ||
        'OFFLINE';
      return {
        ...m,
        fullName: m.fullName || m.user?.profile?.fullName || dirUser?.fullName || m.email || 'Thành viên',
        email: m.email || m.user?.email || dirUser?.email,
        avatarUrl: m.avatarUrl || m.user?.profile?.avatarUrl || dirUser?.avatarUrl,
        studentCode: m.studentCode || dirUser?.studentCode,
        teacherCode: m.teacherCode || dirUser?.teacherCode,
        presence: livePresence,
      };
    });

    return enriched.sort((a, b) => {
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
      return (a.fullName || '').localeCompare(b.fullName || '', 'vi');
    });
  }, [activeTeam?.members, directoryUsers, presenceMap]);

  // Danh sách sinh viên có thể chọn vào kênh riêng tư (loại bỏ OWNER/Giảng viên, ownerId của nhóm và currentUser)
  const selectablePrivateChannelStudents = useMemo(() => {
    const teamOwnerId = String(activeTeam?.ownerId || '');
    return activeTeamMembers.filter((m) => {
      const uid = String(m.user?.id || m.userId || '');
      if (!uid) return false;
      if (uid === currentUserId) return false;
      if (teamOwnerId && uid === teamOwnerId) return false;
      const isOwnerOrTeacher =
        m.role === 'OWNER' ||
        m.user?.role === 'TEACHER' ||
        m.user?.role === 'ADMIN' ||
        Boolean(m.teacherCode);
      return !isOwnerOrTeacher;
    });
  }, [activeTeamMembers, activeTeam?.ownerId, currentUserId]);

  const filteredPrivateChannelStudents = useMemo(() => {
    const q = memberSearchQuery.trim().toLowerCase();
    if (!q) return selectablePrivateChannelStudents;
    return selectablePrivateChannelStudents.filter((m) => {
      const fullName = (m.fullName || m.user?.profile?.fullName || '').toLowerCase();
      const email = (m.email || m.user?.email || '').toLowerCase();
      const studentCode = (m.studentCode || '').toLowerCase();
      return fullName.includes(q) || email.includes(q) || studentCode.includes(q);
    });
  }, [selectablePrivateChannelStudents, memberSearchQuery]);

  const togglePrivateChannelMember = (uid: string) => {
    setSelectedChannelMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  return (
    <div className="w-full h-[calc(100vh-5.5rem)] flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden text-slate-800">
      <TeamsToastContainer />

      {/* ============================================================ */}
      {/* TOP HEADER */}
      {/* ============================================================ */}
      <header className="h-13 bg-[#464775] text-white px-5 flex items-center justify-between shrink-0 shadow-sm z-10">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#5B5FC7] to-[#464775] font-black text-white text-base shadow-sm ring-1 ring-white/20">
              T
            </div>
            <div className="hidden sm:block">
              <span className="font-bold text-sm tracking-wide block leading-tight text-white">
                PreSkool MS Teams
              </span>
              <span className="text-[10px] text-white/70 block font-normal">
                Không gian học tập & làm việc nhóm
              </span>
            </div>
          </div>

          {/* Mode switch (5 Views) */}
          <div className="flex items-center gap-1 bg-black/20 p-1 rounded-xl backdrop-blur-sm border border-white/10 overflow-x-auto">
            <button
              onClick={() => setActiveView('channels')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeView === 'channels'
                  ? 'bg-white text-[#464775] shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              <span>Nhóm & Kênh</span>
            </button>
            <button
              onClick={() => setActiveView('direct')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeView === 'direct'
                  ? 'bg-white text-[#464775] shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Trò Chuyện 1-1</span>
            </button>
            <button
              onClick={() => setActiveView('meetings')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeView === 'meetings'
                  ? 'bg-white text-[#464775] shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span>Phòng Họp</span>
            </button>
            <button
              onClick={() => setActiveView('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeView === 'calendar'
                  ? 'bg-white text-[#464775] shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Lịch & Hẹn</span>
            </button>
            <button
              onClick={() => setActiveView('activity')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeView === 'activity'
                  ? 'bg-white text-[#464775] shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Hoạt Động</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {socketConnected ? (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <Wifi className="h-3 w-3 text-emerald-400" />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="hidden md:inline">Thời gian thực</span>
            </span>
          ) : (
            <button
              onClick={handleManualReconnect}
              className="flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-400/30 px-3 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/30 transition cursor-pointer"
              title="Bấm để thử kết nối lại Socket.IO"
            >
              <WifiOff className="h-3 w-3 text-rose-400" />
              <span>Mất kết nối (Thử lại)</span>
            </button>
          )}

          <div className="relative">
            <select
              value={presence}
              onChange={(e) => handlePresenceChange(e.target.value as PresenceStatus)}
              className="appearance-none rounded-xl bg-white/15 hover:bg-white/20 border border-white/10 px-3 py-1.5 pr-8 text-xs font-medium text-white outline-none transition cursor-pointer"
            >
              <option value="ONLINE" className="text-gray-900">🟢 Trực tuyến</option>
              <option value="BUSY" className="text-gray-900">🔴 Bận</option>
              <option value="IN_A_CALL" className="text-gray-900">📞 Trong cuộc gọi</option>
              <option value="AWAY" className="text-gray-900">🟡 Vắng mặt</option>
              <option value="OFFLINE" className="text-gray-900">⚪ Ngoại tuyến</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/70" />
          </div>
        </div>
      </header>

      {/* ============================================================ */}
      {/* CHANNELS VIEW (2-COLUMN LAYOUT) */}
      {/* ============================================================ */}
      {activeView === 'channels' && (
        <div className="flex-1 flex overflow-hidden">
          {/* Cột trái: Sidebar (w-72, bg-[#F8F9FA]) */}
          <aside className="w-72 bg-[#F8F9FA] border-r border-slate-200/80 flex flex-col shrink-0 overflow-hidden">
            <div className="p-3.5 border-b border-slate-200/80 space-y-2 bg-white/80">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-slate-700 uppercase tracking-wider">
                  {isAdmin && adminSupervisionMode ? 'Giám sát toàn trường' : 'Nhóm của bạn'}
                </span>
                {isFacultyOrAdmin && (
                  <button
                    onClick={() => {
                      setCreateTeamError(null);
                      setCreateTeamSuccessMsg(null);
                      setShowCreateFromClassModal(true);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[#5B5FC7] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#464775] transition shadow-xs cursor-pointer"
                    title="Tạo nhóm Teams từ Lớp học"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tạo nhóm</span>
                  </button>
                )}
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminSupervisionMode((prev) => !prev)}
                  className={`w-full flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                    adminSupervisionMode
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>{adminSupervisionMode ? 'Đang bật: Giám Sát Toàn Trường' : 'Giám Sát Toàn Trường'}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {loadingTeams && teams.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-slate-400 text-xs space-y-2">
                  <RefreshCw className="h-5 w-5 animate-spin text-[#5B5FC7]" />
                  <p>Đang tải nhóm...</p>
                </div>
              ) : teamsLoadError && teams.length === 0 ? (
                <div className="m-2 rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-center text-xs text-rose-800 space-y-2.5">
                  <AlertCircle className="h-7 w-7 mx-auto text-rose-500" />
                  <div>
                    <p className="font-bold text-rose-900">Lỗi tải danh sách nhóm</p>
                    <p className="text-[11px] text-rose-700 mt-1 leading-relaxed">
                      {teamsLoadError}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchMyTeams()}
                    disabled={loadingTeams}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer shadow-2xs"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingTeams ? 'animate-spin' : ''}`} />
                    <span>Thử lại</span>
                  </button>
                </div>
              ) : teams.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  <Users className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-600">Chưa có nhóm nào</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isFacultyOrAdmin
                      ? 'Bấm "Tạo nhóm" ở trên để bắt đầu.'
                      : 'Vui lòng chờ Giảng viên tạo nhóm cho lớp của bạn.'}
                  </p>
                </div>
              ) : (
                sortedTeams.map((t) => {
                  const isSelected = t.id === selectedTeamId;
                  const teamUnread = (t.channels || []).reduce(
                    (sum, ch) => sum + (unreadByChannel[ch.id] || 0),
                    0
                  );
                  const badgeInfo = getTeamBadgeInfo(t);
                  return (
                    <div
                      key={t.id}
                      className={`rounded-xl overflow-hidden transition border ${
                        isSelected
                          ? 'bg-white border-[#5B5FC7]/30 shadow-sm'
                          : teamUnread > 0
                          ? 'bg-white border-[#5B5FC7]/40 shadow-xs'
                          : 'bg-white/70 hover:bg-white border-slate-200/70 shadow-2xs'
                      }`}
                    >
                      <div className="flex items-center pr-1.5">
                      <button
                        onClick={() => handleSelectTeam(t.id)}
                        className={`flex-1 min-w-0 text-left p-2.5 flex items-start gap-2.5 transition cursor-pointer ${
                          isSelected ? 'bg-[#5B5FC7]/5' : ''
                        }`}
                      >
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-lg font-bold text-xs shrink-0 shadow-xs bg-gradient-to-br ${badgeInfo.gradient} text-white ${
                            isSelected || teamUnread > 0 ? 'ring-2 ring-[#5B5FC7]/25' : 'opacity-90'
                          }`}
                        >
                          {badgeInfo.initials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5">
                            <p
                              className={`text-xs truncate ${
                                isSelected || teamUnread > 0
                                  ? 'font-bold text-[#464775]'
                                  : 'font-semibold text-slate-800'
                              }`}
                            >
                              {t.name}
                            </p>
                            {teamUnread > 0 && (
                              <span
                                className="ml-auto shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-2xs"
                                title={`${teamUnread} tin nhắn mới chưa đọc`}
                              >
                                {teamUnread > 99 ? '99+' : teamUnread}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500 truncate mt-0.5">
                            {t.channelsCount || t.channels?.length || 0} kênh •{' '}
                            {t.membersCount || t.members?.length || 1} thành viên
                          </p>
                        </div>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTeam(t.id, t.name);
                          }}
                          title="Xóa nhóm Teams (Admin)"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      </div>

                      {isSelected && (
                        <div className="border-t border-slate-100 bg-slate-50/50 p-1.5 space-y-0.5">
                          {loadingDetail && (!t.channels || t.channels.length === 0) ? (
                            <div className="flex items-center gap-2 p-2 text-[11px] text-slate-400">
                              <RefreshCw className="h-3 w-3 animate-spin text-[#5B5FC7]" />
                              <span>Đang tải kênh...</span>
                            </div>
                          ) : (
                            <>
                              {t.channels?.map((chan) => {
                                const isChanActive = chan.id === selectedChannelId;
                                const unreadCount = unreadByChannel[chan.id] || 0;
                                const isGeneralChan = chan.name === 'general' || chan.isGeneral;
                                return (
                                  <div key={chan.id} className="group flex items-center gap-1">
                                    <button
                                      onClick={() => handleSelectChannel(t.id, chan.id)}
                                      className={`flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                        isChanActive
                                          ? 'bg-[#E8EBFA] text-[#5B5FC7] font-semibold border-l-[3px] border-[#5B5FC7] pl-3 rounded-r-lg'
                                          : unreadCount > 0
                                          ? 'bg-indigo-50/60 font-bold text-slate-900 hover:bg-indigo-50'
                                          : 'text-slate-700 hover:bg-slate-200/60'
                                      }`}
                                    >
                                      {chan.type === 'PRIVATE' ? (
                                        <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                                      ) : chan.isGeneral || chan.isAnnouncementOnly ? (
                                        <span className="text-xs shrink-0">📢</span>
                                      ) : (
                                        <Hash
                                          className={`h-3.5 w-3.5 shrink-0 ${
                                            unreadCount > 0 ? 'text-[#5B5FC7]' : 'text-slate-400'
                                          }`}
                                        />
                                      )}
                                      <span
                                        className={`truncate ${
                                          unreadCount > 0 && !isChanActive
                                            ? 'font-bold text-slate-900'
                                            : ''
                                        }`}
                                      >
                                        {chan.displayName || chan.name}
                                      </span>
                                      {unreadCount > 0 && (
                                        <span className="ml-auto shrink-0 rounded-full bg-[#5B5FC7] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                                          {unreadCount > 99 ? '99+' : unreadCount}
                                        </span>
                                      )}
                                    </button>
                                    {chan.type === 'PRIVATE' && isFacultyOrAdmin && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openChannelMembersModal(t.id, chan);
                                        }}
                                        title="Quản lý thành viên kênh riêng tư"
                                        className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                                      >
                                        <UserPlus className="h-3 w-3" />
                                      </button>
                                    )}
                                    {!isGeneralChan && (isAdmin || t.role === 'OWNER') && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteChannel(
                                            t.id,
                                            chan.id,
                                            chan.displayName || chan.name
                                          );
                                        }}
                                        title="Xóa kênh"
                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}

                              {canUserCreateChannel(t) && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCreateChannelError(null);
                                    setSelectedTeamId(t.id);
                                    setSelectedChannelMemberIds([]);
                                    setMemberSearchQuery('');
                                    setNewChannelType('PUBLIC');
                                    setShowCreateChannelModal(true);
                                  }}
                                  className="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-[11px] font-semibold text-[#5B5FC7] hover:bg-[#E8EBFA]/50 rounded-lg transition cursor-pointer mt-1"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>Tạo kênh</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Cột phải: Main Area (flex-1) */}
          <main className="flex-1 flex flex-col bg-white overflow-hidden">
            {(loadingTeams || loadingDetail) && !activeChannel ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-500 text-xs space-y-3">
                <RefreshCw className="h-8 w-8 text-[#464775] animate-spin" />
                <p className="font-semibold text-gray-600">
                  Đang tải không gian nhóm và kênh...
                </p>
              </div>
            ) : activeTeam && activeChannel ? (
              <TeamsChannelChat
                team={activeTeam}
                channel={activeChannel}
                user={currentUser}
                members={activeTeamMembers}
                onChannelActivity={(tId) => bumpTeamActivity(tId, Date.now())}
                onStartMeeting={(roomCode, title) =>
                  handleStartInstantMeeting(
                    title || `Họp Kênh: #${activeChannel?.name || 'general'}`,
                    roomCode
                  )
                }
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs space-y-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                  <Users className="h-8 w-8" />
                </div>
                {isAdmin ? (
                  <div className="max-w-md space-y-2">
                    <p className="font-bold text-gray-800 text-sm">Chào mừng Quản trị viên</p>
                    <p className="text-gray-500 leading-relaxed">
                      Bạn đang đăng nhập với vai trò Quản trị viên (ADMIN). Hiện tại danh sách nhóm của bạn chưa có nhóm nào mà bạn là thành viên. Bạn có thể bấm nút bên dưới để tạo nhóm lớp học từ Lớp học phần hoặc Lớp sinh hoạt.
                    </p>
                    <button
                      onClick={() => {
                        setCreateTeamError(null);
                        setCreateTeamSuccessMsg(null);
                        setShowCreateFromClassModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B5FC7] px-4 py-2 font-bold text-white hover:bg-[#464775] transition shadow-xs cursor-pointer mt-2"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tạo nhóm từ Lớp học</span>
                    </button>
                  </div>
                ) : isTeacher ? (
                  <div className="max-w-md space-y-2">
                    <p className="font-bold text-gray-800 text-sm">Chưa có nhóm lớp học</p>
                    <p className="text-gray-500 leading-relaxed">
                      Bạn chưa có nhóm lớp học phần nào trên Teams. Vui lòng bấm tạo nhóm để tự động thêm sinh viên và thiết lập kênh học tập trực tuyến.
                    </p>
                    <button
                      onClick={() => {
                        setCreateTeamError(null);
                        setCreateTeamSuccessMsg(null);
                        setShowCreateFromClassModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B5FC7] px-4 py-2 font-bold text-white hover:bg-[#464775] transition shadow-xs cursor-pointer mt-2"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tạo nhóm từ Lớp học</span>
                    </button>
                  </div>
                ) : isStudent ? (
                  <div className="max-w-md space-y-2">
                    <p className="font-bold text-gray-800 text-sm">Chưa có nhóm lớp học</p>
                    <p className="text-gray-500 leading-relaxed">
                      Bạn chưa có nhóm lớp học phần nào được khởi tạo trên Teams. Vui lòng chờ Giảng viên tạo nhóm cho lớp học phần của bạn.
                    </p>
                  </div>
                ) : (
                  <div className="max-w-md space-y-2">
                    <p className="font-bold text-gray-800 text-sm">Chưa có nhóm lớp học</p>
                    <p className="text-gray-500 leading-relaxed">
                      Vui lòng chọn một nhóm và kênh để xem nội dung.
                    </p>
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      )}

      {/* ============================================================ */}
      {/* MEETINGS / DIRECT / CALENDAR / ACTIVITY VIEWS */}
      {/* ============================================================ */}
      {activeView === 'meetings' && (
        <div className="flex-1 flex overflow-hidden">
          <TeamsMeetingsHub
            user={currentUser}
            classes={accessibleMeetingClasses}
            directoryUsers={directoryUsers}
            presenceMap={presenceMap}
            onJoinMeeting={(meetingData) => setActiveMeeting(meetingData)}
          />
        </div>
      )}

      {activeView === 'direct' && (
        <div className="flex-1 flex overflow-hidden">
          <TeamsDirectChat
            user={currentUser}
            directoryUsers={directoryUsers}
            presenceMap={presenceMap}
            onStartVideoCall={(roomCode, meetingTitle) =>
              handleStartInstantMeeting(meetingTitle, roomCode)
            }
          />
        </div>
      )}

      {activeView === 'calendar' && (
        <div className="flex-1 flex overflow-hidden">
          <TeamsCalendarAppointments
            user={currentUser}
            directoryUsers={directoryUsers}
            classes={roleFilteredErpClasses}
            onJoinMeeting={(meetingTitle, meetingUrl) => {
              const roomCode = extractRoomCode(meetingUrl);
              handleStartInstantMeeting(
                meetingTitle || 'Cuộc họp từ Lịch Teams',
                roomCode || undefined
              );
            }}
          />
        </div>
      )}

      {activeView === 'activity' && (
        <div className="flex-1 flex overflow-hidden">
          <TeamsActivityFeed
            onNavigateToChannel={(channelId) => {
              const foundTeam = teams.find((tm) => tm.channels?.some((c) => c.id === channelId));
              if (foundTeam) {
                handleSelectChannel(foundTeam.id, channelId);
                setActiveView('channels');
              }
            }}
            onNavigateToMeeting={() => setActiveView('meetings')}
          />
        </div>
      )}

      {/* ============================================================ */}
      {/* FULLSCREEN MEETING ROOM OVERLAY */}
      {/* ============================================================ */}
      {activeMeeting && (
        <TeamsMeetingRoom
          meeting={activeMeeting}
          user={currentUser}
          teamOwnerId={activeTeam?.ownerId}
          directoryUsers={directoryUsers}
          onLeave={() => setActiveMeeting(null)}
        />
      )}

      {/* ============================================================ */}
      {/* MODAL: TẠO NHÓM TỪ LỚP HỌC */}
      {/* ============================================================ */}
      {showCreateFromClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-[#464775]" />
                <span>Tạo nhóm từ Lớp học</span>
              </h3>
              <button
                onClick={() => setShowCreateFromClassModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createTeamError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{createTeamError}</span>
              </div>
            )}

            {createTeamSuccessMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{createTeamSuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateTeamFromClass} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1.5">Loại Lớp Học</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncType('CLASS')}
                    className={`py-2 px-3 rounded-xl border text-center font-semibold transition cursor-pointer ${
                      syncType === 'CLASS'
                        ? 'border-[#464775] bg-violet-50 text-[#464775]'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Lớp Học Phần
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncType('HOMEROOM')}
                    className={`py-2 px-3 rounded-xl border text-center font-semibold transition cursor-pointer ${
                      syncType === 'HOMEROOM'
                        ? 'border-[#464775] bg-violet-50 text-[#464775]'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Lớp Sinh Hoạt
                  </button>
                </div>
              </div>

              {syncType === 'CLASS' ? (
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">
                    Chọn Lớp Học Phần *
                  </label>
                  {filteredClasses.length === 0 ? (
                    <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs italic">
                      Bạn chưa được phân công phụ trách lớp nào
                    </p>
                  ) : (
                    <select
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#5B5FC7]"
                      required
                    >
                      <option value="">-- Chọn lớp học phần --</option>
                      {filteredClasses.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.code} - {cls.course?.name || 'Học phần'}{' '}
                          {cls.teacher
                            ? `(GV: ${cls.teacher.user?.profile?.fullName || cls.teacher.name || 'Chưa gán'})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <div>
                  <label className="font-semibold text-gray-700 block mb-1">
                    Chọn Lớp Sinh Hoạt *
                  </label>
                  {filteredHomerooms.length === 0 ? (
                    <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs italic">
                      Bạn chưa được phân công phụ trách lớp nào
                    </p>
                  ) : (
                    <select
                      value={selectedHomeroomId}
                      onChange={(e) => setSelectedHomeroomId(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#5B5FC7]"
                      required
                    >
                      <option value="">-- Chọn lớp sinh hoạt --</option>
                      {filteredHomerooms.map((hr) => (
                        <option key={hr.id} value={hr.id}>
                          {hr.code} - {hr.name}{' '}
                          {hr.advisor
                            ? `(CVHT: ${hr.advisor.user?.profile?.fullName || 'Chưa gán'})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowCreateFromClassModal(false)}
                  className="rounded-xl border border-gray-200 px-4 py-2 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={
                    creatingTeamFromClass ||
                    (syncType === 'CLASS'
                      ? filteredClasses.length === 0 || !selectedClassId
                      : filteredHomerooms.length === 0 || !selectedHomeroomId)
                  }
                  className="rounded-xl bg-[#5B5FC7] px-4 py-2 font-bold text-white hover:bg-[#464775] disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  {creatingTeamFromClass ? 'Đang tạo...' : 'Tạo Nhóm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: TẠO KÊNH MỚI */}
      {/* ============================================================ */}
      {showCreateChannelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Hash className="h-4 w-4 text-[#464775]" />
                <span>Tạo Kênh Mới Trong Nhóm</span>
              </h3>
              <button
                onClick={() => setShowCreateChannelModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createChannelError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{createChannelError}</span>
              </div>
            )}

            <form onSubmit={handleCreateChannel} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Tên Hiển Thị Của Kênh *
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: 🔬 Thảo Luận Đề Tài 1..."
                  value={newChannelDisplayName}
                  onChange={(e) => setNewChannelDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                  required
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">
                  Mã Định Danh Kênh (Slug)
                </label>
                <input
                  type="text"
                  placeholder="thao-luan-de-tai-1 (chữ thường, không dấu)"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 p-2.5 outline-none font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Loại Kênh</label>
                <select
                  value={newChannelType}
                  onChange={(e) => setNewChannelType(e.target.value as 'PUBLIC' | 'PRIVATE')}
                  className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                >
                  <option value="PUBLIC">Công khai (Mọi thành viên nhóm đều thấy)</option>
                  <option value="PRIVATE">Riêng tư (Chỉ sinh viên được chỉ thị)</option>
                </select>

                {newChannelType === 'PRIVATE' && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-700 text-xs">
                        Chọn sinh viên được tham gia kênh *
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[#EEF0FF] px-2 py-0.5 text-[11px] font-bold text-[#5B5FC7]">
                          Đã chọn: {selectedChannelMemberIds.length}
                        </span>
                        {selectablePrivateChannelStudents.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const allIds = selectablePrivateChannelStudents
                                .map((m) => m.user?.id || m.userId)
                                .filter(Boolean);
                              if (selectedChannelMemberIds.length === allIds.length) {
                                setSelectedChannelMemberIds([]);
                              } else {
                                setSelectedChannelMemberIds(allIds);
                              }
                            }}
                            className="text-[11px] font-semibold text-[#5B5FC7] hover:underline cursor-pointer"
                          >
                            {selectedChannelMemberIds.length ===
                            selectablePrivateChannelStudents.length
                              ? 'Bỏ chọn'
                              : 'Chọn tất cả'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={memberSearchQuery}
                        onChange={(e) => setMemberSearchQuery(e.target.value)}
                        placeholder="Tìm sinh viên theo tên, email hoặc MSSV..."
                        className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#5B5FC7]"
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

                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 bg-white rounded-lg border border-slate-200 mt-2">
                      {filteredPrivateChannelStudents.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          {selectablePrivateChannelStudents.length === 0
                            ? 'Chưa có sinh viên nào trong nhóm này.'
                            : 'Không tìm thấy sinh viên phù hợp.'}
                        </div>
                      ) : (
                        filteredPrivateChannelStudents.map((m) => {
                          const uid = m.user?.id || m.userId;
                          const isChecked = selectedChannelMemberIds.includes(uid);
                          const displayName =
                            m.fullName ||
                            m.user?.profile?.fullName ||
                            m.email ||
                            m.user?.email ||
                            'Sinh viên';
                          const displayEmail = m.email || m.user?.email || '';

                          return (
                            <label
                              key={uid}
                              className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition ${
                                isChecked ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                value={uid}
                                checked={isChecked}
                                onChange={() => togglePrivateChannelMember(uid)}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-[#5B5FC7] focus:ring-[#5B5FC7] cursor-pointer shrink-0"
                              />
                              <div
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${getAvatarTone(
                                  displayName
                                )}`}
                              >
                                {getUserInitials(displayName)}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-800 truncate">
                                  {displayName}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {m.studentCode ? `${m.studentCode} • ` : ''}
                                  {displayEmail}
                                </p>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500">
                      * Danh sách thành viên kênh riêng tư được chốt cố định tại thời điểm tạo kênh. (Giảng viên / Chủ nhóm luôn tự động có mặt trong kênh).
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mô Tả Kênh</label>
                <textarea
                  rows={2}
                  value={newChannelDesc}
                  onChange={(e) => setNewChannelDesc(e.target.value)}
                  placeholder="Mô tả mục đích của kênh..."
                  className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowCreateChannelModal(false)}
                  className="rounded-xl border border-gray-200 px-4 py-2 font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={creatingChannel}
                  className="rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] disabled:opacity-50 transition cursor-pointer"
                >
                  {creatingChannel ? 'Đang tạo...' : 'Tạo Kênh'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: QUẢN LÝ THÀNH VIÊN KÊNH RIÊNG TƯ (DB-BACKED) */}
      {/* ============================================================ */}
      {manageMembersChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Thành Viên Kênh Riêng Tư: #{manageMembersChannel.channel.displayName || manageMembersChannel.channel.name}
                </h3>
                <p className="text-[11px] text-gray-500">
                  Quản lý trực tiếp danh sách thành viên lưu trên máy chủ
                </p>
              </div>
              <button
                onClick={() => setManageMembersChannel(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 text-xs">
              <div>
                <h4 className="font-bold text-gray-700 mb-2">
                  Thành viên hiện tại ({channelMembers.length})
                </h4>
                {loadingChannelMembers ? (
                  <p className="text-gray-400 py-3">Đang tải danh sách...</p>
                ) : channelMembers.length === 0 ? (
                  <p className="text-gray-400 py-3 italic">Chưa có thành viên nào trong kênh.</p>
                ) : (
                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
                    {channelMembers.map((cm: any) => {
                      const uid = cm.userId || cm.user?.id || cm.id;
                      const fullName =
                        cm.user?.profile?.fullName || cm.fullName || cm.user?.email || uid;
                      return (
                        <div key={uid} className="p-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-gray-900">{fullName}</div>
                            <div className="text-[11px] text-gray-400">{cm.user?.email || cm.email || ''}</div>
                          </div>
                          <button
                            type="button"
                            disabled={memberActionUserId === uid}
                            onClick={() => handleRemoveChannelMember(uid)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Gỡ
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-gray-700 mb-2">Thêm thành viên từ nhóm</h4>
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl max-h-48 overflow-y-auto">
                  {activeTeamMembers
                    .filter((m) => !channelMembers.some((cm) => (cm.userId || cm.user?.id) === m.userId))
                    .map((m) => (
                      <div key={m.userId} className="p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-gray-900">{m.fullName}</div>
                          <div className="text-[11px] text-gray-400">
                            {m.studentCode || m.teacherCode || m.email || ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={memberActionUserId === m.userId}
                          onClick={() => handleAddChannelMember(m.userId)}
                          className="px-2.5 py-1 rounded-lg bg-[#5B5FC7] text-white hover:bg-[#464775] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Thêm
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
