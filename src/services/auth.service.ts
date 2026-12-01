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
    };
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

  logout: () => {
    disconnectSocket();
    localStorage.removeItem('token');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    clearAppStorage();
  },

  isAuthenticated: () => {
    return !!localStorage.getItem('token');
  },
};
