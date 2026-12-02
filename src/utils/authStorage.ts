/**
 * Clears authentication tokens, cached user profile, and any scoped/legacy LMS & Teams
 * browser cache keys so account switches on a shared browser never leak prior-role state.
 */
export const clearScopedAppStorage = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');

  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith('lms_') || key.startsWith('preskool_'))) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((key) => localStorage.removeItem(key));
};
