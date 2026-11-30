import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import TeamsChannelChat from './teams/TeamsChannelChat';
import TeamsMeetingsHub from './teams/TeamsMeetingsHub';
import TeamsMeetingRoom from './teams/TeamsMeetingRoom';

export default function TeamsTab({ user }: { user: any }) {
  // Current user normalized with real UUID
  const [currentUser, setCurrentUser] = useState<any>(user);

  const normalizedRole = String(currentUser?.role || user?.role || 'STUDENT').toUpperCase();
  const isAdmin = normalizedRole === 'ADMIN';
  const isTeacher = normalizedRole === 'TEACHER';
  const isStudent = normalizedRole === 'STUDENT';
  const isFacultyOrAdmin = isAdmin || isTeacher;

  // Active view: channels or meetings
  const [activeView, setActiveView] = useState<'channels' | 'meetings'>('channels');

  // Real Socket.IO connection status & presence
  const [socketConnected, setSocketConnected] = useState<boolean>(socketService.connected);
  const [presence, setPresence] = useState<PresenceStatus>('ONLINE');
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceStatus>>({});

  // Teams & Channels state
  const [teams, setTeams] = useState<TeamData[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);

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
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [createChannelError, setCreateChannelError] = useState<string | null>(null);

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
    socketService.connect();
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
      alert(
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

      const mappedChannels: TeamChannel[] = Array.isArray(detail.channels)
        ? detail.channels.map((ch: any) => ({
            id: ch.id,
            teamId: ch.teamId || detail.id,
            name: ch.name,
            displayName: ch.displayName || ch.name,
            description: ch.description || '',
            type: ch.type === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC',
            isAnnouncementOnly: Boolean(ch.isAnnouncementOnly),
            isGeneral: Boolean(ch.isAnnouncementOnly) || ch.name === 'general',
            assignmentGroupId: ch.assignmentGroupId || undefined,
          }))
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
          }))
        : [];

      setTeams((prev) =>
        prev.map((item) =>
          item.id === teamId
            ? {
                ...item,
                name: detail.name || item.name,
                description: detail.description ?? item.description,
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

  const fetchMyTeams = async (): Promise<TeamData[]> => {
    setLoadingTeams(true);
    let mappedList: TeamData[] = [];
    try {
      const res = await teamsService.getMyTeams();
      if (Array.isArray(res.data?.data)) {
        mappedList = res.data.data.map(mapRawTeamSummary);
      }
    } catch (err) {
      console.error('Không thể tải danh sách nhóm:', err);
      mappedList = [];
    }

    setTeams((prevTeams) =>
      mappedList.map((mt) => {
        const existing = prevTeams.find((pt) => pt.id === mt.id);
        return existing && existing.channels && existing.channels.length > 0
          ? { ...mt, channels: existing.channels, members: existing.members }
          : mt;
      })
    );

    if (mappedList.length > 0) {
      const targetTeamId = mappedList.some((t) => t.id === selectedTeamId)
        ? selectedTeamId
        : mappedList[0].id;
      setSelectedTeamId(targetTeamId);
      await fetchTeamDetail(targetTeamId, mappedList);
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
        setErpClasses(clsRes.data);
        if (clsRes.data.length > 0) {
          setSelectedClassId((prev) => prev || clsRes.data[0].id);
        }
        clsRes.data.forEach((cls) => {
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

  // ============================================================
  // 3. ACTION HANDLERS
  // ============================================================
  const handleSelectTeam = async (teamId: string) => {
    if (selectedTeamId === teamId) return;
    setSelectedTeamId(teamId);
    await fetchTeamDetail(teamId);
  };

  const handleStartInstantMeeting = (title?: string, customRoomCode?: string) => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const roomCode = customRoomCode || `meet-${Math.random().toString(36).substring(2, 9)}`;
    const meetingId =
      customRoomCode && UUID_REGEX.test(customRoomCode)
        ? customRoomCode
        : `adhoc-${Date.now()}`;
    setActiveMeeting({
      id: meetingId,
      title:
        title ||
        (activeChannel
          ? `Họp: ${activeChannel.displayName || activeChannel.name}`
          : 'Họp Trực Tuyến Nhanh'),
      startTime: new Date().toISOString(),
      endTime: new Date(Date.now() + 7200000).toISOString(),
      roomCode,
      isLive: true,
      hostName: currentUser?.fullName || currentUser?.profile?.fullName || 'Chủ tọa',
    });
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
    if (!newChannelDisplayName.trim() || !selectedTeamId) return;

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
      });

      const created = res.data?.data;
      await fetchTeamDetail(selectedTeamId);
      if (created?.id) {
        setSelectedChannelId(created.id);
      }

      setNewChannelName('');
      setNewChannelDisplayName('');
      setNewChannelDesc('');
      setShowCreateChannelModal(false);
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
    if (team.role === 'OWNER') return true;
    if (team.members && team.members.some((m) => m.userId === currentUser.id)) {
      return true;
    }
    return false;
  };

  const activeTeam = teams.find((t) => t.id === selectedTeamId);
  const activeChannel =
    activeTeam?.channels?.find((c) => c.id === selectedChannelId) ||
    activeTeam?.channels?.[0];

  return (
    <div className="flex h-full w-full flex-col bg-gray-100 overflow-hidden text-gray-800">
      {/* ============================================================ */}
      {/* TOP HEADER */}
      {/* ============================================================ */}
      <header className="h-14 bg-[#464775] text-white px-4 flex items-center justify-between shrink-0 shadow-xs z-10">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/20 font-black text-white text-base shadow-xs">
              T
            </div>
            <span className="font-bold text-sm tracking-wide hidden sm:inline">
              PreSkool MS Teams
            </span>
          </div>

          {/* Mode switch */}
          <div className="flex items-center gap-1 bg-black/15 p-1 rounded-xl">
            <button
              onClick={() => setActiveView('channels')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeView === 'channels'
                  ? 'bg-white text-[#464775] shadow-xs'
                  : 'text-white/80 hover:bg-white/10'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              <span>Nhóm & Kênh Lớp Học</span>
            </button>
            <button
              onClick={() => setActiveView('meetings')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeView === 'meetings'
                  ? 'bg-white text-[#464775] shadow-xs'
                  : 'text-white/80 hover:bg-white/10'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span>Phòng Họp Trực Tuyến</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {socketConnected ? (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
              <Wifi className="h-3 w-3 text-emerald-400" />
              <span className="hidden md:inline">Đã kết nối Realtime</span>
            </span>
          ) : (
            <button
              onClick={handleManualReconnect}
              className="flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/30 transition cursor-pointer"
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
              className="appearance-none rounded-lg bg-white/15 px-3 py-1.5 pr-7 text-xs font-medium text-white outline-none hover:bg-white/20 transition cursor-pointer"
            >
              <option value="ONLINE" className="text-gray-900">🟢 Trực tuyến</option>
              <option value="BUSY" className="text-gray-900">🔴 Bận</option>
              <option value="IN_A_CALL" className="text-gray-900">📞 Đang trong cuộc gọi</option>
              <option value="AWAY" className="text-gray-900">🟡 Vắng mặt</option>
              <option value="OFFLINE" className="text-gray-900">⚪ Ngoại tuyến</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/70" />
          </div>
        </div>
      </header>

      {/* ============================================================ */}
      {/* CHANNELS VIEW (2-COLUMN LAYOUT) */}
      {/* ============================================================ */}
      {activeView === 'channels' && (
        <div className="flex-1 flex overflow-hidden">
          {/* Cột trái: Sidebar (w-72, bg-[#f5f5f7]) */}
          <aside className="w-72 bg-[#f5f5f7] border-r border-gray-200 flex flex-col shrink-0 overflow-hidden">
            <div className="p-3 border-b border-gray-200 flex items-center justify-between bg-white/60">
              <span className="font-bold text-xs text-gray-800 uppercase tracking-wider">
                Nhóm Lớp Học
              </span>
              {isFacultyOrAdmin && (
                <button
                  onClick={() => {
                    setCreateTeamError(null);
                    setCreateTeamSuccessMsg(null);
                    setShowCreateFromClassModal(true);
                  }}
                  className="flex items-center gap-1 rounded-lg bg-[#464775] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#3b3c63] transition shadow-2xs cursor-pointer"
                  title="Tạo nhóm Teams từ Lớp học"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ Tạo nhóm từ Lớp học</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {loadingTeams && teams.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-gray-400 text-xs space-y-2">
                  <RefreshCw className="h-5 w-5 animate-spin text-[#464775]" />
                  <p>Đang tải nhóm...</p>
                </div>
              ) : teams.length === 0 ? (
                <div className="p-4 text-center text-xs text-gray-500">
                  <Users className="h-8 w-8 mx-auto text-gray-300 mb-2" />
                  <p className="font-semibold text-gray-600">Chưa có nhóm nào</p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {isFacultyOrAdmin
                      ? 'Bấm "+ Tạo nhóm từ Lớp học" ở trên để bắt đầu.'
                      : 'Vui lòng chờ Giảng viên tạo nhóm cho lớp của bạn.'}
                  </p>
                </div>
              ) : (
                teams.map((t) => {
                  const isSelected = t.id === selectedTeamId;
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl overflow-hidden bg-white border border-gray-200/80 shadow-2xs transition"
                    >
                      <button
                        onClick={() => handleSelectTeam(t.id)}
                        className={`w-full text-left p-2.5 flex items-start gap-2.5 transition cursor-pointer ${
                          isSelected ? 'bg-violet-50/80 font-semibold' : 'hover:bg-gray-50'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-lg font-bold text-xs shrink-0 ${
                            isSelected ? 'bg-[#464775] text-white' : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {t.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{t.name}</p>
                          <p className="text-[10px] text-gray-500 truncate">
                            {t.channelsCount || t.channels?.length || 0} kênh •{' '}
                            {t.membersCount || t.members?.length || 1} thành viên
                          </p>
                        </div>
                      </button>

                      {isSelected && (
                        <div className="border-t border-gray-100 bg-gray-50/70 p-1.5 space-y-0.5">
                          {loadingDetail && (!t.channels || t.channels.length === 0) ? (
                            <div className="flex items-center gap-2 p-2 text-[11px] text-gray-400">
                              <RefreshCw className="h-3 w-3 animate-spin text-[#464775]" />
                              <span>Đang tải kênh...</span>
                            </div>
                          ) : (
                            <>
                              {t.channels?.map((chan) => {
                                const isChanActive = chan.id === selectedChannelId;
                                return (
                                  <button
                                    key={chan.id}
                                    onClick={() => setSelectedChannelId(chan.id)}
                                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                      isChanActive
                                        ? 'bg-violet-100/90 text-[#464775] font-bold'
                                        : 'text-gray-700 hover:bg-gray-200/60'
                                    }`}
                                  >
                                    {chan.type === 'PRIVATE' ? (
                                      <Lock className="h-3 w-3 shrink-0 text-gray-400" />
                                    ) : chan.isGeneral || chan.isAnnouncementOnly ? (
                                      <span className="text-xs shrink-0">📢</span>
                                    ) : (
                                      <Hash className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                                    )}
                                    <span className="truncate">
                                      {chan.displayName || chan.name}
                                    </span>
                                  </button>
                                );
                              })}

                              {canUserCreateChannel(t) && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCreateChannelError(null);
                                    setSelectedTeamId(t.id);
                                    setShowCreateChannelModal(true);
                                  }}
                                  className="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-[11px] font-semibold text-[#464775] hover:bg-violet-50 rounded-lg transition cursor-pointer mt-1"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>+ Tạo kênh</span>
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
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] transition shadow-xs cursor-pointer mt-2"
                    >
                      <Plus className="h-4 w-4" />
                      <span>+ Tạo nhóm từ Lớp học</span>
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
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] transition shadow-xs cursor-pointer mt-2"
                    >
                      <Plus className="h-4 w-4" />
                      <span>+ Tạo nhóm từ Lớp học</span>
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
      {/* MEETINGS VIEW */}
      {/* ============================================================ */}
      {activeView === 'meetings' && (
        <div className="flex-1 flex overflow-hidden">
          <TeamsMeetingsHub
            user={currentUser}
            classes={erpClasses}
            directoryUsers={directoryUsers}
            presenceMap={presenceMap}
            onJoinMeeting={(meetingData) => setActiveMeeting(meetingData)}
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
                  {erpClasses.length === 0 ? (
                    <p className="text-gray-400 italic">Chưa tải được danh sách lớp học phần.</p>
                  ) : (
                    <select
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      required
                    >
                      <option value="">-- Chọn lớp học phần --</option>
                      {erpClasses.map((cls) => (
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
                  {erpHomerooms.length === 0 ? (
                    <p className="text-gray-400 italic">Chưa tải được danh sách lớp sinh hoạt.</p>
                  ) : (
                    <select
                      value={selectedHomeroomId}
                      onChange={(e) => setSelectedHomeroomId(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 p-2.5 outline-none focus:border-[#464775]"
                      required
                    >
                      <option value="">-- Chọn lớp sinh hoạt --</option>
                      {erpHomerooms.map((hr) => (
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
                  disabled={creatingTeamFromClass}
                  className="rounded-xl bg-[#464775] px-4 py-2 font-bold text-white hover:bg-[#3b3c63] disabled:opacity-50 transition cursor-pointer"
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
                  <option value="PRIVATE">Riêng tư (Chỉ thành viên được chỉ định)</option>
                </select>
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
    </div>
  );
}
