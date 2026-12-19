// Where the backend lives. Set VITE_API_URL in .env to point somewhere else.
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// sessionStorage, not localStorage: a staff session ends when the tab closes.
const KEY = 'mk_staff';

export const getStaff = () => JSON.parse(sessionStorage.getItem(KEY) || 'null');
export const clearStaff = () => sessionStorage.removeItem(KEY);

// Throws with the server's message if the password is refused.
export async function staffLogin(role, password, user) {
  const res = await fetch(`${API_URL}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, password })
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  const staff = { role, user, token: data.token };
  sessionStorage.setItem(KEY, JSON.stringify(staff));
  return staff;
}

// fetch() for routes that need a logged-in doctor or admin.
export function staffFetch(path, options = {}) {
  return fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${getStaff()?.token}` }
  });
}
