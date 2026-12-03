import axios, { type InternalAxiosRequestConfig } from 'axios';
import { clearScopedAppStorage } from '../utils/authStorage';
import { disconnectSocket, updateSocketAuthToken } from './socket';

export const clearAppStorage = () => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('preskool_') || key.startsWith('lms_'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
};

const getBaseURL = () => {
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    return '/api';
  }
  if (import.meta.env.DEV) {
    return '/api';
  }
  return import.meta.env.VITE_API_URL || 'https://pre-skool-be.vercel.app/api';
};

const api = axios.create({
  baseURL: getBaseURL(),
  timeout: 30000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Mỗi lần đăng xuất/đăng nhập lại sẽ tăng version để vô hiệu hoá refresh đang bay.
let authSessionVersion = 0;

export const invalidateAuthSession = () => {
  authSessionVersion += 1;
};

export const clearAuthAndRedirect = () => {
  invalidateAuthSession();
  disconnectSocket();
  clearScopedAppStorage();
  if (typeof window !== 'undefined' && window.location.pathname !== '/') {
    window.location.assign('/');
  }
};

// Single-flight refresh promise so concurrent 401 responses trigger one /auth/refresh call
let refreshPromise: Promise<string> | null = null;

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const errorCode = error.response?.data?.errorCode;

    if (status === 403 && errorCode === 'ACCOUNT_INACTIVE') {
      clearAuthAndRedirect();
      return Promise.reject(error);
    }

    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;

    const reqUrl = originalRequest?.url || '';
    const isAuthEndpoint =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/refresh') ||
      reqUrl.includes('/auth/logout');

    if (status === 401 && originalRequest && !isAuthEndpoint && !originalRequest._retry) {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) {
        clearAuthAndRedirect();
        return Promise.reject(error);
      }

      const versionAtStart = authSessionVersion;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(
              `${getBaseURL()}/auth/refresh`,
              { refreshToken },
              { withCredentials: true }
            )
            .then((res) => {
              // Người dùng đã logout/đăng nhập tài khoản khác trong lúc chờ refresh:
              // tuyệt đối không ghi đè token của phiên mới.
              if (versionAtStart !== authSessionVersion) {
                throw new Error('Auth session changed during refresh');
              }
              const newAccessToken: string | undefined = res.data?.data?.accessToken;
              const newRefreshToken: string | undefined = res.data?.data?.refreshToken;
              if (!newAccessToken) {
                throw new Error('Missing accessToken from refresh response');
              }
              localStorage.setItem('token', newAccessToken);
              if (newRefreshToken) {
                localStorage.setItem('refreshToken', newRefreshToken);
              }
              updateSocketAuthToken(newAccessToken);
              return newAccessToken;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }

        const newToken = await refreshPromise;
        originalRequest._retry = true;
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        // Nếu phiên đã bị thay đổi bởi login/logout khác, không đăng xuất phiên mới.
        if (versionAtStart === authSessionVersion) {
          clearAuthAndRedirect();
        }
        return Promise.reject(refreshError);
      }
    }

    if (status === 401 && !isAuthEndpoint) {
      clearAuthAndRedirect();
    }

    return Promise.reject(error);
  }
);

export default api;
