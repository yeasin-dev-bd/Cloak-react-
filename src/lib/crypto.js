// End-to-end message encryption.
// The key is derived from the room code + the room's password (if any), fully on-device.
// Requires the Web Crypto API (HTTPS or localhost). Encryption fails closed if it is unavailable.

export const cryptoSupported = () => typeof window !== 'undefined' && !!(window.crypto && window.crypto.subtle);

export async function deriveRoomKey(code, password) {
  if (!cryptoSupported()) throw new Error('SECURE_CRYPTO_UNAVAILABLE');
  if (!code) throw new Error('ROOM_KEY_INPUT_MISSING');
  try {
    const enc = new TextEncoder();
    const material = await crypto.subtle.importKey('raw', enc.encode(code + '|' + (password || '')), 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('cloak-salt-' + code), iterations: 100000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  } catch (e) {
    throw new Error('ROOM_KEY_DERIVATION_FAILED');
  }
}

export async function encryptText(key, plaintext) {
  if (plaintext == null) return plaintext;
  if (!key || !cryptoSupported()) throw new Error('SECURE_ENCRYPTION_UNAVAILABLE');
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
    const combined = new Uint8Array(iv.length + ct.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(ct), iv.length);
    let bin = '';
    combined.forEach((b) => { bin += String.fromCharCode(b); });
    return 'enc1:' + btoa(bin);
  } catch (e) {
    throw new Error('MESSAGE_ENCRYPTION_FAILED');
  }
}

export async function decryptText(key, payload) {
  if (payload == null) return payload;
  if (typeof payload !== 'string' || !payload.startsWith('enc1:')) return payload;
  if (!key) return '🔒 Encrypted message';
  try {
    const bin = atob(payload.slice(5));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return new TextDecoder().decode(plain);
  } catch (e) { return '🔒 Unable to decrypt'; }
}

export async function saveRoomKey(roomId, key) {
  if (!key || !cryptoSupported()) return;
  try {
    const buf = await crypto.subtle.exportKey('raw', key);
    let bin = '';
    new Uint8Array(buf).forEach((b) => { bin += String.fromCharCode(b); });
    localStorage.setItem('cloak_room_key_' + roomId, btoa(bin));
  } catch (e) { /* ignore */ }
}

export async function loadRoomKey(roomId) {
  if (!cryptoSupported()) return null;
  const b64 = localStorage.getItem('cloak_room_key_' + roomId);
  if (!b64) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', true, ['encrypt', 'decrypt']);
  } catch (e) { return null; }
}

export function clearRoomKey(roomId) {
  if (roomId) localStorage.removeItem('cloak_room_key_' + roomId);
}
