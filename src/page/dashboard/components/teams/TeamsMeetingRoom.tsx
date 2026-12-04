import React, { useState, useEffect, useRef } from 'react';
import {
  teamsService,
  type MeetingData,
  type RaisedHand,
  type LivePoll,
  type DirectoryUser,
} from '../../../../services/teams.service';
import { socketService } from '../../../../services/socket.service';
import { teacherService } from '../../../../services/teacher.service';
import { academicService, type Schedule } from '../../../../services/academic.service';
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  Hand,
  Users,
  Share2,
  PenTool,
  Vote,
  ShieldAlert,
  CheckCircle,
  AlertTriangle,
  MessageSquare,
  Lock,
  Send,
  X,
} from 'lucide-react';
import { showTeamsToast } from './TeamsToast';
import { getEndedMeetings, addEndedMeetings } from './teamsSecurity';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const getUserDisplayName = (u: any): string => {
  const name = u?.profile?.fullName || u?.fullName || u?.name || u?.email || 'Thành viên';
  return String(name).trim() || 'Thành viên';
};

interface WhiteboardStroke {
  prevX: number;
  prevY: number;
  currX: number;
  currY: number;
  color: string;
  width: number;
}

interface RemotePeer {
  userId: string;
  user?: DirectoryUser;
  stream?: MediaStream;
  streamVersion?: number;
  connectionState?: string;
  pc?: RTCPeerConnection;
  isSpeaking?: boolean;
}

const RemoteVideoTile: React.FC<{ peer: RemotePeer; isPresenter?: boolean }> = ({
  peer,
  isPresenter,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const hasVideoTrack = Boolean(
    peer.stream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
  );
  const hasAudioTrack = Boolean(
    peer.stream?.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled)
  );

  // Gắn video stream mỗi khi stream, streamVersion hoặc trạng thái hasVideoTrack thay đổi
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !peer.stream || !hasVideoTrack) return;
    if (el.srcObject !== peer.stream) {
      el.srcObject = peer.stream;
    }
    el.play().catch(() => {
      // Video muted nên thường được phép autoplay; bỏ qua nếu browser đang tạm dừng
    });
  }, [peer.stream, peer.streamVersion, hasVideoTrack]);

  // Luôn phát audio qua thẻ <audio> riêng để nghe được mic kể cả khi đối phương tắt cam hoặc audio-only
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !peer.stream) return;
    if (el.srcObject !== peer.stream) {
      el.srcObject = peer.stream;
    }
    el.play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, [peer.stream, peer.streamVersion, hasAudioTrack]);

  const handleUnblockAudio = () => {
    if (audioRef.current) {
      audioRef.current
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => {});
    }
  };

  const isConnecting =
    peer.connectionState === 'new' ||
    peer.connectionState === 'checking' ||
    peer.connectionState === 'connecting';
  const isReconnecting =
    peer.connectionState === 'disconnected' || peer.connectionState === 'failed';

  return (
    <div
      className={`relative rounded-2xl overflow-hidden bg-gray-900 border-2 shadow-lg flex items-center justify-center transition-all ${
        isPresenter
          ? 'col-span-full min-h-[360px] md:min-h-[480px] border-violet-500 shadow-[0_0_25px_rgba(139,92,246,0.35)]'
          : 'border-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.3)] min-h-[220px]'
      }`}
    >
      {/* Thẻ audio độc lập luôn tồn tại cho remote peer */}
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {hasVideoTrack && peer.stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full ${isPresenter ? 'object-contain bg-black' : 'object-cover'}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center p-4">
          <div className="h-16 w-16 rounded-full bg-indigo-600/40 text-indigo-200 flex items-center justify-center text-xl font-bold mb-2">
            {peer.user?.fullName?.charAt(0) || 'U'}
          </div>
          <span className="text-xs text-gray-300 font-semibold">
            {peer.user?.fullName || 'Người tham gia'}
          </span>
          <span className="text-[10px] text-gray-400 font-mono mt-0.5">
            {isReconnecting
              ? 'Đang kết nối lại P2P...'
              : isConnecting
              ? 'Đang thiết lập WebRTC...'
              : peer.user?.studentCode || peer.user?.teacherCode || 'Kết nối P2P'}
          </span>
        </div>
      )}

      {/* Badges */}
      <div className="absolute top-3 left-3 flex items-center gap-1.5">
        {isPresenter ? (
          <span className="rounded-md bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white uppercase backdrop-blur-xs flex items-center gap-1 shadow-md">
            <Share2 className="h-3 w-3" /> Đang trình chiếu màn hình
          </span>
        ) : isReconnecting ? (
          <span className="rounded-md bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase backdrop-blur-xs">
            Đang nối lại...
          </span>
        ) : isConnecting ? (
          <span className="rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase backdrop-blur-xs">
            Đang kết nối...
          </span>
        ) : (
          <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase backdrop-blur-xs">
            WebRTC Live
          </span>
        )}

        {audioBlocked && (
          <button
            type="button"
            onClick={handleUnblockAudio}
            className="rounded-md bg-rose-600 hover:bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer shadow"
          >
            Bấm để bật tiếng
          </button>
        )}
      </div>

      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs">
        <div className="flex items-center gap-1.5 truncate">
          <span className="font-semibold text-white truncate">
            {peer.user?.fullName || 'Người tham gia'}
          </span>
          {peer.user?.role && (
            <span className="rounded bg-indigo-500/40 text-indigo-200 px-1.5 py-0.2 text-[9px] font-bold">
              {peer.user.role}
            </span>
          )}
        </div>

        <div className={`flex items-center gap-1.5 ${hasAudioTrack ? 'text-emerald-400' : 'text-gray-500'}`}>
          {hasAudioTrack ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
        </div>
      </div>
    </div>
  );
};

interface RealAttendanceRecord {
  userId: string;
  fullName: string;
  studentCode?: string;
  studentProfileId?: string;
  role: string;
  joinedAt: string;
  leftAt?: string;
  totalDurationMinutes: number;
  status: 'PRESENT' | 'LATE' | 'ABSENT';
}

interface TeamsMeetingRoomProps {
  meeting: MeetingData;
  user: any;
  teamOwnerId?: string;
  directoryUsers?: DirectoryUser[];
  onLeave: () => void;
}

export const TeamsMeetingRoom: React.FC<TeamsMeetingRoomProps> = ({
  meeting,
  user,
  teamOwnerId,
  directoryUsers = [],
  onLeave,
}) => {
  const currentUserId = String(user?.id || '');
  const normalizedRole = String(user?.role || '').toUpperCase();
  const [resolvedHostId, setResolvedHostId] = useState<string>(
    String(meeting.hostId || (meeting as any).createdById || '')
  );
  const isHost = Boolean(
    normalizedRole === 'ADMIN' ||
      (currentUserId && resolvedHostId && currentUserId === resolvedHostId) ||
      (currentUserId && teamOwnerId && currentUserId === String(teamOwnerId))
  );
  const meetingKey = meeting.roomCode || meeting.id;
  const realMeetingUuid = UUID_REGEX.test(meeting.id)
    ? meeting.id
    : UUID_REGEX.test(meeting.roomCode || '')
    ? meeting.roomCode!
    : null;

  // Pre-join state
  const [isJoined, setIsJoined] = useState(false);
  const [joiningMeeting, setJoiningMeeting] = useState(false);
  const [requiredPasscode, setRequiredPasscode] = useState<string>(meeting.passcode || '');
  const [prejoinPasscode, setPrejoinPasscode] = useState('');
  const [prejoinPasscodeError, setPrejoinPasscodeError] = useState<string | null>(null);

  // Guard chống mở trùng 2 tab cùng 1 phòng họp trên cùng 1 tài khoản (TC-RT-02)
  const [duplicateTabWarning, setDuplicateTabWarning] = useState(false);
  const duplicateTabRef = useRef(false);

  // 1. Hardware media state
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [remotePresenterId, setRemotePresenterId] = useState<string | null>(null);
  const [audioVolume, setAudioVolume] = useState(0);

  // References
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const prejoinVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // 1. Hàm giải phóng phần cứng tập trung (Camera, Mic, Màn hình, WebRTC, AudioContext)
  const cleanupMediaAndConnections = () => {
    // Dừng toàn bộ tracks của localStreamRef và state localStream
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      setLocalStream(null);
    }

    // Dừng toàn bộ tracks của screenStreamRef và state screenStream
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      screenStreamRef.current = null;
    }
    if (screenStream) {
      screenStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      setScreenStream(null);
    }

    // Gán srcObject = null cho các thẻ video element
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    if (prejoinVideoRef.current) {
      prejoinVideoRef.current.srcObject = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }

    // Đóng toàn bộ WebRTC PeerConnections
    peerConnectionsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();
    remoteStreamsRef.current.clear();

    // Dừng animation frame đo volume
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    // Đóng AudioContext
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  };

  // 2. WebRTC P2P Peers & Candidates Queue
  const [remotePeers, setRemotePeers] = useState<Map<string, RemotePeer>>(new Map());
  const [isSocketOnline, setIsSocketOnline] = useState<boolean>(socketService.connected);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, any[]>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const resolvedHostIdRef = useRef(resolvedHostId);
  resolvedHostIdRef.current = resolvedHostId;
  const directoryUsersRef = useRef(directoryUsers);
  directoryUsersRef.current = directoryUsers;

  // Meeting duration
  const [durationSeconds, setDurationSeconds] = useState(0);
  const durationSecondsRef = useRef(0);
  durationSecondsRef.current = durationSeconds;

  // Real Attendance tracking
  const [realAttendance, setRealAttendance] = useState<Map<string, RealAttendanceRecord>>(new Map());

  // Hands Queue
  const [hasRaisedHand, setHasRaisedHand] = useState(false);
  const [handsQueue, setHandsQueue] = useState<RaisedHand[]>([]);
  const [showHandsModal, setShowHandsModal] = useState(false);

  // In-Meeting Chat State
  const [showMeetingChat, setShowMeetingChat] = useState(false);
  const [isMeetingChatLocked, setIsMeetingChatLocked] = useState(false);
  const [meetingMessages, setMeetingMessages] = useState<
    { id: string; senderId: string; senderName: string; senderRole: string; content: string; createdAt: string }[]
  >([]);
  const [meetingChatInput, setMeetingChatInput] = useState('');
  const meetingChatEndRef = useRef<HTMLDivElement | null>(null);

  // Live Poll State
  const [activePoll, setActivePoll] = useState<LivePoll | null>(null);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showCreatePollModal, setShowCreatePollModal] = useState(false);
  const [newPollQuestion, setNewPollQuestion] = useState('');
  const [newPollOptions, setNewPollOptions] = useState(['', '', '']);
  const [userVotedOption, setUserVotedOption] = useState<string | null>(null);

  // Whiteboard State
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [penColor, setPenColor] = useState('#6366f1');
  const [penWidth] = useState(3);
  const [isDrawing, setIsDrawing] = useState(false);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);
  const whiteboardStrokesRef = useRef<WhiteboardStroke[]>([]);
  whiteboardStrokesRef.current = whiteboardStrokes;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Host Moderation Modal
  const [showModerationModal, setShowModerationModal] = useState(false);
  const [isMuteForced, setIsMuteForced] = useState(false);

  // End Meeting & Attendance Modal
  const [showEndMeetingModal, setShowEndMeetingModal] = useState(false);
  const [endingMeeting, setEndingMeeting] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState('');
  const [savingRecording, setSavingRecording] = useState(false);
  const [savedRecordingSuccess, setSavedRecordingSuccess] = useState(false);

  // ERP Roll Call integration
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [savingRollCall, setSavingRollCall] = useState(false);
  const [rollCallMessage, setRollCallMessage] = useState<string | null>(null);
  const [rollCallError, setRollCallError] = useState<string | null>(null);

  // Lookup helper
  const findUser = (uid: string): DirectoryUser | undefined => {
    return directoryUsers.find((u) => u.id === uid);
  };

  // ============================================================
  // 1. INITIALIZE HARDWARE (WEBCAM, MIC & AUDIO ANALYSER)
  // ============================================================
  useEffect(() => {
    let isUnmounted = false;

    const startLocalMedia = async () => {
      let stream: MediaStream | null = null;
      let audioOnlyFallback = false;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (videoErr: any) {
        if (isUnmounted) return;
        console.warn('Video+Audio getUserMedia failed, trying audio-only fallback:', videoErr);
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          audioOnlyFallback = true;
        } catch (audioErr: any) {
          if (isUnmounted) return;
          console.warn('Cannot open webcam/microphone:', audioErr);
          setMediaError(
            audioErr.name === 'NotAllowedError'
              ? 'Trình duyệt chưa được cấp quyền Camera/Microphone.'
              : 'Không phát hiện thiết bị Camera hoặc Microphone trên thiết bị này.'
          );
          return;
        }
      }

      if (!stream) return;

      // Chống rò rỉ khi getUserMedia trả về trễ (Async Race Condition)
      if (isUnmounted) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        return;
      }

      setLocalStream(stream);
      localStreamRef.current = stream;
      setMediaError(null);

      if (audioOnlyFallback) {
        setIsCameraOn(false);
        showTeamsToast('info', 'Không tìm thấy camera, đã chuyển sang chế độ chỉ âm thanh.');
      }

      if (prejoinVideoRef.current) {
        prejoinVideoRef.current.srcObject = stream;
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      // Setup real-time voice volume detection via AudioContext
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass && stream.getAudioTracks().length > 0) {
          const audioCtx = new AudioContextClass();
          audioContextRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const checkVolume = () => {
            if (isUnmounted || !analyser) return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length;
            setAudioVolume(Math.round(avg));
            animFrameRef.current = requestAnimationFrame(checkVolume);
          };
          checkVolume();
        }
      } catch (e) {
        console.warn('AudioContext volume meter warning:', e);
      }
    };

    startLocalMedia();

    return () => {
      isUnmounted = true;
      cleanupMediaAndConnections();
    };
  }, []);

  // Tự động tắt micro cục bộ ngay lập tức nếu isMuteForced đang bật cho người tham gia (bao gồm người vào sau)
  useEffect(() => {
    if (isMuteForced && !isHost) {
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      setIsMicOn(false);
    }
  }, [isMuteForced, isHost, localStream]);

  // Đồng bộ đa tab: nếu tab khác đăng xuất hoặc đổi tài khoản -> tắt ngay Camera/Mic & đóng WebRTC
  useEffect(() => {
    const handleStorageSessionChange = (e: StorageEvent) => {
      if (e.key !== 'token' && e.key !== 'accessToken' && e.key !== 'user') return;
      let shouldTerminate = e.newValue === null;
      if (!shouldTerminate && e.newValue !== e.oldValue) {
        if (e.key === 'user') {
          try {
            const oldUser = e.oldValue ? JSON.parse(e.oldValue) : null;
            const newUser = JSON.parse(e.newValue!);
            if (oldUser?.id && newUser?.id && oldUser.id === newUser.id && oldUser.role === newUser.role) {
              return;
            }
          } catch {
            // terminate
          }
        }
        shouldTerminate = true;
      }
      if (shouldTerminate) {
        cleanupMediaAndConnections();
        socketService.disconnect();
      }
    };
    window.addEventListener('storage', handleStorageSessionChange);
    return () => window.removeEventListener('storage', handleStorageSessionChange);
  }, []);

  // Kiểm tra trạng thái phòng ngay khi mở TeamsMeetingRoom (mount)
  useEffect(() => {
    let isCancelled = false;

    const checkEndedInitial = async () => {
      const endedList: string[] = getEndedMeetings(currentUserId);
      if (
        endedList.includes(meeting.id) ||
        endedList.includes(meetingKey) ||
        (realMeetingUuid && endedList.includes(realMeetingUuid))
      ) {
        showTeamsToast('warning', 'Buổi họp này đã kết thúc và không thể tham gia lại.');
        onLeave();
        return;
      }

      if (realMeetingUuid) {
        try {
          const res = await teamsService.getMeetingDetail(realMeetingUuid);
          if (isCancelled) return;
          const detail = res.data?.data;
          if (detail?.hostId) {
            setResolvedHostId(String(detail.hostId));
          }
          if (detail?.passcode) {
            setRequiredPasscode(String(detail.passcode));
          }
          if (detail?.status === 'ENDED') {
            addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);
            showTeamsToast('warning', 'Buổi họp này đã kết thúc và không thể tham gia lại.');
            onLeave();
            return;
          }
          if (detail) {
            setIsMuteForced(Boolean(detail.isMuteForced));
            if (detail.whiteboardData?.isChatLocked !== undefined) {
              setIsMeetingChatLocked(Boolean(detail.whiteboardData.isChatLocked));
            }
          }
        } catch (err) {
          console.warn('Lỗi kiểm tra chi tiết cuộc họp khi mở:', err);
        }
      }
    };

    checkEndedInitial();

    return () => {
      isCancelled = true;
    };
  }, [meeting.id, meetingKey, realMeetingUuid, currentUserId, onLeave]);

  // Polling DB mỗi 6 giây kiểm tra trạng thái phòng đã ENDED chưa (dự phòng an toàn)
  useEffect(() => {
    if (!isJoined || !realMeetingUuid) return;

    const interval = setInterval(async () => {
      try {
        const res = await teamsService.getMeetingDetail(realMeetingUuid);
        const detail = res.data?.data;
        if (detail?.status === 'ENDED') {
          addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);
          showTeamsToast('warning', 'Chủ phòng đã kết thúc buổi họp.');
          handleLeaveRoom();
          return;
        }
        if (detail && detail.isMuteForced !== undefined) {
          setIsMuteForced(Boolean(detail.isMuteForced));
        }
      } catch {
        // ignore polling error
      }
    }, 6000);

    return () => clearInterval(interval);
  }, [isJoined, realMeetingUuid, meetingKey, meeting.id, currentUserId]);

  // Tự cuộn xuống đáy khi có tin nhắn chat mới
  useEffect(() => {
    if (showMeetingChat) {
      meetingChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [meetingMessages.length, showMeetingChat]);

  // Sync video streams to elements when joined or stream changed
  useEffect(() => {
    if (prejoinVideoRef.current && localStream) {
      prejoinVideoRef.current.srcObject = localStream;
    }
    if (localVideoRef.current && localStream && isCameraOn) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isJoined, isCameraOn]);

  // Vẽ lại toàn bộ nét vẽ đã lưu mỗi khi mở lại bảng trắng (không bị trắng tinh)
  useEffect(() => {
    if (!showWhiteboard || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of whiteboardStrokes) {
      ctx.beginPath();
      ctx.moveTo(s.prevX, s.prevY);
      ctx.lineTo(s.currX, s.currY);
      ctx.strokeStyle = s.color || '#6366f1';
      ctx.lineWidth = s.width || 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }, [showWhiteboard, whiteboardStrokes]);

  // Sync screen share stream to screenVideoRef
  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, isScreenSharing]);

  // Duration timer when joined
  useEffect(() => {
    if (!isJoined) return;
    const timer = setInterval(() => {
      setDurationSeconds((p) => p + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isJoined]);

  // Record self attendance
  useEffect(() => {
    if (isJoined && user?.id) {
      const selfUser = findUser(user.id);
      setRealAttendance((prev) => {
        const copy = new Map(prev);
        copy.set(user.id, {
          userId: user.id,
          fullName: getUserDisplayName(user),
          studentCode: selfUser?.studentCode,
          studentProfileId: selfUser?.studentProfileId || user?.student?.id,
          role: user.role || 'STUDENT',
          joinedAt: new Date().toLocaleTimeString('vi-VN'),
          totalDurationMinutes: 1,
          status: 'PRESENT',
        });
        return copy;
      });
    }
  }, [isJoined, user?.id]);

  // Tải báo cáo điểm danh thực tế từ Backend (getAttendanceReport) khi mở modal kết thúc buổi họp
  useEffect(() => {
    if (!showEndMeetingModal || !realMeetingUuid || !isHost) return;
    let cancelled = false;
    teamsService
      .getAttendanceReport(realMeetingUuid)
      .then((res: any) => {
        if (cancelled) return;
        const report = res.data?.data;
        const list = Array.isArray(report?.attendances) ? report.attendances : [];
        if (list.length === 0) return;

        setRealAttendance((prev) => {
          const merged = new Map(prev);
          list.forEach((a: any) => {
            if (!a?.userId) return;
            const dirUser = findUser(a.userId);
            const existing = merged.get(a.userId);
            merged.set(a.userId, {
              userId: a.userId,
              fullName:
                a.fullName ||
                existing?.fullName ||
                dirUser?.fullName ||
                'Thành viên',
              studentCode:
                (a.studentCode && a.studentCode !== 'N/A' ? a.studentCode : undefined) ||
                existing?.studentCode ||
                dirUser?.studentCode,
              studentProfileId: existing?.studentProfileId || dirUser?.studentProfileId,
              role: existing?.role || dirUser?.role || 'STUDENT',
              joinedAt: a.joinedAt
                ? new Date(a.joinedAt).toLocaleTimeString('vi-VN')
                : existing?.joinedAt || new Date().toLocaleTimeString('vi-VN'),
              leftAt: a.leftAt
                ? new Date(a.leftAt).toLocaleTimeString('vi-VN')
                : existing?.leftAt,
              totalDurationMinutes:
                typeof a.totalDurationMinutes === 'number'
                  ? a.totalDurationMinutes
                  : existing?.totalDurationMinutes || 1,
              status: a.status || existing?.status || 'PRESENT',
            });
          });
          return merged;
        });
      })
      .catch((err) => {
        console.warn('Could not load backend attendance report:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [showEndMeetingModal, realMeetingUuid, isHost]);

  // Bảo vệ khi mở 2 tab cùng 1 phòng họp bởi cùng 1 tài khoản (TC-RT-02)
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    const channelName = `preskool_meeting_lock_${meetingKey}_${currentUserId || 'guest'}`;
    const tabId = socketService.clientId;
    let lockChannel: BroadcastChannel | null = null;

    try {
      lockChannel = new BroadcastChannel(channelName);
      lockChannel.onmessage = (event) => {
        const msg = event.data || {};
        if (!msg.tabId || msg.tabId === tabId) return;

        if (msg.type === 'PING_MEETING_TAB') {
          if (!duplicateTabRef.current) {
            lockChannel?.postMessage({ type: 'PONG_MEETING_TAB', tabId });
          }
        } else if (msg.type === 'PONG_MEETING_TAB') {
          duplicateTabRef.current = true;
          setDuplicateTabWarning(true);
          setIsJoined(false);
          cleanupMediaAndConnections();
          showTeamsToast(
            'warning',
            'Bạn đang mở phòng họp này ở một tab khác. Đã chặn khởi tạo WebRTC trùng lặp để không làm gián đoạn cuộc gọi.'
          );
        }
      };

      lockChannel.postMessage({ type: 'PING_MEETING_TAB', tabId });
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      try {
        lockChannel?.close();
      } catch {}
    };
  }, [meetingKey, currentUserId]);

  // ============================================================
  // 2. WEBRTC P2P SIGNALING MATCHING teams.socket.ts
  // ============================================================
  useEffect(() => {
    if (!isJoined || duplicateTabWarning) return;

    // Đảm bảo Socket.IO đã được kích hoạt kết nối trước khi đăng ký phòng họp
    if (!socketService.connected) {
      socketService.connect();
    }
    setIsSocketOnline(socketService.connected);

    const iceServers: RTCIceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:openrelay.metered.ca:80' },
      // Public TURN relay (UDP/TCP/TLS 443) hỗ trợ kết nối giữa 2 máy khác mạng / Symmetric NAT
      {
        urls: [
          'turn:openrelay.metered.ca:80',
          'turn:openrelay.metered.ca:80?transport=tcp',
          'turn:openrelay.metered.ca:443',
          'turn:openrelay.metered.ca:443?transport=tcp',
          'turns:openrelay.metered.ca:443',
        ],
        username: 'openrelayproject@gmail.com',
        credential: 'openrelayproject',
      },
    ];

    if (import.meta.env.VITE_TURN_URL) {
      iceServers.push({
        urls: import.meta.env.VITE_TURN_URL,
        username: import.meta.env.VITE_TURN_USERNAME || undefined,
        credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
      });
    }

    const rtcConfig: RTCConfiguration = {
      iceServers,
      iceCandidatePoolSize: 10,
    };

    const lookupDirectoryUser = (uid: string): DirectoryUser | undefined =>
      directoryUsersRef.current.find((u) => u.id === uid);

    const createPeerConnection = (targetUserId: string): RTCPeerConnection => {
      const existingPc = peerConnectionsRef.current.get(targetUserId);
      if (existingPc && existingPc.connectionState !== 'closed') {
        return existingPc;
      }

      const pc = new RTCPeerConnection(rtcConfig);

      // Add local media tracks
      if (screenStreamRef.current && screenStreamRef.current.getVideoTracks().length > 0) {
        const screenVideoTrack = screenStreamRef.current.getVideoTracks()[0];
        pc.addTrack(screenVideoTrack, screenStreamRef.current);
        if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0) {
          pc.addTrack(localStreamRef.current.getAudioTracks()[0], localStreamRef.current);
        }
      } else if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      // Send local ICE candidates to target user (serialize to plain JSON tránh DataCloneError)
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          const serializedCandidate =
            typeof event.candidate.toJSON === 'function'
              ? event.candidate.toJSON()
              : {
                  candidate: event.candidate.candidate,
                  sdpMid: event.candidate.sdpMid,
                  sdpMLineIndex: event.candidate.sdpMLineIndex,
                  usernameFragment: event.candidate.usernameFragment,
                };
          socketService.emit('webrtc_ice_candidate', {
            meetingId: meetingKey,
            targetUserId,
            candidate: serializedCandidate,
          });
        }
      };

      // Theo dõi trạng thái ICE / Connection & tự động restartIce nếu rớt giữa chừng
      const handleStateChange = async () => {
        const state = pc.iceConnectionState || pc.connectionState;
        console.log(`[WebRTC] Peer ${targetUserId} ICE=${pc.iceConnectionState} Conn=${pc.connectionState}`);
        setRemotePeers((prev) => {
          const existing = prev.get(targetUserId);
          if (!existing) return prev;
          const copy = new Map(prev);
          copy.set(targetUserId, { ...existing, connectionState: state });
          return copy;
        });

        if (pc.iceConnectionState === 'failed') {
          try {
            if (typeof pc.restartIce === 'function') {
              pc.restartIce();
            }
            if (pc.signalingState === 'stable') {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              const localDesc = pc.localDescription || offer;
              socketService.emit('webrtc_offer', {
                meetingId: meetingKey,
                targetUserId,
                sdp: { type: localDesc.type, sdp: localDesc.sdp },
              });
            }
          } catch (err) {
            console.warn('[WebRTC] ICE restart error:', err);
          }
        }
      };

      pc.oniceconnectionstatechange = handleStateChange;
      pc.onconnectionstatechange = handleStateChange;

      // Receive remote tracks: gom ổn định cả audio + video và tạo stream clone mới để React chắc chắn re-bind srcObject
      pc.ontrack = (event) => {
        let merged = remoteStreamsRef.current.get(targetUserId);
        if (!merged) {
          merged = new MediaStream();
          remoteStreamsRef.current.set(targetUserId, merged);
        }

        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
            ? [event.track]
            : [];

        incomingTracks.forEach((track) => {
          const alreadyHas = merged!.getTracks().some((t) => t.id === track.id);
          if (!alreadyHas) {
            merged!.addTrack(track);
          }
          // Khi track bị ended/unmuted, cập nhật lại UI
          track.onunmute = () => {
            setRemotePeers((prev) => {
              const cur = prev.get(targetUserId);
              if (!cur) return prev;
              const copy = new Map(prev);
              copy.set(targetUserId, {
                ...cur,
                stream: new MediaStream(merged!.getTracks()),
                streamVersion: (cur.streamVersion || 0) + 1,
              });
              return copy;
            });
          };
        });

        const dirUser = lookupDirectoryUser(targetUserId);
        const snapshotStream = new MediaStream(merged.getTracks());

        setRemotePeers((prev) => {
          const copy = new Map(prev);
          const cur = copy.get(targetUserId);
          copy.set(targetUserId, {
            userId: targetUserId,
            user: dirUser || cur?.user,
            stream: snapshotStream,
            streamVersion: (cur?.streamVersion || 0) + 1,
            connectionState: pc.iceConnectionState || pc.connectionState || 'connected',
            pc,
          });
          return copy;
        });
      };

      peerConnectionsRef.current.set(targetUserId, pc);
      return pc;
    };

    // 2. When another user joins: initiate WebRTC Offer
    const handleUserJoined = async (data: { userId: string; meetingId?: string }) => {
      if (data?.meetingId && data.meetingId !== meetingKey) return;
      const remoteUserId = data?.userId;
      if (!remoteUserId || remoteUserId === currentUserId) return;

      // Track attendance
      const dirUser = lookupDirectoryUser(remoteUserId);
      setRealAttendance((prev) => {
        const copy = new Map(prev);
        if (!copy.has(remoteUserId)) {
          copy.set(remoteUserId, {
            userId: remoteUserId,
            fullName: dirUser?.fullName || 'Người tham gia',
            studentCode: dirUser?.studentCode,
            studentProfileId: dirUser?.studentProfileId,
            role: dirUser?.role || 'MEMBER',
            joinedAt: new Date().toLocaleTimeString('vi-VN'),
            totalDurationMinutes: 1,
            status: 'PRESENT',
          });
        }
        return copy;
      });

      // Hiển thị placeholder tile ngay khi peer vào phòng (trước khi ontrack xong)
      setRemotePeers((prev) => {
        if (prev.has(remoteUserId)) return prev;
        const copy = new Map(prev);
        copy.set(remoteUserId, {
          userId: remoteUserId,
          user: dirUser,
          connectionState: 'connecting',
        });
        return copy;
      });

      // Nếu đã có kết nối cũ bị closed/failed -> dọn sạch trước khi tạo mới
      const oldPc = peerConnectionsRef.current.get(remoteUserId);
      if (oldPc && (oldPc.connectionState === 'failed' || oldPc.connectionState === 'closed')) {
        try {
          oldPc.close();
        } catch {}
        peerConnectionsRef.current.delete(remoteUserId);
        remoteStreamsRef.current.delete(remoteUserId);
      }

      // Create Offer
      const pc = createPeerConnection(remoteUserId);
      if (pc.signalingState !== 'stable') {
        return;
      }
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const localDesc = pc.localDescription || offer;
        socketService.emit('webrtc_offer', {
          meetingId: meetingKey,
          targetUserId: remoteUserId,
          sdp: { type: localDesc.type, sdp: localDesc.sdp },
        });
      } catch (err) {
        console.warn('Error creating WebRTC offer:', err);
      }
    };

    // 3. When receiving WebRTC Offer (có xử lý glare theo Perfect Negotiation)
    const handleWebRTCOffer = async (data: { fromUserId: string; sdp: any; meetingId: string }) => {
      if (data?.meetingId !== meetingKey || !data.fromUserId || data.fromUserId === currentUserId) return;

      const fromUserId = data.fromUserId;
      const pc = createPeerConnection(fromUserId);

      // Track attendance
      const dirUser = lookupDirectoryUser(fromUserId);
      setRealAttendance((prev) => {
        const copy = new Map(prev);
        if (!copy.has(fromUserId)) {
          copy.set(fromUserId, {
            userId: fromUserId,
            fullName: dirUser?.fullName || 'Người tham gia',
            studentCode: dirUser?.studentCode,
            studentProfileId: dirUser?.studentProfileId,
            role: dirUser?.role || 'MEMBER',
            joinedAt: new Date().toLocaleTimeString('vi-VN'),
            totalDurationMinutes: 1,
            status: 'PRESENT',
          });
        }
        return copy;
      });

      try {
        // Xử lý xung đột Offer đồng thời (glare): peer có userId nhỏ hơn đóng vai "polite"
        const isPolite = currentUserId < fromUserId;
        if (pc.signalingState !== 'stable') {
          if (!isPolite) {
            return;
          }
          await Promise.all([
            pc.setLocalDescription({ type: 'rollback' }),
            pc.setRemoteDescription(new RTCSessionDescription(data.sdp)),
          ]);
        } else {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        }

        // Drain pending candidates
        const pending = pendingCandidatesRef.current.get(fromUserId) || [];
        for (const cand of pending) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        pendingCandidatesRef.current.delete(fromUserId);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const localDesc = pc.localDescription || answer;
        socketService.emit('webrtc_answer', {
          meetingId: meetingKey,
          targetUserId: fromUserId,
          sdp: { type: localDesc.type, sdp: localDesc.sdp },
        });
      } catch (err) {
        console.warn('Error handling WebRTC offer:', err);
      }
    };

    // 4. When receiving WebRTC Answer
    const handleWebRTCAnswer = async (data: { fromUserId: string; sdp: any; meetingId: string }) => {
      if (data?.meetingId !== meetingKey || !data.fromUserId) return;

      const fromUserId = data.fromUserId;
      const pc = peerConnectionsRef.current.get(fromUserId);
      if (pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));

          // Drain pending candidates
          const pending = pendingCandidatesRef.current.get(fromUserId) || [];
          for (const cand of pending) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingCandidatesRef.current.delete(fromUserId);
        } catch (err) {
          console.warn('Error applying remote description:', err);
        }
      }
    };

    // 5. When receiving ICE candidate
    const handleIceCandidate = async (data: { fromUserId: string; candidate: any; meetingId: string }) => {
      if (data?.meetingId !== meetingKey || !data.fromUserId) return;

      const fromUserId = data.fromUserId;
      const pc = peerConnectionsRef.current.get(fromUserId);

      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (err) {
          console.warn('Error adding ICE candidate:', err);
        }
      } else {
        const queue = pendingCandidatesRef.current.get(fromUserId) || [];
        queue.push(data.candidate);
        pendingCandidatesRef.current.set(fromUserId, queue);
      }
    };

    // 6. When a user leaves
    const handleUserLeft = (data: { userId: string; meetingId?: string }) => {
      if (data?.meetingId && data.meetingId !== meetingKey) return;
      const leftUserId = data?.userId;
      if (!leftUserId) return;

      const pc = peerConnectionsRef.current.get(leftUserId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(leftUserId);
      }
      remoteStreamsRef.current.delete(leftUserId);

      setRemotePeers((prev) => {
        const copy = new Map(prev);
        copy.delete(leftUserId);
        return copy;
      });

      // Update attendance record with left time
      setRealAttendance((prev) => {
        const copy = new Map(prev);
        const existing = copy.get(leftUserId);
        if (existing) {
          const totalMins = Math.max(1, Math.round(durationSecondsRef.current / 60));
          copy.set(leftUserId, {
            ...existing,
            leftAt: new Date().toLocaleTimeString('vi-VN'),
            totalDurationMinutes: totalMins,
            status: totalMins >= 10 ? 'PRESENT' : totalMins >= 5 ? 'LATE' : 'ABSENT',
          });
        }
        return copy;
      });
    };

    // 7. Interactive Hand Raising
    const handleHandRaised = (data: { userId: string; userName: string; meetingId?: string }) => {
      if (data?.meetingId && data.meetingId !== meetingKey) return;
      setHandsQueue((prev) => {
        if (prev.some((h) => h.userId === data.userId)) return prev;
        return [
          ...prev,
          {
            userId: data.userId,
            userName: data.userName,
            raisedAt: new Date().toLocaleTimeString('vi-VN'),
          },
        ];
      });
    };

    const handleHandLowered = (data: { userId: string; meetingId?: string }) => {
      if (data?.meetingId && data.meetingId !== meetingKey) return;
      setHandsQueue((prev) => prev.filter((h) => h.userId !== data.userId));
      if (data.userId === user?.id) {
        setHasRaisedHand(false);
      }
    };

    // Helper xác thực người gửi lệnh điều hành (chặn spoof từ STUDENT)
    const isAuthorizedControlSender = (senderId?: string): boolean => {
      if (!senderId) return false;
      const sid = String(senderId);
      const senderUser = directoryUsersRef.current.find((u) => u.id === sid);
      if (senderUser && String(senderUser.role || '').toUpperCase() === 'STUDENT') {
        return false;
      }
      if (resolvedHostIdRef.current && sid === String(resolvedHostIdRef.current)) return true;
      if (teamOwnerId && sid === String(teamOwnerId)) return true;
      if (senderUser && String(senderUser.role || '').toUpperCase() === 'ADMIN') return true;
      return false;
    };

    // 8. Forced Mute
    const handleForceMuted = (payload?: any) => {
      if (payload?.meetingId && payload.meetingId !== meetingKey) return;
      const senderId = payload?.byHostId || payload?.senderId;
      if (senderId && !isAuthorizedControlSender(senderId)) {
        return;
      }
      setIsMuteForced(true);
      if (!isHostRef.current) {
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
        }
        setIsMicOn(false);
        showTeamsToast('info', 'Chủ tọa đã tắt micro của toàn bộ phòng họp.');
      }
    };

    // 9. Live Poll (chuẩn hóa payload & chống crash options.map)
    const handleNewPoll = (rawPoll: any) => {
      const poll = rawPoll?.poll ?? rawPoll?.pollData ?? rawPoll;
      const incomingMeetingId = rawPoll?.meetingId || poll?.meetingId;
      if (incomingMeetingId && incomingMeetingId !== meetingKey) return;
      if (!poll || !Array.isArray(poll.options) || poll.options.length === 0) return;

      setActivePoll(poll as LivePoll);
      setShowPollModal(true);
    };

    // 10. Whiteboard & Real-time Control Packets (cách ly tuyệt đối theo meetingKey)
    const handleWhiteboardStroke = (rawStroke: any) => {
      const packet = rawStroke?.strokeData?.stroke || rawStroke?.stroke || rawStroke;
      if (!packet) return;

      const incomingMeetingId =
        rawStroke?.meetingId ||
        packet?.meetingId ||
        rawStroke?.strokeData?.meetingId;
      if (incomingMeetingId && incomingMeetingId !== meetingKey) return;

      const controlSenderId = packet.senderId || rawStroke?.userId;

      if (packet.__controlType === 'MEETING_ENDED') {
        if (!isAuthorizedControlSender(controlSenderId)) {
          return;
        }
        addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);
        showTeamsToast('warning', 'Chủ phòng đã kết thúc buổi họp.');
        handleLeaveRoom();
        return;
      }

      if (packet.__controlType === 'SCREEN_SHARE_TOGGLE') {
        setRemotePresenterId(packet.presenterId || null);
        return;
      }

      if (packet.__controlType === 'CHAT_LOCK_TOGGLE') {
        if (!isAuthorizedControlSender(controlSenderId)) {
          return;
        }
        setIsMeetingChatLocked(Boolean(packet.isChatLocked));
        return;
      }

      if (packet.__controlType === 'MUTE_FORCED_TOGGLE') {
        if (!isAuthorizedControlSender(controlSenderId)) {
          return;
        }
        const isForced = Boolean(packet.isMuteForced);
        setIsMuteForced(isForced);
        if (isForced && !isHostRef.current) {
          if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = false));
          }
          setIsMicOn(false);
          showTeamsToast('info', 'Chủ tọa đã tắt micro của toàn bộ phòng họp.');
        }
        return;
      }

      if (packet.__controlType === 'MEETING_CHAT_MSG' && packet.message) {
        const incoming = packet.message;
        setMeetingMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
        return;
      }

      if (packet.__controlType === 'POLL_VOTE_UPDATE' && packet.pollId) {
        if (packet.results && typeof packet.results === 'object') {
          setActivePoll((prev) => {
            if (!prev || prev.id !== packet.pollId) return prev;
            return {
              ...prev,
              results: packet.results,
              totalVotes:
                typeof packet.totalVotes === 'number'
                  ? packet.totalVotes
                  : Object.values(packet.results as Record<string, number>).reduce(
                      (acc, n) => acc + Number(n || 0),
                      0
                    ),
            };
          });
        } else if (packet.option) {
          setActivePoll((prev) => {
            if (!prev || prev.id !== packet.pollId) return prev;
            const currentVotes = prev.results?.[packet.option] || 0;
            return {
              ...prev,
              results: {
                ...(prev.results || {}),
                [packet.option]: currentVotes + 1,
              },
              totalVotes: (prev.totalVotes || 0) + 1,
            };
          });
        }
        return;
      }

      // Drawing strokes on Whiteboard canvas (lưu lại vào whiteboardStrokes để không mất khi đóng/mở bảng)
      if (typeof packet.prevX === 'number' && typeof packet.currX === 'number') {
        const strokeItem: WhiteboardStroke = {
          prevX: packet.prevX,
          prevY: packet.prevY,
          currX: packet.currX,
          currY: packet.currY,
          color: packet.color || '#6366f1',
          width: packet.width || 3,
        };
        setWhiteboardStrokes((prev) => [...prev, strokeItem]);

        if (!canvasRef.current) return;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;

        ctx.beginPath();
        ctx.moveTo(strokeItem.prevX, strokeItem.prevY);
        ctx.lineTo(strokeItem.currX, strokeItem.currY);
        ctx.strokeStyle = strokeItem.color;
        ctx.lineWidth = strokeItem.width;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    };

    // Đồng bộ cập nhật phiếu bầu qua sự kiện live_poll_vote (BroadcastChannel / Socket)
    const handlePollVoteEvent = (data: {
      meetingId?: string;
      pollId?: string;
      option?: string;
      results?: Record<string, number>;
      totalVotes?: number;
    }) => {
      if (data?.meetingId && data.meetingId !== meetingKey) return;
      if (!data?.pollId) return;
      setActivePoll((prev) => {
        if (!prev || prev.id !== data.pollId) return prev;
        if (data.results && typeof data.results === 'object') {
          return {
            ...prev,
            results: data.results,
            totalVotes:
              typeof data.totalVotes === 'number'
                ? data.totalVotes
                : Object.values(data.results).reduce((acc, n) => acc + Number(n || 0), 0),
          };
        }
        if (data.option) {
          const currentVotes = prev.results?.[data.option] || 0;
          return {
            ...prev,
            results: {
              ...(prev.results || {}),
              [data.option]: currentVotes + 1,
            },
            totalVotes: (prev.totalVotes || 0) + 1,
          };
        }
        return prev;
      });
    };

    // 11. Tự đồng bộ lại phòng họp khi Socket.IO kết nối / kết nối lại sau rớt mạng
    const handleSocketReconnect = async () => {
      setIsSocketOnline(true);
      if (duplicateTabRef.current) return;
      socketService.emit('join_meeting', meetingKey);
      if (realMeetingUuid) {
        try {
          const res = await teamsService.getMeetingDetail(realMeetingUuid);
          const detail = res.data?.data;
          if (detail?.status === 'ENDED') {
            addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);
            showTeamsToast('warning', 'Chủ phòng đã kết thúc buổi họp.');
            handleLeaveRoom();
            return;
          }
          if (detail) {
            if (detail.hostId) setResolvedHostId(String(detail.hostId));
            setIsMuteForced(Boolean(detail.isMuteForced));
            if (detail.whiteboardData?.isChatLocked !== undefined) {
              setIsMeetingChatLocked(Boolean(detail.whiteboardData.isChatLocked));
            }
          }
        } catch {
          // ignore reconnect sync errors
        }
      }
    };

    const handleSocketDisconnect = () => {
      setIsSocketOnline(false);
    };

    // Register all socket listeners TRƯỚC khi emit join_meeting để không bao giờ bỏ lỡ Offer
    socketService.on('connect', handleSocketReconnect);
    socketService.on('disconnect', handleSocketDisconnect);
    socketService.on('user_joined_meeting', handleUserJoined);
    socketService.on('webrtc_offer', handleWebRTCOffer);
    socketService.on('webrtc_answer', handleWebRTCAnswer);
    socketService.on('webrtc_ice_candidate', handleIceCandidate);
    socketService.on('user_left_meeting', handleUserLeft);
    socketService.on('hand_raised', handleHandRaised);
    socketService.on('hand_lowered', handleHandLowered);
    socketService.on('force_muted_by_host', handleForceMuted);
    socketService.on('new_live_poll', handleNewPoll);
    socketService.on('live_poll_vote', handlePollVoteEvent);
    socketService.on('whiteboard_stroke', handleWhiteboardStroke);

    // Emit join_meeting ngay sau khi đã gắn đầy đủ listener (nếu socket chưa connected thì handleSocketReconnect sẽ tự emit khi nối xong)
    if (socketService.connected) {
      socketService.emit('join_meeting', meetingKey);
    }

    return () => {
      if (!duplicateTabRef.current) {
        socketService.emit('leave_meeting', meetingKey);
      }

      socketService.off('connect', handleSocketReconnect);
      socketService.off('disconnect', handleSocketDisconnect);
      socketService.off('user_joined_meeting', handleUserJoined);
      socketService.off('webrtc_offer', handleWebRTCOffer);
      socketService.off('webrtc_answer', handleWebRTCAnswer);
      socketService.off('webrtc_ice_candidate', handleIceCandidate);
      socketService.off('user_left_meeting', handleUserLeft);
      socketService.off('hand_raised', handleHandRaised);
      socketService.off('hand_lowered', handleHandLowered);
      socketService.off('force_muted_by_host', handleForceMuted);
      socketService.off('new_live_poll', handleNewPoll);
      socketService.off('live_poll_vote', handlePollVoteEvent);
      socketService.off('whiteboard_stroke', handleWhiteboardStroke);

      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
      pendingCandidatesRef.current.clear();
      remoteStreamsRef.current.clear();
    };
  }, [isJoined, duplicateTabWarning, meetingKey, currentUserId]);

  // Nếu localStream sẵn sàng SAU khi đã có PeerConnection (ví dụ user bấm vào phòng trước khi cấp quyền cam/mic), tự động gắn track và renegotiate
  useEffect(() => {
    if (!isJoined || !localStream || peerConnectionsRef.current.size === 0) return;

    peerConnectionsRef.current.forEach(async (pc, targetUserId) => {
      if (pc.connectionState === 'closed' || pc.signalingState !== 'stable') return;
      const existingTrackIds = new Set(
        pc.getSenders().map((s) => s.track?.id).filter(Boolean)
      );
      let added = false;
      localStream.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, localStream);
          added = true;
        }
      });
      if (added) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          const localDesc = pc.localDescription || offer;
          socketService.emit('webrtc_offer', {
            meetingId: meetingKey,
            targetUserId,
            sdp: { type: localDesc.type, sdp: localDesc.sdp },
          });
        } catch (err) {
          console.warn('[WebRTC] Late localStream renegotiation error:', err);
        }
      }
    });
  }, [localStream, isJoined, meetingKey]);

  // Load ERP Schedules for Teacher Roll Call
  useEffect(() => {
    if (isHost) {
      academicService
        .getSchedule()
        .then((res: any) => {
          const list = res.data || [];
          setSchedules(list);
          if (list.length > 0) {
            setSelectedScheduleId(list[0].id);
          }
        })
        .catch(() => {});
    }
  }, [isHost]);

  // Hardware toggles
  const handleToggleMic = () => {
    if (isMuteForced && !isHost) {
      showTeamsToast('warning', 'Micro đang bị khóa bởi chủ tọa.');
      return;
    }
    const next = !isMicOn;
    setIsMicOn(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = next));
    }
  };

  const handleToggleCamera = () => {
    const next = !isCameraOn;
    setIsCameraOn(next);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = next));
    }
  };

  // Helper: Stop screen share and restore camera track
  const stopScreenShareAndRestoreCamera = () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setIsScreenSharing(false);

    // Khôi phục video track từ Camera cho toàn bộ PeerConnection
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    peerConnectionsRef.current.forEach((pc) => {
      const videoSender = pc
        .getSenders()
        .find((s) => s.track?.kind === 'video' || !s.track);
      if (videoSender && camTrack) {
        videoSender.replaceTrack(camTrack).catch(() => {});
      }
    });

    // Gán lại srcObject cho khung video local
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }

    // Báo cho các máy khác trong phòng biết đã dừng chia sẻ màn hình
    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: { __controlType: 'SCREEN_SHARE_TOGGLE', presenterId: null },
    });
  };

  // Screen sharing with replaceTrack
  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShareAndRestoreCamera();
    } else {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });

        screenStreamRef.current = displayStream;
        setScreenStream(displayStream);
        setIsScreenSharing(true);

        const screenTrack = displayStream.getVideoTracks()[0];
        const screenAudioTrack = displayStream.getAudioTracks()[0];

        // Replace track hoặc addTrack + chủ động Renegotiation cho các peer (kể cả khi máy không có webcam trước đó)
        const renegotiationTasks: Promise<void>[] = [];
        peerConnectionsRef.current.forEach((pc, targetUserId) => {
          let needsRenegotiation = false;
          const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(screenTrack).catch(() => {});
          } else {
            pc.addTrack(screenTrack, displayStream);
            needsRenegotiation = true;
          }

          if (screenAudioTrack) {
            pc.addTrack(screenAudioTrack, displayStream);
            needsRenegotiation = true;
          }

          if (needsRenegotiation) {
            renegotiationTasks.push(
              (async () => {
                try {
                  const offer = await pc.createOffer();
                  await pc.setLocalDescription(offer);
                  socketService.emit('webrtc_offer', {
                    meetingId: meetingKey,
                    targetUserId,
                    sdp: offer,
                  });
                } catch (err) {
                  console.warn('Screen share renegotiation error:', err);
                }
              })()
            );
          }
        });
        await Promise.allSettled(renegotiationTasks);

        screenTrack.onended = () => {
          stopScreenShareAndRestoreCamera();
        };

        socketService.emit('whiteboard_draw', {
          meetingId: meetingKey,
          stroke: { __controlType: 'SCREEN_SHARE_TOGGLE', presenterId: user?.id, meetingId: meetingKey },
        });
      } catch (err) {
        console.warn('Screen share cancelled:', err);
        setIsScreenSharing(false);
      }
    }
  };

  // Toggle 2 chiều: Cấm chat / Mở lại chat (Host) — KHÔNG xóa strokes của Whiteboard
  const handleToggleMeetingChatLock = async () => {
    if (!isHost) return;
    const nextLocked = !isMeetingChatLocked;
    setIsMeetingChatLocked(nextLocked);

    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: {
        __controlType: 'CHAT_LOCK_TOGGLE',
        isChatLocked: nextLocked,
        senderId: currentUserId,
        meetingId: meetingKey,
      },
    });

    if (realMeetingUuid) {
      teamsService
        .updateWhiteboard(realMeetingUuid, {
          isChatLocked: nextLocked,
          strokes: whiteboardStrokesRef.current,
        } as any)
        .catch(() => {});
    }
  };

  // Toggle 2 chiều: Tắt mic toàn phòng / Mở lại mic (Host)
  const handleToggleMuteAll = async () => {
    if (!isHost) return;
    const nextMuted = !isMuteForced;
    setIsMuteForced(nextMuted);
    if (nextMuted) {
      socketService.emit('mute_all_forced', { meetingId: meetingKey, byHostId: currentUserId });
    }
    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: {
        __controlType: 'MUTE_FORCED_TOGGLE',
        isMuteForced: nextMuted,
        senderId: currentUserId,
      },
    });
    if (realMeetingUuid) {
      teamsService.moderateMeeting(realMeetingUuid, { isMuteForced: nextMuted }).catch(() => {});
    }
  };

  // Send meeting chat message
  const handleSendMeetingChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingChatInput.trim()) return;
    if (isMeetingChatLocked && !isHost) {
      showTeamsToast('warning', 'Chủ phòng đã cấm chat.');
      return;
    }

    const msgItem = {
      id: `m-chat-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      senderId: user?.id || 'guest',
      senderName: getUserDisplayName(user),
      senderRole: user?.role || 'MEMBER',
      content: meetingChatInput.trim(),
      createdAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMeetingMessages((prev) => [...prev, msgItem]);
    setMeetingChatInput('');

    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: {
        __controlType: 'MEETING_CHAT_MSG',
        meetingId: meetingKey,
        message: msgItem,
      },
    });
  };

  // Raise / Lower hand
  const handleToggleRaiseHand = async () => {
    const displayName = getUserDisplayName(user);
    if (!hasRaisedHand) {
      setHasRaisedHand(true);
      socketService.emit('raise_hand', {
        meetingId: meetingKey,
        userName: displayName,
      });
    } else {
      setHasRaisedHand(false);
      try {
        await teamsService.lowerHand(meeting.id);
      } catch {
        // fallback
      }
      socketService.emit('lower_hand', {
        meetingId: meetingKey,
        userId: user?.id,
        userName: displayName,
      });
      setHandsQueue((prev) =>
        prev.filter((h) => h.userId !== user?.id && h.userName !== displayName)
      );
    }
  };

  // Whiteboard drawing (Chỉ Host mới được phép vẽ; scale tọa độ chuẩn theo kích thước Canvas)
  const getScaledCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleStartDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isHost) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    const { x, y } = getScaledCanvasCoords(e);
    lastDrawPos.current = { x, y };
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isHost || !isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x: currX, y: currY } = getScaledCanvasCoords(e);
    const strokeItem: WhiteboardStroke = {
      prevX: lastDrawPos.current.x,
      prevY: lastDrawPos.current.y,
      currX,
      currY,
      color: penColor,
      width: penWidth,
    };

    ctx.beginPath();
    ctx.moveTo(strokeItem.prevX, strokeItem.prevY);
    ctx.lineTo(strokeItem.currX, strokeItem.currY);
    ctx.strokeStyle = strokeItem.color;
    ctx.lineWidth = strokeItem.width;
    ctx.lineCap = 'round';
    ctx.stroke();

    setWhiteboardStrokes((prev) => [...prev, strokeItem]);

    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: {
        ...strokeItem,
        meetingId: meetingKey,
      },
    });

    lastDrawPos.current = { x: currX, y: currY };
  };

  const handleEndDraw = () => {
    setIsDrawing(false);
  };

  // Leave Room
  const handleLeaveRoom = () => {
    if (!duplicateTabRef.current) {
      socketService.emit('leave_meeting', meetingKey);
    }
    cleanupMediaAndConnections();
    onLeave();
  };

  // Confirm End Meeting by Host
  const handleConfirmEndMeeting = async () => {
    if (!isHost) {
      showTeamsToast('warning', 'Chỉ chủ tọa mới có quyền kết thúc buổi họp.');
      return;
    }
    setEndingMeeting(true);
    try {
      if (realMeetingUuid) {
        const trimmedUrl = recordingUrl.trim();
        const validUrl =
          trimmedUrl.startsWith('http://') || trimmedUrl.startsWith('https://')
            ? trimmedUrl
            : undefined;
        await teamsService.endMeeting(
          realMeetingUuid,
          validUrl ? { recordingUrl: validUrl } : {}
        );
      }
    } catch (err) {
      console.warn('End meeting API warning:', err);
    }

    // Lưu vào danh sách phòng đã kết thúc theo userId
    addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);

    // Phát tín hiệu Socket đóng phòng tức thì cho toàn bộ người tham gia
    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: { __controlType: 'MEETING_ENDED', senderId: currentUserId },
    });

    setEndingMeeting(false);
    handleLeaveRoom();
  };

  // Save Recording URL to DB
  const handleSaveRecording = async () => {
    if (!recordingUrl.trim()) return;
    setSavingRecording(true);
    try {
      await teamsService.updateRecordings(meeting.id, [
        {
          title: `Bản ghi buổi học: ${meeting.title}`,
          url: recordingUrl.trim(),
          duration: `${Math.max(1, Math.round(durationSeconds / 60))} phút`,
        },
      ]);
      setSavedRecordingSuccess(true);
      setTimeout(() => setSavedRecordingSuccess(false), 3000);
    } catch (err: any) {
      console.warn('Could not save recording:', err);
    }
    setSavingRecording(false);
  };

  // Save ERP Roll Call to DB
  const handleSaveRollCall = async () => {
    if (!selectedScheduleId) {
      setRollCallError('Vui lòng chọn Buổi học trong lịch ERP');
      return;
    }

    setSavingRollCall(true);
    setRollCallMessage(null);
    setRollCallError(null);

    const validStudentRecords = Array.from(realAttendance.values()).filter(
      (att) => Boolean(att.studentProfileId)
    );

    if (validStudentRecords.length === 0) {
      setRollCallError(
        'Không tìm thấy hồ sơ Sinh viên (Student ID) nào trong danh sách tham gia để đồng bộ điểm danh ERP.'
      );
      setSavingRollCall(false);
      return;
    }

    const attendanceRecords = validStudentRecords.map((att) => ({
      studentId: att.studentProfileId!,
      status: att.status as any,
      note: `Tham gia ${att.totalDurationMinutes} phút trong phiên WebRTC`,
    }));

    try {
      await teacherService.saveRollCall({
        scheduleId: selectedScheduleId,
        date: new Date().toISOString().split('T')[0],
        attendances: attendanceRecords.map((r) => ({
          studentId: r.studentId,
          status: r.status,
          notes: r.note,
        })),
        attendanceRecords,
      });
      setRollCallMessage('Đã đồng bộ kết quả điểm danh vào hệ thống ERP thành công!');
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Lỗi khi lưu điểm danh vào ERP';
      setRollCallError(msg);
    }
    setSavingRollCall(false);
  };

  const handleVotePoll = async (option: string) => {
    setUserVotedOption(option);
    if (!activePoll) return;

    let syncedResults: Record<string, number> | null = null;
    let syncedTotalVotes: number | null = null;

    if (UUID_REGEX.test(activePoll.id)) {
      try {
        await teamsService.votePoll(activePoll.id, option);
        const res = await teamsService.getPollResults(activePoll.id);
        const resultData = res.data?.data;
        if (resultData?.distribution && typeof resultData.distribution === 'object') {
          syncedResults = resultData.distribution;
          syncedTotalVotes =
            typeof resultData.totalVotes === 'number'
              ? resultData.totalVotes
              : Object.values(resultData.distribution as Record<string, number>).reduce(
                  (acc, n) => acc + Number(n || 0),
                  0
                );
        }
      } catch (err) {
        console.warn('Vote poll API warning:', err);
      }
    }

    const currentVotes = activePoll.results?.[option] || 0;
    const nextResults = syncedResults || {
      ...(activePoll.results || {}),
      [option]: currentVotes + 1,
    };
    const nextTotalVotes =
      syncedTotalVotes !== null ? syncedTotalVotes : (activePoll.totalVotes || 0) + 1;

    setActivePoll({
      ...activePoll,
      results: nextResults,
      totalVotes: nextTotalVotes,
    });

    // Đồng bộ kết quả phiếu bầu realtime cho tất cả người tham gia trong phòng
    socketService.emit('live_poll_vote', {
      meetingId: meetingKey,
      pollId: activePoll.id,
      option,
      results: nextResults,
      totalVotes: nextTotalVotes,
    });
    socketService.emit('whiteboard_draw', {
      meetingId: meetingKey,
      stroke: {
        __controlType: 'POLL_VOTE_UPDATE',
        meetingId: meetingKey,
        pollId: activePoll.id,
        option,
        results: nextResults,
        totalVotes: nextTotalVotes,
      },
    });
  };

  const handleCreatePollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost) return;
    if (!newPollQuestion.trim()) return;
    const opts = newPollOptions.map((o) => o.trim()).filter(Boolean);
    if (opts.length < 2) return;

    let realPollId = `poll-${Date.now()}`;
    if (realMeetingUuid) {
      try {
        const res = await teamsService.createPoll(realMeetingUuid, {
          question: newPollQuestion.trim(),
          options: opts,
        });
        if (res.data?.data?.id) {
          realPollId = String(res.data.data.id);
        }
      } catch (err: any) {
        showTeamsToast(
          'error',
          err.response?.data?.message || err.message || 'Không thể lưu bình chọn vào cơ sở dữ liệu.'
        );
        return;
      }
    }

    const pollData: LivePoll = {
      id: realPollId,
      meetingId: meetingKey,
      question: newPollQuestion.trim(),
      options: opts,
      results: opts.reduce((acc, opt) => ({ ...acc, [opt]: 0 }), {}),
      totalVotes: 0,
      isActive: true,
    };

    socketService.emit('live_poll_started', {
      meetingId: meetingKey,
      poll: pollData,
    });

    setActivePoll(pollData);
    setUserVotedOption(null);
    setShowCreatePollModal(false);
    setShowPollModal(true);
    setNewPollQuestion('');
    setNewPollOptions(['', '', '']);
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Join meeting from Pre-join screen with ended status & passcode check
  const handleJoinMeetingPrejoin = async () => {
    if (joiningMeeting || duplicateTabWarning) return;

    const expectedPass = requiredPasscode.trim();
    if (expectedPass && !isHost && prejoinPasscode.trim() !== expectedPass) {
      setPrejoinPasscodeError('Mật khẩu phòng họp không chính xác. Vui lòng nhập lại.');
      return;
    }

    setJoiningMeeting(true);
    try {
      if (realMeetingUuid) {
        const res = await teamsService.getMeetingDetail(realMeetingUuid);
        const detail = res.data?.data;
        if (detail?.hostId) {
          setResolvedHostId(String(detail.hostId));
        }
        if (detail?.passcode && !isHost && prejoinPasscode.trim() !== String(detail.passcode).trim()) {
          setRequiredPasscode(String(detail.passcode));
          setPrejoinPasscodeError('Phòng họp này yêu cầu mật khẩu. Vui lòng nhập mật khẩu để tham gia.');
          setJoiningMeeting(false);
          return;
        }
        if (detail?.status === 'ENDED') {
          addEndedMeetings([meetingKey, meeting.id, realMeetingUuid], currentUserId);
          showTeamsToast('warning', 'Buổi họp này đã kết thúc và không thể tham gia lại.');
          onLeave();
          return;
        }
        if (detail?.isMuteForced) {
          setIsMuteForced(true);
        }
        await teamsService.joinMeeting(realMeetingUuid).catch(() => {});
      }
      setIsJoined(true);
    } catch {
      setIsJoined(true);
    } finally {
      setJoiningMeeting(false);
    }
  };

  // ============================================================
  // PRE-JOIN SCREEN
  // ============================================================
  if (!isJoined) {
    return (
      <div className="fixed inset-0 z-50 bg-[#111827] text-white flex flex-col items-center justify-center p-6 select-none animate-in fade-in">
        <div className="w-full max-w-xl rounded-3xl bg-[#1f2937] border border-gray-800 p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-1">
            <span className="rounded-full bg-violet-500/20 text-violet-300 px-3 py-1 text-xs font-bold uppercase tracking-wider">
              Kiểm Tra Thiết Bị Trước Khi Vào
            </span>
            <h2 className="text-xl font-bold text-white pt-2">{meeting.title}</h2>
            <p className="text-xs text-gray-400 font-mono">
              Mã phòng: <span className="text-emerald-400 font-bold">{meetingKey}</span>
            </p>
          </div>

          {/* Camera preview */}
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-gray-700">
            {isCameraOn && localStream ? (
              <video
                ref={prejoinVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-gray-500">
                <VideoOff className="h-12 w-12 mb-2 text-gray-600" />
                <span className="text-xs">Camera đang tắt</span>
              </div>
            )}

            {/* Mic Volume Level Bar */}
            <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs">
              <Mic className={`h-4 w-4 ${isMicOn && audioVolume > 5 ? 'text-emerald-400 animate-pulse' : 'text-gray-400'}`} />
              <div className="flex-1 bg-gray-700 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full transition-all duration-75"
                  style={{ width: `${Math.min(100, isMicOn ? audioVolume * 2.5 : 0)}%` }}
                />
              </div>
              <span className="text-[10px] text-gray-300 font-mono w-10 text-right">
                {isMicOn ? `${audioVolume}%` : 'Tắt'}
              </span>
            </div>
          </div>

          {/* Device Controls */}
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={handleToggleMic}
              className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-bold transition cursor-pointer shadow-md ${
                isMicOn ? 'bg-gray-800 text-white hover:bg-gray-700' : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {isMicOn ? <Mic className="h-4 w-4 text-emerald-400" /> : <MicOff className="h-4 w-4" />}
              <span>{isMicOn ? 'Micro Bật' : 'Micro Tắt'}</span>
            </button>

            <button
              onClick={handleToggleCamera}
              className={`flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-bold transition cursor-pointer shadow-md ${
                isCameraOn ? 'bg-gray-800 text-white hover:bg-gray-700' : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {isCameraOn ? <VideoIcon className="h-4 w-4 text-emerald-400" /> : <VideoOff className="h-4 w-4" />}
              <span>{isCameraOn ? 'Camera Bật' : 'Camera Tắt'}</span>
            </button>
          </div>

          {mediaError && (
            <div className="rounded-xl bg-amber-500/20 border border-amber-500/30 p-3 text-xs text-amber-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-between pt-2">
            <button
              onClick={() => {
                cleanupMediaAndConnections();
                onLeave();
              }}
              className="rounded-xl border border-gray-700 px-5 py-2.5 text-xs font-semibold text-gray-400 hover:text-white hover:bg-gray-800 transition cursor-pointer"
            >
              Quay Lại
            </button>

            <button
              onClick={handleJoinMeetingPrejoin}
              disabled={joiningMeeting || duplicateTabWarning}
              className="rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed px-7 py-3 text-sm font-bold text-white shadow-lg transition cursor-pointer flex items-center gap-2"
            >
              <CheckCircle className="h-5 w-5" />
              <span>
                {duplicateTabWarning
                  ? 'Đang Mở Ở Tab Khác'
                  : joiningMeeting
                  ? 'Đang kiểm tra phòng...'
                  : 'Tham Gia Cuộc Họp Ngay'}
              </span>
            </button>
          </div>

          {duplicateTabWarning && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 p-4 text-left flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-amber-300">Phát hiện trùng phiên phòng họp</p>
                <p className="mt-0.5 text-amber-200/90">
                  Tài khoản của bạn đã tham gia phòng họp này ở một tab trình duyệt khác. Vui lòng quay lại tab đang mở để tránh xung đột WebRTC và ngắt âm thanh/video.
                </p>
              </div>
            </div>
          )}

          {/* Passcode input on prejoin if meeting requires passcode and user is not host */}
          {requiredPasscode && !isHost && (
            <div className="rounded-2xl bg-gray-800/80 border border-gray-700 p-4 space-y-2 text-left">
              <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                <span>Phòng họp yêu cầu mật khẩu</span>
              </label>
              <input
                type="password"
                value={prejoinPasscode}
                onChange={(e) => {
                  setPrejoinPasscode(e.target.value);
                  setPrejoinPasscodeError(null);
                }}
                placeholder="Nhập mật khẩu phòng họp..."
                className="w-full rounded-xl border border-gray-600 bg-gray-900 px-3 py-2 text-xs text-white font-mono outline-none focus:border-emerald-500"
              />
              {prejoinPasscodeError && (
                <p className="text-[11px] text-rose-400 font-semibold">{prejoinPasscodeError}</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================
  // LIVE MEETING ROOM
  // ============================================================
  return (
    <div className="fixed inset-0 z-50 bg-[#111827] text-white flex flex-col animate-in fade-in select-none">
      {/* 1. TOP BAR */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-gray-800 bg-[#1f2937]/90 px-6 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span className="flex h-3 w-3 rounded-full bg-rose-500 animate-ping" />
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white leading-tight">{meeting.title}</h3>
              <span className="rounded bg-rose-500/20 text-rose-400 px-2 py-0.5 text-[10px] font-bold uppercase">
                WebRTC Live
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                  isSocketOnline
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300 animate-pulse'
                }`}
                title={
                  isSocketOnline
                    ? 'Đã kết nối máy chủ Realtime Socket.IO'
                    : 'Đang đánh thức / kết nối máy chủ Realtime (Render)...'
                }
              >
                {isSocketOnline ? 'Realtime: Online' : 'Đang kết nối Realtime...'}
              </span>
            </div>
            <p className="text-[11px] text-gray-400 font-mono">
              Phòng: <span className="text-emerald-400">{meetingKey}</span> • Thời gian: {formatTimer(durationSeconds)}
            </p>
          </div>
        </div>

        {/* Top actions */}
        <div className="flex items-center gap-3">
          {isMuteForced && (
            <span className="rounded-xl bg-rose-500/20 text-rose-300 px-2.5 py-1 text-xs font-bold border border-rose-500/40">
              Mic Lớp Đã Khóa
            </span>
          )}

          {handsQueue.length > 0 && (
            <button
              onClick={() => setShowHandsModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 text-amber-300 px-3 py-1.5 text-xs font-bold border border-amber-500/30 hover:bg-amber-500/30 transition cursor-pointer"
            >
              <Hand className="h-4 w-4" />
              <span>{handsQueue.length} người giơ tay</span>
            </button>
          )}

          {activePoll && (
            <button
              onClick={() => setShowPollModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-violet-600/30 text-violet-300 px-3 py-1.5 text-xs font-bold border border-violet-500/40 hover:bg-violet-600/40 transition cursor-pointer"
            >
              <Vote className="h-4 w-4" />
              <span>Bình Chọn Live</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 rounded-xl bg-gray-800 px-3 py-1.5 text-xs text-gray-300 font-medium">
            <Users className="h-4 w-4 text-gray-400" />
            <span>{1 + remotePeers.size} người trực tuyến</span>
          </div>
        </div>
      </header>

      {/* 2. MAIN CONTENT AREA (VIDEO GALLERY + CHAT DRAWER) */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left/Center: Video Gallery / Screen Share / Whiteboard */}
        <div className="flex-1 overflow-y-auto p-4 relative flex flex-col">
          {isScreenSharing && (
            <div className="relative rounded-2xl overflow-hidden bg-black border-2 border-violet-500 shadow-[0_0_25px_rgba(139,92,246,0.3)] mb-4 flex flex-col h-72 md:h-96 shrink-0">
              <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-xl bg-black/70 backdrop-blur-md px-3 py-1 text-xs text-white">
                <Share2 className="h-4 w-4 text-violet-400" />
                <span className="font-semibold">Màn hình đang chia sẻ của bạn</span>
              </div>
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain bg-black"
              />
            </div>
          )}

          {showWhiteboard ? (
            <div className="flex-1 bg-white rounded-2xl flex flex-col overflow-hidden text-gray-900 shadow-2xl min-h-[400px]">
              <div className="flex items-center justify-between border-b border-gray-200 px-4 py-2.5 bg-gray-50 text-xs">
                <span className="font-bold text-gray-800 flex items-center gap-1.5">
                  <PenTool className="h-4 w-4 text-violet-600" /> Bảng Trắng Tương Tác Trực Tuyến
                </span>

                <div className="flex items-center gap-2">
                  {isHost ? (
                    ['#6366f1', '#ef4444', '#10b981', '#f59e0b', '#000000'].map((c) => (
                      <button
                        key={c}
                        onClick={() => setPenColor(c)}
                        className={`h-5 w-5 rounded-full border-2 transition cursor-pointer ${
                          penColor === c ? 'border-gray-900 scale-125' : 'border-white'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))
                  ) : (
                    <span className="rounded-md bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-semibold">
                      Chế độ chỉ xem
                    </span>
                  )}
                  <button
                    onClick={() => setShowWhiteboard(false)}
                    className="rounded-lg bg-gray-200 hover:bg-gray-300 px-2 py-1 text-[11px] font-bold text-gray-700 cursor-pointer"
                  >
                    Đóng Bảng
                  </button>
                </div>
              </div>

              <canvas
                ref={canvasRef}
                width={1200}
                height={700}
                onMouseDown={isHost ? handleStartDraw : undefined}
                onMouseMove={isHost ? handleDraw : undefined}
                onMouseUp={isHost ? handleEndDraw : undefined}
                onMouseLeave={isHost ? handleEndDraw : undefined}
                className={`flex-1 bg-white w-full h-full touch-none ${
                  isHost ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Local Video Tile */}
              <div className="relative rounded-2xl overflow-hidden bg-gray-900 border-2 border-violet-500 shadow-md flex items-center justify-center min-h-[220px]">
                {isCameraOn && localStream ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4">
                    <div className="h-16 w-16 rounded-full bg-violet-600/30 text-violet-300 flex items-center justify-center text-xl font-bold mb-2">
                      {getUserDisplayName(user).charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs text-gray-400">Camera của bạn đang tắt</span>
                  </div>
                )}

                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  <span className="rounded-md bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                    Bạn {isHost && '(Chủ tọa)'}
                  </span>
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-xl text-xs">
                  <span className="font-semibold text-white truncate">
                    {getUserDisplayName(user)}
                  </span>
                  <div className="flex items-center gap-1.5 text-emerald-400">
                    {isMicOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5 text-rose-500" />}
                  </div>
                </div>
              </div>

              {/* Remote Peers */}
              {Array.from(remotePeers.values()).map((peer) => (
                <RemoteVideoTile
                  key={peer.userId}
                  peer={peer}
                  isPresenter={remotePresenterId === peer.userId}
                />
              ))}

              {/* Empty peers state */}
              {remotePeers.size === 0 && (
                <div className="rounded-2xl border border-dashed border-gray-800 bg-[#161e2e]/50 p-6 flex flex-col items-center justify-center text-center text-gray-400 min-h-[220px]">
                  <Users className="h-8 w-8 text-gray-600 mb-2" />
                  <p className="text-xs font-bold text-gray-300">Đang chờ người tham gia khác...</p>
                  <p className="text-[11px] text-gray-500 mt-1 max-w-xs">
                    Chia sẻ mã phòng <span className="font-mono text-emerald-400 font-bold">{meetingKey}</span> để mời người khác vào phòng.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: In-Meeting Chat Drawer */}
        {showMeetingChat && (
          <aside className="w-80 md:w-96 shrink-0 border-l border-gray-800 bg-[#1f2937] flex flex-col overflow-hidden animate-in slide-in-from-right-10 duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 shrink-0 bg-gray-900/60">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="h-4 w-4 text-violet-400 shrink-0" />
                <h4 className="text-xs font-bold text-white truncate">Trò Chuyện Phòng Họp</h4>
                <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold text-violet-300">
                  {meetingMessages.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {isHost && (
                  <button
                    onClick={handleToggleMeetingChatLock}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition cursor-pointer flex items-center gap-1 ${
                      isMeetingChatLocked
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-gray-800 text-gray-300 hover:bg-gray-700 border border-gray-700'
                    }`}
                  >
                    <Lock className="h-3 w-3" />
                    <span>{isMeetingChatLocked ? 'Mở lại chat' : 'Cấm chat'}</span>
                  </button>
                )}
                <button
                  onClick={() => setShowMeetingChat(false)}
                  className="rounded-lg p-1 text-gray-400 hover:text-white hover:bg-gray-800 transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages Scroll View */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {meetingMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 text-xs">
                  <MessageSquare className="h-8 w-8 text-gray-600 mb-2" />
                  <p className="font-semibold text-gray-400">Chưa có tin nhắn nào</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Hãy gửi câu hỏi hoặc trao đổi nhanh trong phiên họp!
                  </p>
                </div>
              ) : (
                meetingMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl bg-gray-800/80 p-2.5 space-y-1 text-xs border border-gray-700/60"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold text-white truncate">{msg.senderName}</span>
                        {msg.senderRole && (
                          <span
                            className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                              msg.senderRole === 'TEACHER'
                                ? 'bg-amber-500/20 text-amber-300'
                                : msg.senderRole === 'ADMIN'
                                ? 'bg-purple-500/20 text-purple-300'
                                : 'bg-indigo-500/20 text-indigo-300'
                            }`}
                          >
                            {msg.senderRole}
                          </span>
                        )}
                      </div>
                      <span className="text-gray-400 font-mono text-[9px]">{msg.createdAt}</span>
                    </div>
                    <p className="text-gray-200 text-xs leading-relaxed break-words whitespace-pre-wrap">
                      {msg.content}
                    </p>
                  </div>
                ))
              )}
              <div ref={meetingChatEndRef} />
            </div>

            {/* Drawer Input / Locked Notice */}
            <div className="border-t border-gray-800 p-3 bg-gray-900/40 shrink-0">
              {isMeetingChatLocked && !isHost ? (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-center text-xs text-rose-300 flex items-center justify-center gap-1.5 font-medium">
                  <Lock className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                  <span>🔒 Chủ phòng đã cấm chat. Vui lòng chờ mở lại chat.</span>
                </div>
              ) : (
                <form onSubmit={handleSendMeetingChat} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={meetingChatInput}
                    onChange={(e) => setMeetingChatInput(e.target.value)}
                    placeholder="Gửi tin nhắn trong phòng họp..."
                    className="flex-1 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={!meetingChatInput.trim()}
                    className="rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 px-3 py-2 text-xs font-bold text-white transition cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* 3. BOTTOM CONTROL DOCK */}
      <footer className="h-20 shrink-0 border-t border-gray-800 bg-[#1f2937]/95 px-6 flex items-center justify-between backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400 font-mono hidden sm:inline">
            PreSkool WebRTC • P2P Mesh
          </span>
        </div>

        {/* Center Dock Buttons */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <button
            onClick={handleToggleMic}
            disabled={isMuteForced && !isHost}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition ${
              isMuteForced && !isHost
                ? 'bg-rose-900/70 text-rose-300 opacity-60 cursor-not-allowed'
                : isMicOn
                ? 'bg-gray-800 hover:bg-gray-700 text-white cursor-pointer'
                : 'bg-rose-600 hover:bg-rose-700 text-white cursor-pointer'
            }`}
            title={
              isMuteForced && !isHost
                ? 'Giảng viên đã khóa micro toàn phòng'
                : isMicOn
                ? 'Tắt Micro'
                : 'Bật Micro'
            }
          >
            {isMicOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>

          <button
            onClick={handleToggleCamera}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition cursor-pointer ${
              isCameraOn ? 'bg-gray-800 hover:bg-gray-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
            }`}
            title={isCameraOn ? 'Tắt Camera' : 'Bật Camera'}
          >
            {isCameraOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>

          {/* Screen Share button - ONLY for Teacher/Host */}
          {isHost && (
            <button
              onClick={handleToggleScreenShare}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-xs font-bold transition cursor-pointer ${
                isScreenSharing
                  ? 'bg-violet-600 hover:bg-violet-700 text-white shadow-lg'
                  : 'bg-gray-800 hover:bg-gray-700 text-white'
              }`}
              title={isScreenSharing ? 'Dừng chia sẻ màn hình' : 'Chia sẻ màn hình'}
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden md:inline">
                {isScreenSharing ? 'Dừng chia sẻ' : 'Chia sẻ màn hình'}
              </span>
            </button>
          )}

          <button
            onClick={() => setShowWhiteboard(!showWhiteboard)}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition cursor-pointer ${
              showWhiteboard ? 'bg-violet-600 text-white' : 'bg-gray-800 hover:bg-gray-700 text-white'
            }`}
            title="Bảng trắng tương tác"
          >
            <PenTool className="h-5 w-5" />
          </button>

          <button
            onClick={handleToggleRaiseHand}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition cursor-pointer ${
              hasRaisedHand ? 'bg-amber-500 text-white' : 'bg-gray-800 hover:bg-gray-700 text-white'
            }`}
            title={hasRaisedHand ? 'Hạ tay' : 'Giơ tay phát biểu'}
          >
            <Hand className="h-5 w-5" />
          </button>

          {/* Meeting Chat Drawer Toggle Button */}
          <button
            onClick={() => setShowMeetingChat((prev) => !prev)}
            className={`relative flex h-12 items-center gap-2 rounded-2xl px-4 text-xs font-bold transition cursor-pointer ${
              showMeetingChat
                ? 'bg-violet-600 text-white'
                : 'bg-gray-800 hover:bg-gray-700 text-white'
            }`}
            title="Trò chuyện trong phòng họp"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="hidden md:inline">Trò Chuyện</span>
            {meetingMessages.length > 0 && (
              <span className="rounded-full bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.2">
                {meetingMessages.length}
              </span>
            )}
          </button>

          {/* Host Direct Toggle: Cấm chat / Mở lại chat */}
          {isHost && (
            <button
              onClick={handleToggleMeetingChatLock}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-xs font-bold transition cursor-pointer ${
                isMeetingChatLocked
                  ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md'
                  : 'bg-gray-800 hover:bg-gray-700 text-gray-300'
              }`}
              title={
                isMeetingChatLocked
                  ? 'Mở lại quyền chat cho sinh viên'
                  : 'Tạm thời cấm sinh viên chat trong phòng'
              }
            >
              <Lock className="h-4 w-4" />
              <span className="hidden lg:inline">
                {isMeetingChatLocked ? 'Mở lại chat' : 'Cấm chat'}
              </span>
            </button>
          )}

          {/* Host Direct Toggle: Tắt mic toàn phòng / Mở lại mic */}
          {isHost && (
            <button
              onClick={handleToggleMuteAll}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-xs font-bold transition cursor-pointer ${
                isMuteForced
                  ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-md'
                  : 'bg-gray-800 hover:bg-gray-700 text-gray-300'
              }`}
              title={
                isMuteForced
                  ? 'Mở lại micro cho toàn bộ phòng họp'
                  : 'Tắt micro toàn bộ phòng họp'
              }
            >
              {isMuteForced ? (
                <MicOff className="h-4 w-4 text-white" />
              ) : (
                <Mic className="h-4 w-4 text-gray-300" />
              )}
              <span className="hidden lg:inline">
                {isMuteForced ? 'Mở lại mic' : 'Tắt mic toàn phòng'}
              </span>
            </button>
          )}

          {isHost && (
            <button
              onClick={() => setShowModerationModal(true)}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-800 hover:bg-gray-700 text-white transition cursor-pointer"
              title="Quyền điều hành của Host"
            >
              <ShieldAlert className="h-5 w-5 text-amber-400" />
            </button>
          )}

          {/* Leave / End button */}
          {isHost ? (
            <button
              onClick={() => setShowEndMeetingModal(true)}
              className="flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-700 px-5 py-3 text-xs font-bold text-white shadow-lg transition cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Kết Thúc</span>
            </button>
          ) : (
            <button
              onClick={handleLeaveRoom}
              className="flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-700 px-5 py-3 text-xs font-bold text-white shadow-lg transition cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Rời Phòng</span>
            </button>
          )}
        </div>

        <div className="w-24" />
      </footer>

      {/* MODAL: HOST MODERATION */}
      {showModerationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1f2937] border border-gray-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <h3 className="text-base font-bold text-white">Điều Hành Phòng Họp (Host)</h3>
              <button onClick={() => setShowModerationModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-3">
              <button
                onClick={handleToggleMuteAll}
                className="w-full flex items-center justify-between rounded-xl bg-gray-800 hover:bg-gray-700 p-3 text-xs font-semibold text-rose-300 transition cursor-pointer"
              >
                <span>{isMuteForced ? 'Mở Lại Quyền Bật Micro Toàn Phòng' : 'Tắt Micro Của Toàn Bộ Phòng Họp'}</span>
                {isMuteForced ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              </button>
              <button
                onClick={handleToggleMeetingChatLock}
                className="w-full flex items-center justify-between rounded-xl bg-gray-800 hover:bg-gray-700 p-3 text-xs font-semibold text-amber-300 transition cursor-pointer"
              >
                <span>{isMeetingChatLocked ? 'Mở Lại Quyền Chat Cho Sinh Viên' : 'Cấm Chat Toàn Bộ Phòng Họp'}</span>
                <Lock className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  setShowModerationModal(false);
                  setShowCreatePollModal(true);
                }}
                className="w-full flex items-center justify-between rounded-xl bg-gray-800 hover:bg-gray-700 p-3 text-xs font-semibold text-violet-300 transition cursor-pointer"
              >
                <span>Tạo Bình Chọn Nhanh (Live Poll)</span>
                <Vote className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DANH SÁCH GIƠ TAY */}
      {showHandsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#1f2937] border border-gray-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Hand className="h-4 w-4 text-amber-400" />
                <span>Danh Sách Người Giơ Tay ({handsQueue.length})</span>
              </h3>
              <button onClick={() => setShowHandsModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {handsQueue.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-4">Hiện không có ai giơ tay.</p>
              ) : (
                handsQueue.map((h) => (
                  <div key={h.userId} className="flex items-center justify-between p-2 rounded-xl bg-gray-800 text-xs">
                    <span className="font-semibold text-white">{h.userName}</span>
                    <span className="text-[10px] text-gray-400 font-mono">{h.raisedAt}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: LIVE POLL */}
      {showPollModal && activePoll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1f2937] border border-gray-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Vote className="h-4 w-4 text-violet-400" />
                <span>Bình Chọn Trực Tiếp (Live Poll)</span>
              </h3>
              <button onClick={() => setShowPollModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-100 mb-3">{activePoll.question}</p>
              <div className="space-y-2">
                {activePoll.options.map((opt) => {
                  const votes = activePoll.results?.[opt] || 0;
                  const total = activePoll.totalVotes || 1;
                  const percent = Math.round((votes / total) * 100);
                  const isVoted = userVotedOption === opt;

                  return (
                    <button
                      key={opt}
                      onClick={() => handleVotePoll(opt)}
                      disabled={!!userVotedOption}
                      className={`w-full p-2.5 rounded-xl border text-left text-xs transition cursor-pointer relative overflow-hidden ${
                        isVoted
                          ? 'border-violet-500 bg-violet-950/40 text-white font-bold'
                          : 'border-gray-700 bg-gray-800 text-gray-200 hover:bg-gray-750'
                      }`}
                    >
                      <div
                        className="absolute inset-0 bg-violet-500/20"
                        style={{ width: `${percent}%` }}
                      />
                      <div className="relative flex items-center justify-between">
                        <span>{opt}</span>
                        <span className="font-mono text-[11px] text-violet-300">
                          {votes} ({percent}%)
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TẠO LIVE POLL MỚI */}
      {showCreatePollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1f2937] border border-gray-800 p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <h3 className="text-sm font-bold text-white">Khởi Tạo Bình Chọn Nhanh</h3>
              <button onClick={() => setShowCreatePollModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleCreatePollSubmit} className="space-y-3">
              <div>
                <label className="text-gray-300 font-semibold block mb-1">Câu hỏi bình chọn *</label>
                <input
                  type="text"
                  placeholder="Ví dụ: Các bạn đã hiểu phần WebRTC Mesh chưa?"
                  value={newPollQuestion}
                  onChange={(e) => setNewPollQuestion(e.target.value)}
                  className="w-full rounded-xl border border-gray-700 bg-gray-800 p-2 text-white outline-none"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-gray-300 font-semibold block">Các lựa chọn *</label>
                {newPollOptions.map((opt, i) => (
                  <input
                    key={i}
                    type="text"
                    placeholder={`Lựa chọn ${i + 1}`}
                    value={opt}
                    onChange={(e) => {
                      const copy = [...newPollOptions];
                      copy[i] = e.target.value;
                      setNewPollOptions(copy);
                    }}
                    className="w-full rounded-xl border border-gray-700 bg-gray-800 p-2 text-white outline-none"
                    required={i < 2}
                  />
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePollModal(false)}
                  className="rounded-xl border border-gray-700 px-4 py-2 font-semibold text-gray-400 hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-5 py-2 font-bold text-white hover:bg-violet-700"
                >
                  Phát Bình Chọn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: KẾT THÚC CUỘC HỌP & ĐIỂM DANH ERP THỰC TẾ */}
      {showEndMeetingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-[#1f2937] border border-gray-800 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-gray-200">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Tổng Kết Buổi Học & Đồng Bộ Điểm Danh ERP</h3>
                <p className="text-xs text-gray-400">
                  Thời lượng thực tế: {formatTimer(durationSeconds)} ({Math.max(1, Math.round(durationSeconds / 60))} phút)
                </p>
              </div>
              <button onClick={() => setShowEndMeetingModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>

            {/* Real Attendance Table */}
            <div>
              <h4 className="text-xs font-bold text-gray-300 uppercase mb-2">
                Người Tham Gia Thực Tế Trong Phiên ({realAttendance.size}):
              </h4>
              <div className="rounded-2xl border border-gray-800 overflow-hidden bg-gray-900/50">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-800/70 text-gray-400 text-[11px]">
                    <tr>
                      <th className="p-3">Họ Tên</th>
                      <th className="p-3">Mã SV/GV</th>
                      <th className="p-3">Giờ Vào</th>
                      <th className="p-3">Thời Lượng</th>
                      <th className="p-3">Trạng Thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {Array.from(realAttendance.values()).map((att) => (
                      <tr key={att.userId}>
                        <td className="p-3 font-semibold text-white">{att.fullName}</td>
                        <td className="p-3 font-mono text-gray-400">{att.studentCode || 'N/A'}</td>
                        <td className="p-3 font-mono text-gray-400">{att.joinedAt}</td>
                        <td className="p-3 font-mono text-emerald-400">{att.totalDurationMinutes}m</td>
                        <td className="p-3">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              att.status === 'PRESENT'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : att.status === 'LATE'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-rose-500/20 text-rose-400'
                            }`}
                          >
                            {att.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recording URL Save */}
            <div className="space-y-1.5 pt-2 border-t border-gray-800">
              <label className="text-xs font-bold text-gray-300 block">Link Video Ghi Hình (Recording):</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={recordingUrl}
                  onChange={(e) => setRecordingUrl(e.target.value)}
                  className="flex-1 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-xs font-mono text-white outline-none"
                />
                <button
                  onClick={handleSaveRecording}
                  disabled={savingRecording}
                  className="rounded-xl bg-violet-600 hover:bg-violet-700 px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  {savingRecording ? 'Đang Lưu...' : savedRecordingSuccess ? 'Đã Lưu!' : 'Lưu Vào LMS'}
                </button>
              </div>
            </div>

            {/* ERP Schedule Roll Call */}
            {schedules.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-gray-800">
                <label className="text-xs font-bold text-gray-300 block">
                  Đồng Bộ Điểm Danh Vào Buổi Học ERP:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedScheduleId}
                    onChange={(e) => setSelectedScheduleId(e.target.value)}
                    className="flex-1 rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-xs text-white outline-none"
                  >
                    {schedules.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        {sch.date} - Ca {sch.shift} (Phòng {sch.room})
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={handleSaveRollCall}
                    disabled={savingRollCall}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
                  >
                    {savingRollCall ? 'Đang Lưu...' : 'Lưu Điểm Danh ERP'}
                  </button>
                </div>

                {rollCallMessage && (
                  <p className="text-xs text-emerald-400 font-semibold">{rollCallMessage}</p>
                )}
                {rollCallError && (
                  <p className="text-xs text-rose-400 font-semibold">{rollCallError}</p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-2 pt-4 border-t border-gray-800">
              <button
                onClick={() => setShowEndMeetingModal(false)}
                disabled={endingMeeting}
                className="rounded-xl border border-gray-700 px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                onClick={handleConfirmEndMeeting}
                disabled={endingMeeting}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {endingMeeting ? 'Đang Đóng Phòng...' : 'Xác Nhận Kết Thúc & Đóng Phòng Vĩnh Viễn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamsMeetingRoom;
