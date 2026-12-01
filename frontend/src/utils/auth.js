/**
 * Shared authentication storage and role utilities.
 */

export function getRoleFromDesignation(designation) {
  const norm = (designation || '').trim().toUpperCase();
  if (norm === 'ADMIN') return 'ADMIN';
  if (norm === 'USER') return 'USER';
  if (norm.includes('ASSTT') || norm.includes('ASST.') || norm.includes('ASSISTANT ACCOUNTS')) {
    return 'AAO';
  }
  return 'BO';
}

export function getStoredToken() {
  return localStorage.getItem('token') || sessionStorage.getItem('token') || null;
}

export function getStoredUser() {
  const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    clearAuth();
    return null;
  }
}

export function saveAuth(token, user, rememberMe = true) {
  clearAuth();
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem('token', token);
  storage.setItem('user', JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  sessionStorage.removeItem('token');
  sessionStorage.removeItem('user');
}

export function getDashboardPathForUser(user) {
  const role = getRoleFromDesignation(user?.designation);
  if (role === 'AAO') return '/aao_dashboard';
  if (role === 'USER') return '/user_dashboard';
  if (role === 'ADMIN') return '/admin_dashboard';
  return '/bo_dashboard';
}
