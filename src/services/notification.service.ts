import api from './api';

export interface UnifiedNotificationItem {
  id: string;
  userId: string;
  source: 'LMS' | 'TEAMS' | 'AFFAIRS' | 'ACADEMIC' | 'FINANCE' | 'EXAM' | string;
  title: string;
  content: string;
  linkTab?: string | null;
  refId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface UnifiedNotificationsResponse {
  unreadCount: number;
  // BE trả về `notifications`; giữ `items` để tương thích các phiên bản cũ.
  notifications?: UnifiedNotificationItem[];
  items?: UnifiedNotificationItem[];
}

export const notificationService = {
  getUnified: async () => {
    const response = await api.get<{ data: UnifiedNotificationsResponse }>('/v1/notifications/unified');
    return response.data;
  },

  markRead: async (id: string) => {
    const response = await api.put<{ message?: string }>(`/v1/notifications/${id}/read`);
    return response.data;
  },

  markAllRead: async () => {
    const response = await api.put<{ message?: string }>('/v1/notifications/read-all');
    return response.data;
  },
};

export default notificationService;
