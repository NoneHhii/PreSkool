// ==========================================
// REAL-TIME SOCKET.IO & WEBRTC SIGNALING SERVICE
// Connected to PreSkool-BE teams.socket.ts via Socket.io
// ==========================================
import { connectSocket, getSocket, disconnectSocket } from './socket';
import type { Socket } from 'socket.io-client';

type EventHandler = (data: any) => void;

export const getSocketUrl = (): string => {
  const customSocket = localStorage.getItem('preskool_socket_url');
  if (customSocket) return customSocket;

  const customApi = localStorage.getItem('preskool_api_url');
  if (customApi) {
    try {
      const url = new URL(customApi);
      return `${url.protocol}//${url.host}`;
    } catch {
      // ignore
    }
  }

  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;

  const apiBase = import.meta.env.VITE_API_URL || '';
  if (apiBase.startsWith('http')) {
    try {
      const url = new URL(apiBase);
      return `${url.protocol}//${url.host}`;
    } catch {
      // ignore
    }
  }

  return 'https://preskool-be.onrender.com';
};

class SocketService {
  private listeners: Map<string, Set<EventHandler>> = new Map();
  private isConnected = false;
  private token: string | null = null;
  private currentUserId: string = '';
  private broadcastChannel: BroadcastChannel | null = null;
  private processedEventIds = new Set<string>();
  private boundSocket: Socket | null = null;

  public mode: 'SOCKET_IO' | 'BROADCAST_MESH' | 'DISCONNECTED' = 'DISCONNECTED';

  // Unique client ID for this browser tab session
  public readonly clientId: string = `peer_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36).slice(-4)}`;

  public get connected(): boolean {
    const s = getSocket();
    return !!(s && s.connected) || this.isConnected;
  }

  public get socketInstance(): Socket | null {
    return getSocket();
  }

  public get rawSocket(): Socket | null {
    return getSocket();
  }

  /**
   * Tự đồng bộ currentUserId từ bộ nhớ hoặc fallback đọc từ localStorage('user')
   */
  public getResolvedUserId(): string {
    if (this.currentUserId) return this.currentUserId;
    try {
      const rawUser = localStorage.getItem('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        const uid = String(parsed?.id || parsed?.userId || '').trim();
        if (uid) {
          this.currentUserId = uid;
          return uid;
        }
      }
    } catch {
      // ignore parse errors
    }
    return '';
  }

  public setCurrentUserId(id: string) {
    this.currentUserId = id ? String(id) : '';
  }

  public setCurrentUser(user: any) {
    if (user?.id) {
      this.currentUserId = String(user.id);
    }
  }

  private handleCoreConnect = () => {
    const s = getSocket();
    this.isConnected = true;
    this.mode = 'SOCKET_IO';
    this.triggerLocal('connect', { connected: true, id: s?.id });
  };

  private handleCoreDisconnect = (reason: any) => {
    this.isConnected = false;
    this.mode = 'DISCONNECTED';
    this.triggerLocal('disconnect', { reason });
  };

  private handleCoreConnectError = (err: any) => {
    this.isConnected = false;
    this.triggerLocal('connect_error', err);
  };

  private attachCoreListeners(s: Socket) {
    // Gỡ listener cũ trước khi gắn lại để tuyệt đối không cộng dồn khi retry
    s.off('connect', this.handleCoreConnect);
    s.off('disconnect', this.handleCoreDisconnect);
    s.off('connect_error', this.handleCoreConnectError);

    s.on('connect', this.handleCoreConnect);
    s.on('disconnect', this.handleCoreDisconnect);
    s.on('connect_error', this.handleCoreConnectError);

    // Gắn toàn bộ listener nghiệp vụ lên đúng singleton instance (chống trùng)
    this.listeners.forEach((handlers, event) => {
      if (event === 'connect' || event === 'disconnect' || event === 'connect_error') {
        return;
      }
      handlers.forEach((h) => {
        s.off(event, h);
        s.on(event, h);
      });
    });

    this.boundSocket = s;
  }

  constructor() {
    // Cross-tab broadcast channel for local peer signaling & offline fallback
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel('preskool_teams_realtime_mesh');
        this.broadcastChannel.onmessage = (msgEvent) => {
          const { event, data, senderClientId, eventId } = msgEvent.data || {};
          if (eventId && this.processedEventIds.has(eventId)) {
            return;
          }
          if (eventId) {
            this.processedEventIds.add(eventId);
            if (this.processedEventIds.size > 200) {
              const firstKey = this.processedEventIds.values().next().value;
              if (firstKey) this.processedEventIds.delete(firstKey);
            }
          }
          if (event && senderClientId !== this.clientId) {
            this.triggerLocal(event, data);
          }
        };
      } catch (err) {
        console.warn('BroadcastChannel initialization error:', err);
      }
    }
  }

  public connect(token?: string) {
    this.token =
      token ||
      localStorage.getItem('accessToken') ||
      localStorage.getItem('token') ||
      '';
    const s = connectSocket(this.token);

    if (s) {
      this.isConnected = s.connected;
      this.mode = s.connected ? 'SOCKET_IO' : 'DISCONNECTED';
      this.attachCoreListeners(s);
    }
  }

  public disconnect() {
    const s = getSocket();
    if (s) {
      s.off('connect', this.handleCoreConnect);
      s.off('disconnect', this.handleCoreDisconnect);
      s.off('connect_error', this.handleCoreConnectError);
    }
    disconnectSocket();
    this.boundSocket = null;
    this.isConnected = false;
    this.currentUserId = '';
    this.mode = 'DISCONNECTED';
    this.triggerLocal('disconnect', {});
  }

  public joinConversation(conversationId: string) {
    this.emit('join_conversation', conversationId);
  }

  public emit(event: string, payload?: any) {
    const resolvedUserId = this.getResolvedUserId();

    // 1. Send through official Socket.io client if connected
    const s = getSocket();
    const isSocketLive = Boolean(s && s.connected);
    if (isSocketLive && s) {
      if (this.boundSocket !== s) {
        this.attachCoreListeners(s);
      }
      try {
        s.emit(event, payload);
      } catch (err) {
        console.warn('Socket.io emit error, fallback locally:', err);
      }
    }

    // 2. BroadcastChannel:
    // KHÔNG phát trùng sự kiện chat/message hoặc WebRTC signaling khi Socket.IO đang kết nối hoạt động
    if (
      isSocketLive &&
      (event === 'channel_message' ||
        event === 'direct_message' ||
        event === 'webrtc_offer' ||
        event === 'webrtc_answer' ||
        event === 'webrtc_ice_candidate')
    ) {
      return;
    }

    if (this.broadcastChannel) {
      try {
        const eventId = `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        this.processedEventIds.add(eventId);

        let broadcastEvent = event;
        let broadcastData = payload;

        if (event === 'direct_message') {
          const rawMessage = payload?.message || payload || {};
          broadcastEvent = 'new_direct_message';
          broadcastData = {
            ...rawMessage,
            conversationId: payload?.conversationId || rawMessage?.conversationId,
            senderId: rawMessage?.senderId || resolvedUserId,
            createdAt: rawMessage?.createdAt || new Date().toISOString(),
          };
        } else if (event === 'channel_message') {
          const rawMessage = payload?.message || payload || {};
          broadcastEvent = 'new_channel_message';
          broadcastData = {
            ...rawMessage,
            channelId: payload?.channelId || rawMessage?.channelId,
            senderId: rawMessage?.senderId || resolvedUserId,
            createdAt: rawMessage?.createdAt || new Date().toISOString(),
          };
        } else if (event === 'typing' || event === 'user_typing') {
          broadcastEvent = 'user_typing';
          broadcastData = {
            ...payload,
            userId: payload?.userId || resolvedUserId,
          };
        } else if (event === 'join_meeting') {
          broadcastEvent = 'user_joined_meeting';
          broadcastData = {
            userId: resolvedUserId,
            meetingId: typeof payload === 'string' ? payload : payload?.meetingId,
            socketId: this.clientId,
          };
        } else if (event === 'leave_meeting') {
          broadcastEvent = 'user_left_meeting';
          broadcastData = {
            userId: resolvedUserId,
            meetingId: typeof payload === 'string' ? payload : payload?.meetingId,
          };
        } else if (
          event === 'webrtc_offer' ||
          event === 'webrtc_answer' ||
          event === 'webrtc_ice_candidate'
        ) {
          broadcastEvent = event;
          broadcastData = { ...payload, fromUserId: resolvedUserId };
        } else if (event === 'raise_hand') {
          broadcastEvent = 'hand_raised';
          broadcastData = {
            meetingId: payload?.meetingId,
            userId: resolvedUserId,
            userName: payload?.userName,
            raisedAt: new Date().toISOString(),
          };
        } else if (event === 'lower_hand') {
          broadcastEvent = 'hand_lowered';
          broadcastData = {
            meetingId: payload?.meetingId,
            userId: payload?.userId || resolvedUserId,
          };
        } else if (event === 'mute_all_forced') {
          broadcastEvent = 'force_muted_by_host';
          broadcastData = {
            meetingId: payload?.meetingId,
            byHostId: payload?.byHostId || resolvedUserId,
          };
        } else if (event === 'live_poll_started') {
          broadcastEvent = 'new_live_poll';
          const pollObj = payload?.poll ?? payload?.pollData ?? payload;
          broadcastData =
            pollObj && typeof pollObj === 'object'
              ? { ...pollObj, meetingId: payload?.meetingId || pollObj.meetingId }
              : pollObj;
        } else if (event === 'whiteboard_draw') {
          broadcastEvent = 'whiteboard_stroke';
          const strokeObj = payload?.stroke ?? payload?.strokeData ?? payload;
          broadcastData = {
            meetingId: payload?.meetingId || strokeObj?.meetingId,
            userId: resolvedUserId,
            stroke: strokeObj,
          };
        }

        this.broadcastChannel.postMessage({
          event: broadcastEvent,
          data: broadcastData,
          senderClientId: this.clientId,
          eventId,
        });
      } catch (err) {
        console.warn('BroadcastChannel error:', err);
      }
    }
  }

  public on(event: string, callback: EventHandler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);

    const s = getSocket();
    if (s) {
      if (this.boundSocket !== s) {
        this.attachCoreListeners(s);
      }
      if (event !== 'connect' && event !== 'disconnect' && event !== 'connect_error') {
        s.off(event, callback);
        s.on(event, callback);
      }
    }
  }

  public off(event: string, callback?: EventHandler) {
    if (!this.listeners.has(event)) return;
    const s = getSocket();
    if (callback) {
      this.listeners.get(event)!.delete(callback);
      if (s && event !== 'connect' && event !== 'disconnect' && event !== 'connect_error') {
        s.off(event, callback);
      }
    } else {
      const existing = this.listeners.get(event);
      if (s && existing && event !== 'connect' && event !== 'disconnect' && event !== 'connect_error') {
        existing.forEach((h) => s.off(event, h));
      }
      this.listeners.delete(event);
    }
  }

  public triggerLocal(event: string, data: any) {
    const handlers = this.listeners.get(event);
    if (handlers) {
      handlers.forEach((h) => {
        try {
          h(data);
        } catch (e) {
          console.error(`Error in socket listener for ${event}:`, e);
        }
      });
    }
  }
}

export const socketService = new SocketService();
export default socketService;
