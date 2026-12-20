import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase as sb } from '../lib/supabase';
import {
  clearRoomKey, cryptoSupported, decryptText, deriveLegacyRoomKey, encryptText,
  generateRoomKey, getOrCreateIdentity, loadRoomKey, unwrapRoomKey, wrapRoomKeyFor
} from '../lib/crypto';
import { clearActiveRoom, getActiveRoom, getSessionId, getStoredName, saveActiveRoom, setStoredName } from '../lib/session';
import { notifyHidden, playPop, vibrate } from '../lib/notify';
import { EXPIRY_WARNING_MS } from '../config';
import { usePrefs } from './PrefsContext';

const RoomCtx = createContext(null);
export const useRoom = () => useContext(RoomCtx);

const rpc = async (fn, args) => {
  try {
    return await sb.rpc(fn, args);
  } catch (e) {
    return { data: null, error: e };
  }
};

export function RoomProvider({ children }) {
  const navigate = useNavigate();
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const go = useCallback((to, opts) => navRef.current(to, opts), []);

  const prefs = usePrefs();
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const sessionId = useMemo(() => getSessionId(), []);
  const [displayName, setDisplayName] = useState(getStoredName);
  const nameRef = useRef(displayName);
  nameRef.current = displayName;

  const [room, setRoom] = useState(null);
  const roomRef = useRef(null);
  const identityRef = useRef(null);
  const epochKeysRef = useRef(new Map());
  const currentEpochRef = useRef(0);
  const legacyKeyRef = useRef(null);
  const knownMemberRefsRef = useRef(null);
  const wrappedForRef = useRef(new Set());
  const keyRegisteredForRef = useRef(null);
  const keySyncInFlightRef = useRef(false);
  const forceRotateRef = useRef(false);
  const messagesRef = useRef([]);
  const seenRef = useRef(new Set());
  const lastMessageAtRef = useRef(null);
  const syncInFlightRef = useRef(false);
  const localCounter = useRef(0);

  const [messages, setMessages] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [typingName, setTypingName] = useState('');
  const [connection, setConnection] = useState('ok'); // ok | lost
  const [booting, setBooting] = useState(() => !!getActiveRoom());
  const [pending, setPending] = useState(null); // { room, password } — created but not entered yet
  const [preview, setPreview] = useState(null); // { info, code, name }
  const previewRef = useRef(null);
  previewRef.current = preview;
  const [modal, setModal] = useState(null); // 'banned' | 'warning' | null
  const [keyStatus, setKeyStatus] = useState('pending'); // pending | ready | unavailable

  const channelsRef = useRef({});
  const pollRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);
  const closedHandled = useRef(false);
  const closedByAdmin = useRef(false);
  const bootedRef = useRef(false);

  const rememberName = useCallback((n) => {
    setStoredName(n);
    setDisplayName(n);
    nameRef.current = n;
  }, []);

  /* ---------- small state helpers ---------- */

  const patchRoom = useCallback((patch) => {
    if (!roomRef.current) return;
    roomRef.current = { ...roomRef.current, ...patch };
    setRoom(roomRef.current);
  }, []);

  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const pushMessage = useCallback((msg) => {
    if (msg.id) {
      if (seenRef.current.has(msg.id)) return false;
      seenRef.current.add(msg.id);
    }
    if (msg.createdAt && (!lastMessageAtRef.current || msg.createdAt > lastMessageAtRef.current)) {
      lastMessageAtRef.current = msg.createdAt;
    }
    setMessages((prev) => [...prev, msg]);
    return true;
  }, []);

  const pushSystem = useCallback((content) => {
    setMessages((prev) => [...prev, { key: 'sys-' + (++localCounter.current), system: true, content }]);
  }, []);

  const hydrate = useCallback(async (m) => {
    const content = await decryptText(epochKeysRef.current, m.content, legacyKeyRef.current);
    const replyContent = m.reply_to_content != null
      ? await decryptText(epochKeysRef.current, m.reply_to_content, legacyKeyRef.current) : null;
    return {
      key: m.id,
      id: m.id,
      sender: m.sender_name,
      content,
      encContent: m.content,
      encReplyContent: m.reply_to_content,
      mine: typeof m.mine === 'boolean' ? m.mine : m.session_id === sessionId,
      createdAt: m.created_at,
      replyToSender: m.reply_to_sender,
      replyToContent: replyContent
    };
  }, [sessionId]);

  // When a new epoch key arrives, re-decrypt anything that was waiting on it.
  const rehydrateMessages = useCallback(async () => {
    const current = messagesRef.current;
    if (!current.some((m) => m.encContent)) return;
    const next = [];
    for (const m of current) {
      if (!m.encContent) { next.push(m); continue; }
      next.push({
        ...m,
        content: await decryptText(epochKeysRef.current, m.encContent, legacyKeyRef.current),
        replyToContent: m.encReplyContent != null
          ? await decryptText(epochKeysRef.current, m.encReplyContent, legacyKeyRef.current)
          : m.replyToContent
      });
    }
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const syncMessages = useCallback(async () => {
    const r = roomRef.current;
    if (!r || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      const { data, error } = await rpc('get_room_messages', {
        p_room_id: r.id,
        p_session_id: sessionId,
        p_since: lastMessageAtRef.current,
        p_limit: 500
      });
      if (error || !data || roomRef.current?.id !== r.id) return;
      for (const m of data) {
        if (m.created_at && (!lastMessageAtRef.current || m.created_at > lastMessageAtRef.current)) {
          lastMessageAtRef.current = m.created_at;
        }
        if (seenRef.current.has(m.id)) continue;
        const msg = await hydrate(m);
        if (roomRef.current?.id !== r.id) return;
        pushMessage(msg);
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, [sessionId, hydrate, pushMessage]);

  const refreshParticipants = useCallback(async () => {
    const r = roomRef.current;
    if (!r) return;
    const { data, error } = await rpc('get_room_members', {
      p_room_id: r.id,
      p_session_id: sessionId
    });
    if (!error && data && roomRef.current?.id === r.id) setParticipants(data);
  }, [sessionId]);


  /* ---------- E2EE key sync ----------
     Identity keypair lives on this device. The random room key for each
     epoch is wrapped per member; the server stores only public keys and
     wrapped keys. A joiner waits until an online member wraps the current
     epoch key for them. When a member leaves or is banned, a remaining
     member claims and publishes a fresh epoch so the departed member cannot
     read new messages. */

  const ensureIdentity = useCallback(async () => {
    if (!identityRef.current) identityRef.current = await getOrCreateIdentity();
    return identityRef.current;
  }, []);

  const fetchMyKeys = useCallback(async (r) => {
    const identity = await ensureIdentity();
    const { data, error } = await rpc('get_my_wrapped_keys', { p_room_id: r.id, p_session_id: sessionId });
    if (error || !data) return false;
    let gained = false;
    for (const row of data) {
      if (!row.ready || epochKeysRef.current.has(row.epoch)) continue;
      try {
        const entry = await unwrapRoomKey(identity.privateKey, row.wrapped_key);
        epochKeysRef.current.set(row.epoch, entry);
        gained = true;
      } catch (e) { /* invalid wrap: ignore, a member can re-wrap */ }
    }
    const epochs = [...epochKeysRef.current.keys()];
    if (epochs.length) currentEpochRef.current = Math.max(...epochs);
    if (gained) await rehydrateMessages();
    return gained;
  }, [sessionId, ensureIdentity, rehydrateMessages]);

  const wrapForMembers = useCallback(async (r, epoch, entry, directory) => {
    const wraps = [];
    for (const m of directory) {
      if (!m.public_key) continue;
      const marker = `${epoch}:${m.member_ref}:${m.public_key}`;
      if (wrappedForRef.current.has(marker)) continue;
      try {
        wraps.push({ member_ref: m.member_ref, wrapped_key: await wrapRoomKeyFor(m.public_key, entry.raw), marker });
      } catch (e) { /* skip a malformed public key */ }
    }
    if (!wraps.length) return true;
    const { error } = await rpc('submit_wrapped_keys', {
      p_room_id: r.id, p_session_id: sessionId, p_epoch: epoch,
      p_wraps: wraps.map(({ member_ref, wrapped_key }) => ({ member_ref, wrapped_key }))
    });
    if (error) return false;
    wraps.forEach((w) => wrappedForRef.current.add(w.marker));
    return true;
  }, [sessionId]);

  const claimAndPublishEpoch = useCallback(async (r, expectedEpoch, directory) => {
    const { data, error } = await rpc('claim_key_epoch', {
      p_room_id: r.id, p_session_id: sessionId, p_expected_epoch: expectedEpoch
    });
    if (error || !data || !data[0]) return false;
    const claim = data[0];
    if (!claim.claimed) return false;
    const entry = await generateRoomKey();
    const wraps = [];
    for (const m of directory) {
      if (!m.public_key) continue;
      try {
        wraps.push({ member_ref: m.member_ref, wrapped_key: await wrapRoomKeyFor(m.public_key, entry.raw) });
      } catch (e) { /* skip a malformed public key */ }
    }
    if (!wraps.length) return false;
    const published = await rpc('publish_key_epoch', {
      p_room_id: r.id, p_session_id: sessionId, p_epoch: claim.epoch, p_wraps: wraps
    });
    if (published.error) return false;
    epochKeysRef.current.set(claim.epoch, entry);
    currentEpochRef.current = claim.epoch;
    directory.forEach((m) => {
      if (m.public_key) wrappedForRef.current.add(`${claim.epoch}:${m.member_ref}:${m.public_key}`);
    });
    await rehydrateMessages();
    return true;
  }, [sessionId, rehydrateMessages]);

  const syncKeys = useCallback(async () => {
    const r = roomRef.current;
    if (!r || keySyncInFlightRef.current || !cryptoSupported()) return;
    keySyncInFlightRef.current = true;
    try {
      const identity = await ensureIdentity();
      if (keyRegisteredForRef.current !== r.id) {
        const reg = await rpc('register_member_key', {
          p_room_id: r.id, p_session_id: sessionId, p_public_key: identity.publicKeyB64
        });
        if (reg.error) { setKeyStatus('unavailable'); return; }
        keyRegisteredForRef.current = r.id;
      }
      const state = await rpc('get_key_epoch_state', { p_room_id: r.id, p_session_id: sessionId });
      if (state.error || !state.data || !state.data[0]) { setKeyStatus('unavailable'); return; }
      const serverEpoch = state.data[0].current_epoch || 0;
      const serverReady = !!state.data[0].ready;

      const dir = await rpc('get_room_key_directory', { p_room_id: r.id, p_session_id: sessionId });
      if (dir.error || !dir.data) { setKeyStatus('unavailable'); return; }
      const directory = dir.data;
      const refsNow = new Set(directory.map((m) => m.member_ref));
      const knownBefore = knownMemberRefsRef.current;
      const someoneLeft = knownBefore && [...knownBefore].some((ref) => !refsNow.has(ref));
      knownMemberRefsRef.current = refsNow;

      await fetchMyKeys(r);
      if (roomRef.current?.id !== r.id) return;

      const myEpoch = currentEpochRef.current;
      const haveCurrent = myEpoch > 0 && epochKeysRef.current.has(myEpoch);

      if (serverEpoch === 0) {
        // First upgraded member in the room creates epoch 1.
        await claimAndPublishEpoch(r, 0, directory);
      } else if (serverReady && serverEpoch > myEpoch) {
        await fetchMyKeys(r);
      } else if (!serverReady && serverEpoch > myEpoch && haveCurrent) {
        // A rotation claim is pending; if it goes stale the server lets us
        // take it over through the same claim call.
        await claimAndPublishEpoch(r, serverEpoch - 1, directory);
      }

      const epochNow = currentEpochRef.current;
      const entryNow = epochKeysRef.current.get(epochNow);
      if (entryNow && epochNow === serverEpoch || entryNow && serverEpoch === 0) {
        await wrapForMembers(r, epochNow, entryNow, directory);
      }

      if ((someoneLeft || forceRotateRef.current) && entryNow && directory.length > 0) {
        forceRotateRef.current = false;
        await claimAndPublishEpoch(r, epochNow, directory);
      }

      setKeyStatus(epochKeysRef.current.has(currentEpochRef.current) && currentEpochRef.current > 0
        ? 'ready' : 'pending');
    } catch (e) {
      setKeyStatus('unavailable');
    } finally {
      keySyncInFlightRef.current = false;
    }
  }, [sessionId, ensureIdentity, fetchMyKeys, wrapForMembers, claimAndPublishEpoch]);

  /* ---------- lifecycle ---------- */

  const stopLive = useCallback(() => {
    Object.values(channelsRef.current).forEach((c) => c && sb.removeChannel(c));
    channelsRef.current = {};
    clearInterval(pollRef.current);
    pollRef.current = null;
    clearTimeout(typingTimer.current);
  }, []);

  useEffect(() => () => stopLive(), [stopLive]);

  const releaseRoom = useCallback(() => {
    stopLive();
    roomRef.current = null;
    epochKeysRef.current = new Map();
    currentEpochRef.current = 0;
    legacyKeyRef.current = null;
    knownMemberRefsRef.current = null;
    wrappedForRef.current = new Set();
    keyRegisteredForRef.current = null;
    forceRotateRef.current = false;
    setKeyStatus('pending');
    seenRef.current.clear();
    setTypingName('');
    setConnection('ok');
    setModal(null);
    // Deferred so the route has already changed before guards see `room === null`.
    setTimeout(() => {
      if (roomRef.current) return;
      setRoom(null);
      setMessages([]);
      setParticipants([]);
    }, 0);
  }, [stopLive]);

  const handleRoomClosed = useCallback((selfInitiated = false) => {
    const r = roomRef.current;
    if (!r || closedHandled.current) return;
    closedHandled.current = true;
    const expired = !!(r.expires_at && new Date(r.expires_at).getTime() <= Date.now());
    const byAdmin = closedByAdmin.current;
    clearActiveRoom();
    clearRoomKey(r.id);

    let reason = 'owner';
    if (selfInitiated) reason = 'self';
    else if (byAdmin) reason = 'admin';
    else if (expired) reason = 'expired';

    if (!selfInitiated) {
      const { notificationsEnabled } = prefsRef.current;
      if (reason === 'admin') notifyHidden(notificationsEnabled, 'Room Closed by Admin', 'An administrator closed this room.', 'cloak-room-event');
      else if (reason === 'expired') notifyHidden(notificationsEnabled, 'Session Expired', "This room's timer ran out and it has closed.", 'cloak-room-event');
      else notifyHidden(notificationsEnabled, 'Room Closed', 'The host closed this room.', 'cloak-room-event');
    }

    go(reason === 'expired' ? '/session-expired' : '/room-closed', { replace: true, state: { reason } });
    releaseRoom();
  }, [go, releaseRoom]);

  const handleBanned = useCallback(() => {
    const r = roomRef.current;
    if (!r || closedHandled.current) return;
    closedHandled.current = true;
    clearActiveRoom();
    clearRoomKey(r.id);
    stopLive();
    notifyHidden(prefsRef.current.notificationsEnabled, 'Removed from Room', 'The host removed you from this room.', 'cloak-room-event');
    setModal('banned');
  }, [stopLive]);

  const dismissBanned = useCallback(() => {
    go('/', { replace: true });
    releaseRoom();
  }, [go, releaseRoom]);

  const subscribe = useCallback((r) => {
    const onStatus = (status) => {
      if (status === 'SUBSCRIBED') setConnection('ok');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('lost');
    };

    channelsRef.current.msg = sb.channel('room-messages-' + r.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${r.id}` }, async (payload) => {
        const m = payload.new;
        if (m.session_id === sessionId) return;
        setTypingName('');
        const msg = await hydrate(m);
        if (pushMessage(msg)) {
          vibrate(12);
          playPop(prefsRef.current.soundEnabled);
          notifyHidden(prefsRef.current.notificationsEnabled, m.sender_name || 'New message', msg.content);
        }
      })
      .on('broadcast', { event: 'typing' }, (payload) => {
        if (payload.payload.session_id === sessionId) return;
        setTypingName(payload.payload.name);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTypingName(''), 2500);
      })
      .subscribe(onStatus);

    channelsRef.current.room = sb.channel('room-state-' + r.id)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'rooms', filter: `id=eq.${r.id}` }, () => handleRoomClosed(false))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${r.id}` }, async (payload) => {
        const cur = roomRef.current;
        if (!cur) return;
        const n = payload.new;
        if (n.admin_closing === true) closedByAdmin.current = true;
        if (n.last_banned_session_id && n.last_banned_session_id === sessionId) {
          handleBanned();
          return;
        }
        const patch = { max_members: n.max_members, member_count: n.member_count };
        if (n.expires_at !== cur.expires_at) patch.expires_at = n.expires_at;
        const nowHasPassword = !!n.password_hash;
        if (nowHasPassword !== cur.has_password) {
          // The password is access control only; the E2EE room key is random
          // and wrapped per member, so it does not change with the password.
          patch.has_password = nowHasPassword;
        }
        patchRoom(patch);
      })
      .subscribe(onStatus);

    channelsRef.current.members = sb.channel('room-members-' + r.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_members', filter: `room_id=eq.${r.id}` }, (payload) => {
        if (payload.new.session_id !== sessionId) pushSystem(`${payload.new.display_name} joined the room`);
        refreshParticipants();
      })
      .subscribe();

    pollRef.current = setInterval(async () => {
      const cur = roomRef.current;
      if (!cur || closedHandled.current) return;
      await syncKeys();
      await syncMessages();
      refreshParticipants();
      const { data, error } = await rpc('poll_room', { p_room_id: cur.id, p_session_id: sessionId });
      if (error) { setConnection('lost'); return; } // a network blip is not a closed room
      setConnection('ok');
      const row = data && data[0];
      if (!row || row.status === 'closed') {
        handleRoomClosed(false);
        return;
      }
      if (row.status === 'banned') {
        handleBanned();
        return;
      }
      if (row.admin_closing) closedByAdmin.current = true;
      patchRoom({
        member_count: row.member_count,
        max_members: row.max_members,
        has_password: row.has_password,
        expires_at: row.expires_at
      });
    }, 3000);
  }, [sessionId, hydrate, pushMessage, pushSystem, handleRoomClosed, handleBanned, patchRoom, refreshParticipants, syncMessages, syncKeys]);

  const enterRoom = useCallback(async (r, opts = {}) => {
    stopLive();
    closedHandled.current = false;
    closedByAdmin.current = false;
    roomRef.current = r;
    setRoom(r);
    saveActiveRoom(r);
    seenRef.current.clear();
    lastMessageAtRef.current = null;
    syncInFlightRef.current = false;
    setParticipants([]);
    setTypingName('');
    setConnection('ok');
    setModal(null);
    epochKeysRef.current = new Map();
    currentEpochRef.current = 0;
    knownMemberRefsRef.current = null;
    wrappedForRef.current = new Set();
    keyRegisteredForRef.current = null;
    forceRotateRef.current = false;
    setKeyStatus('pending');
    const cachedLegacy = await loadRoomKey(r.id);
    if (cachedLegacy) legacyKeyRef.current = cachedLegacy;
    setMessages(opts.systemNote ? [{ key: 'sys-' + (++localCounter.current), system: true, content: opts.systemNote }] : []);
    go('/chat', { replace: true });
    subscribe(r);
    refreshParticipants();
    await syncKeys();
    if (!opts.skipHistory) await syncMessages();
  }, [go, stopLive, subscribe, refreshParticipants, syncMessages, syncKeys]);

  /* ---------- resume an active room on first load ---------- */

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const saved = getActiveRoom();
    if (!saved) { setBooting(false); return; }
    (async () => {
      try {
        const { data, error } = await rpc('resume_room', { p_room_id: saved.id, p_session_id: sessionId });
        if (error || !data || data.length === 0) {
          clearActiveRoom();
          clearRoomKey(saved.id);
          return;
        }
        const r = data[0];
        // E2EE keys are fetched as wraps for this device identity in
        // enterRoom/syncKeys; the password no longer derives any key.
        await enterRoom(r);
      } catch (e) {
        clearActiveRoom();
      } finally {
        setBooting(false);
      }
    })();
  }, [sessionId, enterRoom, go]);

  /* ---------- "session ending soon" warning ---------- */

  useEffect(() => {
    if (!room?.expires_at) return undefined;
    const msLeft = new Date(room.expires_at).getTime() - Date.now();
    if (msLeft <= 0) return undefined;
    const t = setTimeout(() => {
      if (roomRef.current && !closedHandled.current) {
        setModal((m) => m || 'warning');
        notifyHidden(prefsRef.current.notificationsEnabled, 'Session Ending Soon', 'This room will close in less than a minute.', 'cloak-room-event');
      }
    }, Math.max(msLeft - EXPIRY_WARNING_MS, 0));
    return () => clearTimeout(t);
  }, [room?.id, room?.expires_at]);

  /* ---------- actions ---------- */

  const createRoom = useCallback(async ({ name, maxMembers, durationMinutes, password }) => {
    if (!cryptoSupported()) return { ok: false, error: 'CRYPTO_UNAVAILABLE' };
    const { data, error } = await rpc('create_room', {
      p_creator_name: name,
      p_session_id: sessionId,
      p_max_members: maxMembers,
      p_password: password || null,
      p_duration_minutes: durationMinutes
    });
    if (error || !data || data.length === 0) return { ok: false };
    rememberName(name);
    setPending({ room: data[0], password: password || '' });
    go('/created');
    return { ok: true };
  }, [sessionId, rememberName, go]);

  const startChatting = useCallback(async () => {
    if (!pending || !cryptoSupported()) return false;
    const { room: r } = pending;
    try {
      await ensureIdentity();
      setPending(null);
      await enterRoom(r, { systemNote: `Conversation started. Your code is ${r.code}.`, skipHistory: true });
      return true;
    } catch (e) {
      return false;
    }
  }, [pending, enterRoom, ensureIdentity]);

  const discardPending = useCallback(async () => {
    if (pending) {
      const { error } = await rpc('close_room', { p_room_id: pending.room.id, p_session_id: sessionId });
      if (error) return false;
    }
    setPending(null);
    go('/', { replace: true });
    return true;
  }, [pending, sessionId, go]);

  const previewRoom = useCallback(async (code, name) => {
    const { data, error } = await rpc('preview_room', { p_code: code });
    if (error) return { ok: false, error: 'GENERIC' };
    if (!data || data.length === 0) {
      go('/room-not-found');
      return { ok: false, error: 'NOT_FOUND' };
    }
    rememberName(name);
    setPreview({ info: data[0], code, name });
    go('/preview');
    return { ok: true };
  }, [go, rememberName]);

  const clearPreview = useCallback(() => setPreview(null), []);

  const joinRoom = useCallback(async (password) => {
    if (!cryptoSupported()) return { ok: false, error: 'CRYPTO_UNAVAILABLE' };
    const pv = previewRef.current;
    if (!pv) return { ok: false, error: 'GENERIC' };
    const { data, error } = await rpc('join_room', {
      p_code: pv.code,
      p_display_name: pv.name,
      p_session_id: sessionId,
      p_password: password || null
    });
    if (error || !data || data.length === 0) {
      const msg = (error && error.message) || '';
      if (msg.includes('WRONG_PASSWORD')) return { ok: false, error: 'WRONG_PASSWORD' };
      if (msg.includes('BANNED')) {
        go('/join', { replace: true, state: { error: "You were removed from this room and can't rejoin." } });
        return { ok: false, error: 'BANNED' };
      }
      if (msg.includes('ROOM_FULL')) {
        go('/join', { replace: true, state: { error: 'That room just became full.' } });
        return { ok: false, error: 'ROOM_FULL' };
      }
      if (msg.includes('ROOM_NOT_FOUND') || !error) {
        go('/room-not-found');
        return { ok: false, error: 'NOT_FOUND' };
      }
      return { ok: false, error: 'GENERIC' };
    }
    const joined = data[0];
    try {
      await ensureIdentity();
      // Legacy enc1 history in a pre-upgrade room needs the old derived key;
      // keep it read-only. New messages always use the wrapped epoch key.
      legacyKeyRef.current = await deriveLegacyRoomKey(joined.code, password || '').catch(() => null);
      setPreview(null);
      await enterRoom(joined, { systemNote: `You joined the conversation. Share code ${joined.code} to invite someone.` });
      return { ok: true };
    } catch (e) {
      await rpc('leave_room', { p_room_id: joined.id, p_session_id: sessionId });
      return { ok: false, error: 'CRYPTO_UNAVAILABLE' };
    }
  }, [sessionId, go, enterRoom, ensureIdentity]);

  const sendMessage = useCallback(async (text, reply) => {
    const r = roomRef.current;
    const t = text.trim();
    if (!t || !r) return false;
    const localKey = 'local-' + (++localCounter.current);
    setMessages((prev) => [...prev, {
      key: localKey,
      id: null,
      sender: nameRef.current,
      content: t,
      mine: true,
      createdAt: new Date().toISOString(),
      replyToSender: reply ? reply.sender : null,
      replyToContent: reply ? reply.content : null
    }]);
    let encContent;
    let encReply;
    try {
      const epoch = currentEpochRef.current;
      const entry = epochKeysRef.current.get(epoch);
      if (!entry) throw new Error('ROOM_KEY_PENDING');
      encContent = await encryptText(entry, epoch, t);
      encReply = reply ? await encryptText(entry, epoch, reply.content) : null;
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.key !== localKey));
      return false;
    }
    const { data, error } = await rpc('send_message', {
      p_room_id: r.id,
      p_session_id: sessionId,
      p_content: encContent,
      p_reply_to_sender: reply ? reply.sender : null,
      p_reply_to_content: encReply
    });
    if (error || !data || !data[0]) {
      setMessages((prev) => prev.map((m) => (m.key === localKey ? { ...m, failed: true } : m)));
      return false;
    }
    const saved = data[0];
    if (seenRef.current.has(saved.id)) {
      // The poll already delivered the stored copy — drop the optimistic one.
      setMessages((prev) => prev.filter((m) => m.key !== localKey));
    } else {
      seenRef.current.add(saved.id);
      setMessages((prev) => prev.map((m) => (m.key === localKey ? { ...m, id: saved.id, createdAt: saved.created_at || m.createdAt } : m)));
    }
    return true;
  }, [sessionId]);

  const sendTyping = useCallback(() => {
    const ch = channelsRef.current.msg;
    if (!ch || !roomRef.current) return;
    const now = Date.now();
    if (now - lastTypingSent.current < 1500) return;
    lastTypingSent.current = now;
    ch.send({ type: 'broadcast', event: 'typing', payload: { name: nameRef.current, session_id: sessionId } });
  }, [sessionId]);

  const closeRoom = useCallback(async () => {
    const r = roomRef.current;
    if (!r) return;
    const { error } = await rpc('close_room', { p_room_id: r.id, p_session_id: sessionId });
    if (error) return false;
    handleRoomClosed(true);
    return true;
  }, [sessionId, handleRoomClosed]);

  const leaveRoom = useCallback(async () => {
    const r = roomRef.current;
    if (!r) return;
    const { error } = await rpc('leave_room', { p_room_id: r.id, p_session_id: sessionId });
    if (error) return false;
    closedHandled.current = true;
    clearActiveRoom();
    clearRoomKey(r.id);
    go('/', { replace: true });
    releaseRoom();
    return true;
  }, [sessionId, go, releaseRoom]);

  const setMemberLimit = useCallback(async (n) => {
    const r = roomRef.current;
    if (!r) return false;
    const { data, error } = await rpc('update_member_limit', { p_room_id: r.id, p_session_id: sessionId, p_new_limit: n });
    if (error || !data || data.length === 0) return false;
    // merge, never replace — the room object carries client-only state
    patchRoom({
      max_members: data[0].max_members,
      member_count: data[0].member_count,
      has_password: data[0].has_password,
      expires_at: data[0].expires_at
    });
    saveActiveRoom(roomRef.current);
    return true;
  }, [sessionId, patchRoom]);

  const setRoomPassword = useCallback(async (newPassword) => {
    const r = roomRef.current;
    if (!r) return { ok: false, message: 'This room no longer exists.' };
    const { data, error } = await rpc('set_room_password', { p_room_id: r.id, p_session_id: sessionId, p_new_password: newPassword });
    if (error || !data || data.length === 0) {
      const msg = (error && error.message) || '';
      return {
        ok: false,
        message: msg.includes('NOT_CREATOR') ? 'Only the room creator can do this.'
          : msg.includes('ROOM_NOT_FOUND') ? 'This room no longer exists.'
          : msg.includes('ROOM_HAS_MEMBERS') ? 'Other members must leave before you can change the room password.'
          : msg.includes('PASSWORD_TOO_SHORT') ? 'Use at least 6 characters for the room password.'
          : 'Something went wrong, try again.'
      };
    }
    patchRoom({ has_password: data[0].has_password, expires_at: data[0].expires_at });
    return { ok: true };
  }, [sessionId, patchRoom]);

  const banMember = useCallback(async (targetRef) => {
    const r = roomRef.current;
    if (!r) return false;
    const { data, error } = await rpc('ban_member', { p_room_id: r.id, p_session_id: sessionId, p_target_ref: targetRef });
    if (error || !data || data.length === 0) return false;
    patchRoom({ member_count: data[0].member_count });
    refreshParticipants();
    // Rotate the room key so the removed member cannot read new messages.
    forceRotateRef.current = true;
    knownMemberRefsRef.current = null;
    syncKeys();
    return true;
  }, [sessionId, patchRoom, refreshParticipants, syncKeys]);

  const extendSession = useCallback(async (minutes) => {
    const r = roomRef.current;
    if (!r) return 'closed';
    const { data, error } = await rpc('extend_room_session', { p_room_id: r.id, p_session_id: sessionId, p_extra_minutes: minutes });
    if (error || !data || data.length === 0) return 'closed';
    patchRoom({ expires_at: data[0].expires_at });
    setModal(null);
    return 'ok';
  }, [sessionId, patchRoom]);

  const clearLocalChat = useCallback(() => setMessages([]), []);
  const closeModal = useCallback(() => setModal(null), []);

  const value = {
    sessionId, displayName, rememberName,
    booting, room, messages, participants, typingName, connection, keyStatus,
    pending, preview, modal,
    createRoom, startChatting, discardPending,
    previewRoom, clearPreview, joinRoom,
    sendMessage, sendTyping,
    closeRoom, leaveRoom, setMemberLimit, setRoomPassword, banMember, extendSession,
    clearLocalChat, closeModal, dismissBanned, handleRoomClosed, refreshParticipants
  };

  return <RoomCtx.Provider value={value}>{children}</RoomCtx.Provider>;
}
