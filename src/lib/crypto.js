// End-to-end message encryption (v2).
//
// Each device holds an ECDH P-256 identity keypair. The room key is a random
// AES-GCM-256 key per epoch, generated on a member's device and wrapped
// (ECIES: ephemeral ECDH + HKDF + AES-GCM) separately for every member's
// public key. The server only ever stores public keys and wrapped room keys,
// so a database leak does not reveal message plaintext. The room code and
// password are access control only; they no longer derive the message key.
//
// Legacy "enc1:" messages (key derived from room code + password) are still
// readable when the legacy key is available, but new messages are always
// written as "enc2:<epoch>:<fingerprint>:<payload>". Encryption fails closed
// when Web Crypto is unavailable.

const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

export const cryptoSupported = () => !!subtle();

function requireCrypto() {
  const s = subtle();
  if (!s) throw new Error('SECURE_CRYPTO_UNAVAILABLE');
  return s;
}

export function bytesToB64(bytes) {
  let bin = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/* ---------- device identity ---------- */

export async function generateIdentity() {
  const s = requireCrypto();
  const pair = await s.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicRaw = await s.exportKey('raw', pair.publicKey);
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, publicKeyB64: bytesToB64(publicRaw) };
}

const IDENTITY_STORAGE_KEY = 'cloak_identity_v2';

export async function getOrCreateIdentity() {
  const s = requireCrypto();
  try {
    const saved = typeof localStorage !== 'undefined' && localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (saved) {
      const jwk = JSON.parse(saved);
      const privateKey = await s.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const publicKey = await s.importKey(
        'raw', b64ToBytes(jwk._pub), { name: 'ECDH', namedCurve: 'P-256' }, true, []
      );
      return { privateKey, publicKey, publicKeyB64: jwk._pub };
    }
  } catch (e) { /* fall through and mint a fresh identity */ }
  const identity = await generateIdentity();
  try {
    if (typeof localStorage !== 'undefined') {
      const jwk = await s.exportKey('jwk', identity.privateKey);
      jwk._pub = identity.publicKeyB64;
      localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(jwk));
    }
  } catch (e) { /* identity still works for this session */ }
  return identity;
}

/* ---------- room epoch keys ---------- */

export async function generateRoomKey() {
  const s = requireCrypto();
  const key = await s.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = new Uint8Array(await s.exportKey('raw', key));
  return { key, raw, fingerprint: await keyFingerprint(raw) };
}

export async function importRoomKey(raw) {
  const s = requireCrypto();
  const key = await s.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
  return { key, raw: new Uint8Array(raw), fingerprint: await keyFingerprint(raw) };
}

export async function keyFingerprint(raw) {
  const s = requireCrypto();
  const digest = new Uint8Array(await s.digest('SHA-256', raw));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function wrapKeyFromShared(privateKey, publicKey, saltBytes) {
  const s = requireCrypto();
  const bits = await s.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const material = await s.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return s.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: enc.encode('cloak-room-key-wrap-v2') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapRoomKeyFor(recipientPublicKeyB64, roomKeyRaw) {
  const s = requireCrypto();
  const recipientPublic = await s.importKey(
    'raw', b64ToBytes(recipientPublicKeyB64), { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const ephemeral = await s.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const ephemeralRaw = new Uint8Array(await s.exportKey('raw', ephemeral.publicKey));
  const wrapKey = await wrapKeyFromShared(ephemeral.privateKey, recipientPublic, ephemeralRaw);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv }, wrapKey, roomKeyRaw));
  return 'wrap2:' + bytesToB64(enc.encode(JSON.stringify({
    epk: bytesToB64(ephemeralRaw),
    iv: bytesToB64(iv),
    ct: bytesToB64(ct)
  })));
}

export async function unwrapRoomKey(identityPrivateKey, payload) {
  const s = requireCrypto();
  if (typeof payload !== 'string' || !payload.startsWith('wrap2:')) throw new Error('WRAP_FORMAT_INVALID');
  const parsed = JSON.parse(dec.decode(b64ToBytes(payload.slice(6))));
  const ephemeralRaw = b64ToBytes(parsed.epk);
  const ephemeralPublic = await s.importKey(
    'raw', ephemeralRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const wrapKey = await wrapKeyFromShared(identityPrivateKey, ephemeralPublic, ephemeralRaw);
  const raw = new Uint8Array(await s.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(parsed.iv) }, wrapKey, b64ToBytes(parsed.ct)
  ));
  if (raw.length !== 32) throw new Error('WRAP_KEY_LENGTH_INVALID');
  return importRoomKey(raw);
}

/* ---------- message encrypt / decrypt ---------- */

export async function encryptText(entry, epoch, plaintext) {
  if (plaintext == null) return plaintext;
  const s = requireCrypto();
  if (!entry || !entry.key || !epoch) throw new Error('SECURE_ENCRYPTION_UNAVAILABLE');
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv }, entry.key, enc.encode(plaintext)));
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0);
  combined.set(ct, iv.length);
  return `enc2:${epoch}:${entry.fingerprint}:` + bytesToB64(combined);
}

export function parseEnc2(payload) {
  if (typeof payload !== 'string' || !payload.startsWith('enc2:')) return null;
  const parts = payload.split(':');
  if (parts.length !== 4) return null;
  const epoch = parseInt(parts[1], 10);
  if (!epoch || epoch < 1) return null;
  return { epoch, fingerprint: parts[2], body: parts[3] };
}

export async function decryptText(epochKeys, payload, legacyKey) {
  if (payload == null) return payload;
  if (typeof payload !== 'string') return payload;
  const parsed = parseEnc2(payload);
  if (parsed) {
    const entry = epochKeys && epochKeys.get(parsed.epoch);
    if (!entry) return '🔒 Waiting for the room key';
    if (entry.fingerprint !== parsed.fingerprint) return '🔒 Unable to decrypt';
    try {
      const bytes = b64ToBytes(parsed.body);
      const plain = await requireCrypto().decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) }, entry.key, bytes.slice(12)
      );
      return dec.decode(plain);
    } catch (e) { return '🔒 Unable to decrypt'; }
  }
  if (payload.startsWith('enc1:')) {
    if (!legacyKey) return '🔒 Encrypted message';
    try {
      const bytes = b64ToBytes(payload.slice(5));
      const plain = await requireCrypto().decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, 12) }, legacyKey, bytes.slice(12)
      );
      return dec.decode(plain);
    } catch (e) { return '🔒 Unable to decrypt'; }
  }
  return payload;
}

/* ---------- legacy enc1 key (read-only migration path) ---------- */

export async function deriveLegacyRoomKey(code, password) {
  const s = requireCrypto();
  if (!code) throw new Error('ROOM_KEY_INPUT_MISSING');
  const material = await s.importKey('raw', enc.encode(code + '|' + (password || '')), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('cloak-salt-' + code), iterations: 100000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export const deriveRoomKey = deriveLegacyRoomKey;

export async function saveRoomKey(roomId, key) {
  if (!key || !cryptoSupported() || typeof localStorage === 'undefined') return;
  try {
    const buf = await subtle().exportKey('raw', key);
    localStorage.setItem('cloak_room_key_' + roomId, bytesToB64(buf));
  } catch (e) { /* ignore */ }
}

export async function loadRoomKey(roomId) {
  if (!cryptoSupported() || typeof localStorage === 'undefined') return null;
  const b64 = localStorage.getItem('cloak_room_key_' + roomId);
  if (!b64) return null;
  try {
    return await subtle().importKey('raw', b64ToBytes(b64), 'AES-GCM', true, ['encrypt', 'decrypt']);
  } catch (e) { return null; }
}

export function clearRoomKey(roomId) {
  if (roomId && typeof localStorage !== 'undefined') localStorage.removeItem('cloak_room_key_' + roomId);
}
