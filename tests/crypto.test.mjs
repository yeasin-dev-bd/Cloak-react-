import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentity, generateRoomKey, wrapRoomKeyFor, unwrapRoomKey,
  encryptText, decryptText, parseEnc2, deriveLegacyRoomKey
} from '../src/lib/crypto.js';

test('wrap/unwrap round-trip gives the same room key', async () => {
  const alice = await generateIdentity();
  const roomKey = await generateRoomKey();
  const wrapped = await wrapRoomKeyFor(alice.publicKeyB64, roomKey.raw);
  assert.ok(wrapped.startsWith('wrap2:'));
  const unwrapped = await unwrapRoomKey(alice.privateKey, wrapped);
  assert.equal(unwrapped.fingerprint, roomKey.fingerprint);
  assert.deepEqual([...unwrapped.raw], [...roomKey.raw]);
});

test('a different identity cannot unwrap', async () => {
  const alice = await generateIdentity();
  const mallory = await generateIdentity();
  const roomKey = await generateRoomKey();
  const wrapped = await wrapRoomKeyFor(alice.publicKeyB64, roomKey.raw);
  await assert.rejects(() => unwrapRoomKey(mallory.privateKey, wrapped));
});

test('tampered wrap payload is rejected', async () => {
  const alice = await generateIdentity();
  const roomKey = await generateRoomKey();
  const wrapped = await wrapRoomKeyFor(alice.publicKeyB64, roomKey.raw);
  const tampered = wrapped.slice(0, -4) + 'AAAA';
  await assert.rejects(() => unwrapRoomKey(alice.privateKey, tampered));
});

test('enc2 message round-trip with epoch + fingerprint', async () => {
  const roomKey = await generateRoomKey();
  const payload = await encryptText(roomKey, 3, 'hello cloak');
  const parsed = parseEnc2(payload);
  assert.equal(parsed.epoch, 3);
  assert.equal(parsed.fingerprint, roomKey.fingerprint);
  const keys = new Map([[3, roomKey]]);
  assert.equal(await decryptText(keys, payload, null), 'hello cloak');
});

test('missing epoch key shows waiting, wrong fingerprint shows unable', async () => {
  const roomKey = await generateRoomKey();
  const other = await generateRoomKey();
  const payload = await encryptText(roomKey, 1, 'secret');
  assert.match(await decryptText(new Map(), payload, null), /Waiting for the room key/);
  assert.match(await decryptText(new Map([[1, other]]), payload, null), /Unable to decrypt/);
});

test('rotation: old epoch still decrypts history, new epoch is independent', async () => {
  const epoch1 = await generateRoomKey();
  const epoch2 = await generateRoomKey();
  const oldMsg = await encryptText(epoch1, 1, 'before leave');
  const newMsg = await encryptText(epoch2, 2, 'after leave');
  const remaining = new Map([[1, epoch1], [2, epoch2]]);
  const leaver = new Map([[1, epoch1]]);
  assert.equal(await decryptText(remaining, oldMsg, null), 'before leave');
  assert.equal(await decryptText(remaining, newMsg, null), 'after leave');
  assert.match(await decryptText(leaver, newMsg, null), /Waiting for the room key/);
});

test('joiner wrapped later can decrypt current epoch', async () => {
  const creator = await generateIdentity();
  const joiner = await generateIdentity();
  const roomKey = await generateRoomKey();
  const forCreator = await wrapRoomKeyFor(creator.publicKeyB64, roomKey.raw);
  const creatorKey = await unwrapRoomKey(creator.privateKey, forCreator);
  const msg = await encryptText(creatorKey, 1, 'welcome');
  const forJoiner = await wrapRoomKeyFor(joiner.publicKeyB64, creatorKey.raw);
  const joinerKey = await unwrapRoomKey(joiner.privateKey, forJoiner);
  assert.equal(await decryptText(new Map([[1, joinerKey]]), msg, null), 'welcome');
});

test('legacy enc1 payload still decrypts with legacy key only', async () => {
  const legacy = await deriveLegacyRoomKey('ABC123', '');
  // Reproduce an enc1 payload the way the old client wrote it.
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, legacy, new TextEncoder().encode('old message')
  ));
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0); combined.set(ct, iv.length);
  let bin = '';
  combined.forEach((b) => { bin += String.fromCharCode(b); });
  const payload = 'enc1:' + btoa(bin);
  assert.equal(await decryptText(new Map(), payload, legacy), 'old message');
  assert.match(await decryptText(new Map(), payload, null), /Encrypted message/);
});

test('encrypt fails closed without a key', async () => {
  await assert.rejects(() => encryptText(null, 1, 'x'));
  const roomKey = await generateRoomKey();
  await assert.rejects(() => encryptText(roomKey, 0, 'x'));
});
