import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "https://preskool-be.onrender.com";

/**
 * Đọc JWT mới nhất từ localStorage (ưu tiên accessToken -> token -> fallback)
 */
const getLatestAuthToken = (fallbackToken?: string): string => {
  try {
    return (
      localStorage.getItem("accessToken") ||
      localStorage.getItem("token") ||
      fallbackToken ||
      ""
    );
  } catch {
    return fallbackToken || "";
  }
};

/**
 * Khởi tạo kết nối Socket với dynamic JWT auth callback
 */
export const connectSocket = (token?: string): Socket => {
  if (socket?.connected) {
    return socket;
  }

  // Nếu socket đã khởi tạo nhưng chưa kết nối, cập nhật dynamic auth callback và kết nối lại
  if (socket) {
    socket.auth = (cb) => {
      cb({ token: getLatestAuthToken(token) });
    };
    socket.connect();
    return socket;
  }

  socket = io(SOCKET_URL, {
    auth: (cb) => {
      cb({ token: getLatestAuthToken(token) });
    },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 2000,
    timeout: 20000,
  });

  socket.on("connect", () => {
    console.log("🟢 [Socket] Đã kết nối thành công tới Realtime Server:", socket?.id);
  });

  socket.on("connect_error", (error) => {
    console.error("🔴 [Socket] Lỗi kết nối Socket:", error.message);
    // Cập nhật lại dynamic auth để lần reconnect tiếp theo luôn dùng JWT mới nhất trong localStorage
    if (socket) {
      socket.auth = (cb) => {
        cb({ token: getLatestAuthToken() });
      };
    }
  });

  socket.on("disconnect", (reason) => {
    console.warn("🟡 [Socket] Đã ngắt kết nối:", reason);
  });

  return socket;
};

/**
 * Lấy instance socket hiện tại
 */
export const getSocket = (): Socket | null => {
  return socket;
};

/**
 * Cập nhật lại JWT token cho kết nối Socket hiện tại sau khi refresh token
 */
export const updateSocketAuthToken = (token: string) => {
  if (!socket) return;
  socket.auth = { token };
  if (socket.connected) {
    socket.disconnect().connect();
  }
};

/**
 * Ngắt kết nối khi User Đăng xuất (Logout)
 */
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
    console.log("⚪ [Socket] Đã chủ động ngắt kết nối.");
  }
};

export default {
  connectSocket,
  getSocket,
  updateSocketAuthToken,
  disconnectSocket,
};
