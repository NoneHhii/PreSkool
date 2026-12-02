/**
 * Extract a clear Vietnamese error message from an Axios/API error response.
 */
export function getApiErrorMessage(
  err: any,
  fallback = 'Đã xảy ra lỗi. Vui lòng thử lại.'
): string {
  const apiMsg = err?.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) return apiMsg;
  if (Array.isArray(apiMsg) && apiMsg.length > 0) return String(apiMsg[0]);
  if (typeof err?.message === 'string' && err.message.trim() && !err.message.startsWith('Request failed with status code')) {
    return err.message;
  }
  return fallback;
}

/**
 * Extract machine-readable backend errorCode (e.g. CLASS_FULL, PERIOD_CLOSED).
 */
export function getApiErrorCode(err: any): string | undefined {
  return err?.response?.data?.errorCode;
}
