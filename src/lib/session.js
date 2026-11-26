function generateUUID() {
  if (window.crypto && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID(); } catch (e) { /* fall through */ }
  }
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return [...bytes].map((b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('SECURE_RANDOM_UNAVAILABLE');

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
