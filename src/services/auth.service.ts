import api, { clearAppStorage } from './api';
import { disconnectSocket } from './socket';

export interface LoginResponse {
  message: string;
  data?: {
    accessToken: string;
    refreshToken: string;
    user: {
      id: string;
      email: string;
      role: string;
      student?: any;
      teacher?: any;
      [key: string]: any;
    };
  };
}

export interface RefreshResponse {
  message: string;
  data?: {
    accessToken: string;
    refreshToken: string;
  };
}

export const authService = {
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const response = await api.post<LoginResponse>('/auth/login', {
      usernameOrEmail: email,
      password,
    });
    return response.data;
  },

  refresh: async (refreshToken: string): Promise<RefreshResponse> => {
    const response = await api.post<RefreshResponse>('/auth/refresh', { refreshToken });
    return response.data;
  },

  logout: () => {
    const refreshToken = localStorage.getItem('refreshToken');
    const accessToken = localStorage.getItem('token');

    // Clear auth state & socket synchronously so route guards immediately treat user as logged out
    disconnectSocket();
    localStorage.removeItem('token');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    clearAppStorage();

    // Revoke token on backend in background without blocking navigation
    api
      .post(
        '/auth/logout',
        refreshToken ? { refreshToken } : {},
        accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined
      )
      .catch(() => {
        // Ignore network/401 errors during background logout cleanup
      });
  },

  isAuthenticated: () => {
    return !!localStorage.getItem('token');
  },
};
