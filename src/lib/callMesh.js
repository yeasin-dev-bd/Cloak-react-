// Group audio call mesh: pure signaling/state logic, no React, no Supabase.
//
// One RTCPeerConnection per other participant (full mesh). Signaling payloads
// are handed to the injected `sendSignal` and received via `handleSignal`;
// the transport (Supabase Realtime broadcast) lives in GroupCall.jsx.
//
// Privacy: peers are identified only by a random ephemeral peerId created per
// CallMesh instance. The room session_id (the RPC credential) is never put
// in a signaling payload.
//
// Perfect negotiation: the peer with the lexicographically smaller peerId is
// "polite" and rolls back its own offer on a collision; the impolite peer
// ignores the colliding offer.

export const CALL_HEARTBEAT_MS = 5000;
export const CALL_PEER_EXPIRY_MS = 15000;
export const OPUS_MAX_BITRATE_BPS = 24000;

const MAX_RESTART_ATTEMPTS = 5;

/** Random ephemeral peer id for one call join. Never derived from session_id. */
export function createPeerId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = c.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Cap Opus in an SDP string: sets maxaveragebitrate=<kbps*1000> and
 * useinbandfec=1 on the fmtp line of every Opus payload type, inserting an
 * fmtp line when the SDP has none. Other fmtp params are preserved.
 * Returns the SDP unchanged when it contains no Opus.
 */
export function capOpusBitrate(sdp, kbps = 24) {
  if (typeof sdp !== 'string' || !sdp) return sdp;
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  const lines = sdp.split(/\r\n|\n/);

  const opusPayloads = new Set();
  for (const line of lines) {
    const m = /^a=rtpmap:(\d+)\s+opus\//i.exec(line.trim());
    if (m) opusPayloads.add(m[1]);
  }
  if (opusPayloads.size === 0) return sdp;

  const wanted = { maxaveragebitrate: String(Math.round(kbps * 1000)), useinbandfec: '1' };
  const seenFmtp = new Set();
  const out = [];

  for (const line of lines) {
    const m = /^a=fmtp:(\d+)\s+(.*)$/.exec(line.trim());
    if (m && opusPayloads.has(m[1])) {
      seenFmtp.add(m[1]);
      const params = new Map();
      for (const part of m[2].split(';')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const eq = trimmed.indexOf('=');
        if (eq === -1) params.set(trimmed, null);
        else params.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
      }
      for (const [key, value] of Object.entries(wanted)) params.set(key, value);
      const rendered = Array.from(params, ([k, v]) => (v === null ? k : `${k}=${v}`)).join(';');
      out.push(`a=fmtp:${m[1]} ${rendered}`);
    } else {
      out.push(line);
      const r = /^a=rtpmap:(\d+)\s+opus\//i.exec(line.trim());
      if (r && !seenFmtp.has(r[1])) {
        // Insert fmtp right after rtpmap; a later real fmtp line (rare order)
        // would duplicate it, so only insert when none exists anywhere.
        const hasFmtpLater = lines.some((l) => new RegExp(`^a=fmtp:${r[1]}\\s`).test(l.trim()));
        if (!hasFmtpLater) {
          seenFmtp.add(r[1]);
          out.push(`a=fmtp:${r[1]} maxaveragebitrate=${wanted.maxaveragebitrate};useinbandfec=1`);
        }
      }
    }
  }
  return out.join(eol);
}

function defaultGetLocalStream() {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
}

function defaultCreatePeerConnection(config) {
  return new RTCPeerConnection(config);
}

export class CallMesh {
  /**
   * @param {object} deps
   * @param {(payload: object) => void} deps.sendSignal  broadcast one payload
   * @param {(config: object) => RTCPeerConnection} [deps.createPeerConnection]
   * @param {() => Promise<MediaStream>} [deps.getLocalStream]
   * @param {Array} [deps.iceServers]  may also be passed to join()
   * @param {(peers: Array) => void} [deps.onPeersChange]  snapshot listener
   * @param {(err: Error) => void} [deps.onError]
   * @param {string} [deps.name]  display name announced to peers
   * @param {string} [deps.peerId]  injectable for tests; default random
   * @param {number} [deps.heartbeatMs]
   * @param {number} [deps.expiryMs]
   * @param {number} [deps.sweepMs]
   */
  constructor(deps = {}) {
    if (typeof deps.sendSignal !== 'function') {
      throw new Error('CallMesh requires a sendSignal function');
    }
    this.sendSignal = deps.sendSignal;
    this.createPeerConnection = deps.createPeerConnection || defaultCreatePeerConnection;
    this.getLocalStream = deps.getLocalStream || defaultGetLocalStream;
    this.iceServers = deps.iceServers || null;
    this.onPeersChange = deps.onPeersChange || (() => {});
    this.onError = deps.onError || (() => {});
    this.name = deps.name || 'Guest';
    this.peerId = deps.peerId || createPeerId();
    this.heartbeatMs = deps.heartbeatMs || CALL_HEARTBEAT_MS;
    this.expiryMs = deps.expiryMs || CALL_PEER_EXPIRY_MS;
    this.sweepMs = deps.sweepMs || 1000;

    this.joined = false;
    this.muted = false;
    this.localStream = null;
    this.peers = new Map(); // peerId -> peer record (excludes self)
    this.destroyed = false;

    this.heartbeatTimer = null;
    // Expiry sweep runs while watching too, so the "call active" badge
    // clears itself when the last participant leaves without a bye.
    this.sweepTimer = setInterval(() => this.sweepExpired(), this.sweepMs);
    if (this.sweepTimer && typeof this.sweepTimer.unref === 'function') this.sweepTimer.unref();
  }

  /* ---------------- snapshot ---------------- */

  /** Participants snapshot. Includes self (flagged) while joined; while not
   *  joined it lists discovered in-call peers (for the active-call badge). */
  snapshot() {
    const list = Array.from(this.peers.values(), (p) => ({
      peerId: p.peerId,
      name: p.name,
      muted: p.muted,
      state: p.state,
      stream: p.stream || null,
      self: false,
    }));
    list.sort((a, b) => a.name.localeCompare(b.name) || a.peerId.localeCompare(b.peerId));
    if (this.joined) {
      list.unshift({
        peerId: this.peerId,
        name: this.name,
        muted: this.muted,
        state: 'connected',
        stream: null,
        self: true,
      });
    }
    return list;
  }

  notify() {
    try {
      this.onPeersChange(this.snapshot());
    } catch {
      // Listener errors must not break signaling.
    }
  }

  setName(name) {
    if (!name || name === this.name) return;
    this.name = name;
    if (this.joined) {
      this.send({ type: 'state' });
      this.notify();
    }
  }

  /* ---------------- signaling out ---------------- */

  send(payload) {
    // name/muted ride along on every payload; session_id never does.
    this.sendSignal({ name: this.name, muted: this.muted, ...payload, from: this.peerId });
  }

  /** Ask in-call peers to announce themselves (call after subscribing). */
  query() {
    if (this.destroyed) return;
    if (this.joined) this.send({ type: 'hello' });
    else this.send({ type: 'query' });
  }

  /* ---------------- join / leave ---------------- */

  /**
   * Join the call. `iceServers` overrides the constructor value;
   * `options.stream` lets the caller start getUserMedia inside the click
   * handler (user-activation) while ICE credentials are fetched in parallel.
   * Rejects (and calls onError) when the microphone is unavailable.
   */
  async join(iceServers, options = {}) {
    if (this.joined || this.destroyed) return;
    if (Array.isArray(iceServers) && iceServers.length) this.iceServers = iceServers;

    let stream;
    try {
      stream = options.stream || (await this.getLocalStream());
    } catch (err) {
      this.onError(err);
      throw err;
    }
    if (this.destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.localStream = stream;
    this.muted = false;
    this.joined = true;

    // Connect to everyone already discovered while watching; their hello
    // replies / offers reconcile via perfect negotiation either way.
    for (const peer of this.peers.values()) this.ensurePeerConnection(peer);
    this.send({ type: 'hello' });

    this.heartbeatTimer = setInterval(() => {
      if (this.joined) this.send({ type: 'hello' });
    }, this.heartbeatMs);
    if (this.heartbeatTimer && typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
    this.notify();
  }

  leave() {
    if (!this.joined) return;
    this.joined = false;
    this.send({ type: 'bye' });
    // Refresh the discovered set so the badge reflects who stayed.
    this.send({ type: 'query' });

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const peer of this.peers.values()) {
      this.closePeerConnection(peer);
      peer.state = 'discovered';
      peer.stream = null;
      peer.pendingCandidates = [];
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.muted = false;
    this.notify();
  }

  /** Full teardown: leave the call and stop watching for one. */
  destroy() {
    if (this.destroyed) return;
    this.leave();
    this.destroyed = true;
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.peers.clear();
  }

  toggleMute() {
    if (!this.joined || !this.localStream) return this.muted;
    this.muted = !this.muted;
    for (const track of this.localStream.getAudioTracks()) track.enabled = !this.muted;
    this.send({ type: 'state' });
    this.notify();
    return this.muted;
  }

  /* ---------------- peer records ---------------- */

  ensurePeer(peerId, payload = {}) {
    let peer = this.peers.get(peerId);
    if (!peer) {
      peer = {
        peerId,
        name: payload.name || 'Guest',
        muted: !!payload.muted,
        state: 'discovered',
        stream: null,
        pc: null,
        polite: this.peerId < peerId,
        makingOffer: false,
        ignoreOffer: false,
        negotiationNeeded: false,
        pendingCandidates: [],
        restartAttempts: 0,
        restartTimer: null,
        lastSeen: Date.now(),
        chain: Promise.resolve(),
      };
      this.peers.set(peerId, peer);
    }
    peer.lastSeen = Date.now();
    if (payload.name) peer.name = payload.name;
    if (typeof payload.muted === 'boolean') peer.muted = payload.muted;
    return peer;
  }

  removePeer(peer) {
    this.closePeerConnection(peer);
    this.peers.delete(peer.peerId);
    this.notify();
  }

  closePeerConnection(peer) {
    if (peer.restartTimer) {
      clearTimeout(peer.restartTimer);
      peer.restartTimer = null;
    }
    if (peer.pc) {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.onnegotiationneeded = null;
      peer.pc.oniceconnectionstatechange = null;
      try {
        peer.pc.close();
      } catch {
        // Already closed.
      }
      peer.pc = null;
    }
    peer.makingOffer = false;
    peer.ignoreOffer = false;
    peer.negotiationNeeded = false;
  }

  sweepExpired() {
    const cutoff = Date.now() - this.expiryMs;
    let changed = false;
    for (const peer of Array.from(this.peers.values())) {
      if (peer.lastSeen < cutoff) {
        this.closePeerConnection(peer);
        this.peers.delete(peer.peerId);
        changed = true;
      }
    }
    if (changed) this.notify();
  }

  /* ---------------- peer connection setup ---------------- */

  ensurePeerConnection(peer) {
    if (peer.pc || !this.joined) return peer.pc;
    const pc = this.createPeerConnection({
      iceServers: this.iceServers || [],
      iceTransportPolicy: 'all', // direct first, relay only when needed
    });
    peer.pc = pc;
    peer.state = 'connecting';

    pc.onicecandidate = (event) => {
      const candidate = event.candidate
        ? typeof event.candidate.toJSON === 'function'
          ? event.candidate.toJSON()
          : event.candidate
        : null;
      this.send({ type: 'ice', to: peer.peerId, candidate });
    };
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        peer.stream = event.streams[0];
      } else if (event.track && typeof MediaStream !== 'undefined') {
        if (!peer.stream) peer.stream = new MediaStream();
        peer.stream.addTrack(event.track);
      }
      this.notify();
    };
    pc.onnegotiationneeded = () => {
      if (peer.negotiationNeeded) this.negotiate(peer).catch((err) => this.onError(err));
    };
    pc.oniceconnectionstatechange = () => this.onIceStateChange(peer);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        const sender = pc.addTrack(track, this.localStream);
        this.capSenderBitrate(sender);
      }
      peer.negotiationNeeded = true;
    }
    this.notify();
    return pc;
  }

  capSenderBitrate(sender) {
    try {
      if (!sender || typeof sender.getParameters !== 'function') return;
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
      params.encodings[0].maxBitrate = OPUS_MAX_BITRATE_BPS;
      const result = sender.setParameters(params);
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // SDP munging (capOpusBitrate) still caps the bitrate.
    }
  }

  onIceStateChange(peer) {
    const pc = peer.pc;
    if (!pc) return;
    const state = pc.iceConnectionState;
    if (state === 'connected' || state === 'completed') {
      peer.state = 'connected';
      peer.restartAttempts = 0;
      if (peer.restartTimer) {
        clearTimeout(peer.restartTimer);
        peer.restartTimer = null;
      }
      // Encodings exist for sure now; re-apply the bitrate cap.
      if (typeof pc.getSenders === 'function') {
        pc.getSenders().forEach((s) => this.capSenderBitrate(s));
      }
      this.notify();
    } else if (state === 'disconnected') {
      peer.state = 'connecting';
      this.notify();
      // Often transient; give it a few seconds before restarting ICE.
      // The impolite peer restarts first, the polite peer later as backup,
      // so both sides do not restart at the same moment.
      this.scheduleRestart(peer, peer.polite ? 8000 : 3000);
    } else if (state === 'failed') {
      peer.state = 'connecting';
      this.notify();
      this.scheduleRestart(peer, peer.polite ? 5000 : 0);
    }
  }

  scheduleRestart(peer, delayMs) {
    if (peer.restartTimer || peer.restartAttempts >= MAX_RESTART_ATTEMPTS) {
      if (peer.restartAttempts >= MAX_RESTART_ATTEMPTS && peer.state !== 'failed') {
        peer.state = 'failed';
        this.notify();
      }
      return;
    }
    peer.restartTimer = setTimeout(() => {
      peer.restartTimer = null;
      const pc = peer.pc;
      if (!pc || !this.joined) return;
      const state = pc.iceConnectionState;
      if (state !== 'disconnected' && state !== 'failed') return;
      peer.restartAttempts += 1;
      peer.negotiationNeeded = true;
      this.negotiate(peer, { iceRestart: true }).catch((err) => this.onError(err));
    }, delayMs);
    if (peer.restartTimer && typeof peer.restartTimer.unref === 'function') {
      peer.restartTimer.unref();
    }
  }

  /* ---------------- negotiation ---------------- */

  async negotiate(peer, options = {}) {
    const pc = peer.pc;
    if (!pc || peer.makingOffer || pc.signalingState !== 'stable') return;
    peer.makingOffer = true;
    peer.negotiationNeeded = false;
    try {
      const offer = await pc.createOffer(options.iceRestart ? { iceRestart: true } : undefined);
      if (pc.signalingState !== 'stable') return; // superseded while creating
      await this.setLocalDescriptionCapped(pc, offer);
      this.send({ type: 'offer', to: peer.peerId, sdp: pc.localDescription });
    } finally {
      peer.makingOffer = false;
    }
  }

  async setLocalDescriptionCapped(pc, description) {
    const capped = { type: description.type, sdp: capOpusBitrate(description.sdp) };
    try {
      await pc.setLocalDescription(capped);
    } catch {
      await pc.setLocalDescription(description);
    }
  }

  async flushCandidates(peer) {
    const pc = peer.pc;
    if (!pc || !pc.remoteDescription) return;
    const queued = peer.pendingCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        if (!peer.ignoreOffer) this.onError(err);
      }
    }
  }

  /* ---------------- signaling in ---------------- */

  /**
   * Handle one incoming payload. Returns a promise that settles when the
   * payload has been processed (per-peer operations are serialized).
   */
  handleSignal(payload) {
    if (this.destroyed || !payload || typeof payload !== 'object') return Promise.resolve();
    const { type, from, to } = payload;
    if (!type || !from || from === this.peerId) return Promise.resolve();
    if (to && to !== this.peerId) return Promise.resolve();

    if (type === 'query') {
      // Only in-call peers answer, so a querier learns the real call roster.
      if (this.joined) this.send({ type: 'hello', to: from });
      return Promise.resolve();
    }

    if (type === 'bye') {
      const peer = this.peers.get(from);
      if (peer) this.removePeer(peer);
      return Promise.resolve();
    }

    if (type === 'hello' || type === 'state') {
      const isNew = !this.peers.has(from);
      const peer = this.ensurePeer(from, payload);
      if (this.joined) this.ensurePeerConnection(peer);
      if (isNew || type === 'state') this.notify();
      return Promise.resolve();
    }

    if (type === 'offer' || type === 'answer' || type === 'ice') {
      if (!this.joined) return Promise.resolve();
      const peer = this.ensurePeer(from, payload);
      peer.chain = peer.chain
        .then(() => this.handleNegotiationSignal(peer, payload))
        .catch((err) => this.onError(err));
      return peer.chain;
    }

    return Promise.resolve();
  }

  async handleNegotiationSignal(peer, payload) {
    if (!this.joined || this.destroyed) return;
    const pc = this.ensurePeerConnection(peer);
    if (!pc) return;

    if (payload.type === 'ice') {
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(payload.candidate ?? null);
        } catch (err) {
          if (!peer.ignoreOffer) this.onError(err);
        }
      } else {
        peer.pendingCandidates.push(payload.candidate ?? null);
      }
      return;
    }

    const description = payload.sdp;
    if (!description || !description.type) return;

    if (description.type === 'offer') {
      const readyForOffer = !peer.makingOffer && pc.signalingState === 'stable';
      const collision = !readyForOffer;
      peer.ignoreOffer = collision && !peer.polite;
      if (peer.ignoreOffer) return;
      if (collision) {
        // Polite peer: roll our own offer back and take theirs. Our tracks
        // were added before answering, so the answer carries our audio and
        // no fresh offer is needed afterwards.
        await pc.setLocalDescription({ type: 'rollback' });
      }
      await pc.setRemoteDescription(description);
      peer.negotiationNeeded = false;
      await this.flushCandidates(peer);
      const answer = await pc.createAnswer();
      await this.setLocalDescriptionCapped(pc, answer);
      this.send({ type: 'answer', to: peer.peerId, sdp: pc.localDescription });
      this.notify();
    } else if (description.type === 'answer') {
      if (pc.signalingState === 'stable') return; // stray/duplicate answer
      await pc.setRemoteDescription(description);
      peer.ignoreOffer = false;
      await this.flushCandidates(peer);
      this.notify();
      if (peer.negotiationNeeded) {
        this.negotiate(peer).catch((err) => this.onError(err));
      }
    }
  }
}
