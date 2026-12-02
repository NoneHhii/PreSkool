// ============================================================
// SHARED SECURITY, URL & SCOPED STORAGE HELPERS FOR MS TEAMS
// ============================================================

const SAFE_DATA_URL_REGEX =
  /^data:(image\/(png|jpe?g|webp|gif|bmp)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|octet-stream)|text\/(plain|csv));base64,[a-z0-9+/=\s]+$/i;

/**
 * Chống XSS khi render <a href>: chỉ cho phép http://, https:// hoặc data: URL hợp lệ cho tệp đính kèm.
 * Từ chối tuyệt đối javascript:, vbscript:, data:text/html, data:image/svg+xml...
 */
export const getSafeHref = (url?: string | null): string | null => {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:image/svg+xml') ||
    lower.startsWith('data:application/xhtml')
  ) {
    return null;
  }

  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return trimmed;
  }

  if (lower.startsWith('data:') && SAFE_DATA_URL_REGEX.test(trimmed)) {
    return trimmed;
  }

  return null;
};

/**
 * Tạo URL phòng họp động theo domain hiện tại (không dùng domain giả).
 */
export const buildMeetingRoomUrl = (roomCode: string): string => {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return `${origin}/dashboard?tab=teams&room=${encodeURIComponent(roomCode)}`;
};

/**
 * Trích xuất mã phòng họp từ URL động (?room=...), URL cũ (/room/...) hoặc mã thuần.
 */
export const extractRoomCode = (urlOrCode?: string | null): string => {
  const raw = String(urlOrCode || '').trim();
  if (!raw) return '';

  try {
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const parsed = new URL(raw);
      const roomParam = parsed.searchParams.get('room');
      if (roomParam) return roomParam.trim();
      const parts = parsed.pathname.split('/room/');
      if (parts.length > 1 && parts[1]) {
        return parts[1].split('/')[0].trim();
      }
    }
  } catch {
    // fallback regex below
  }

  const queryMatch = raw.match(/[?&]room=([^&]+)/i);
  if (queryMatch && queryMatch[1]) {
    return decodeURIComponent(queryMatch[1]).trim();
  }

  return raw.replace(/^https?:\/\/.*\/room\//, '').split('?')[0].trim();
};

/**
 * Gắn hậu tố userId cho các key localStorage để tránh lẫn dữ liệu giữa các tài khoản.
 */
export const getScopedStorageKey = (baseKey: string, userId?: string | null): string => {
  const safeId = String(userId || '').trim();
  return safeId ? `${baseKey}_${safeId}` : `${baseKey}_guest`;
};

export const getEndedMeetings = (userId?: string | null): string[] => {
  try {
    const key = getScopedStorageKey('preskool_ended_meetings', userId);
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

export const addEndedMeetings = (ids: (string | null | undefined)[], userId?: string | null): void => {
  try {
    const validIds = ids.filter((id): id is string => Boolean(id && String(id).trim()));
    if (validIds.length === 0) return;
    const key = getScopedStorageKey('preskool_ended_meetings', userId);
    const existing = getEndedMeetings(userId);
    const merged = Array.from(new Set([...existing, ...validIds]));
    localStorage.setItem(key, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
};
