function generateUUID() {
  if (window.crypto && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID(); } catch (e) { /* fall through */ }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getSessionId() {
  let id = localStorage.getItem('cloak_session_id');
  if (!id) {
    id = generateUUID();
    localStorage.setItem('cloak_session_id', id);
  }
  return id;
}

export const getStoredName = () => localStorage.getItem('cloak_name') || '';
export const setStoredName = (n) => localStorage.setItem('cloak_name', n);

export const getActiveRoom = () => {
  try { return JSON.parse(localStorage.getItem('cloak_active_room') || 'null'); } catch (e) { return null; }
};
export const saveActiveRoom = (room) =>
  localStorage.setItem('cloak_active_room', JSON.stringify({ id: room.id, code: room.code }));
export const clearActiveRoom = () => localStorage.removeItem('cloak_active_room');
