// Group call mesh tests: node --test tests/call.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CallMesh, capOpusBitrate, createPeerId } from '../src/lib/callMesh.js';

/* ---------------- fakes ---------------- */

const SAMPLE_SDP = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 126',
  'a=rtpmap:111 opus/48000/2',
  'a=fmtp:111 minptime=10;useinbandfec=1',
  'a=rtpmap:63 red/48000/2',
  'a=rtpmap:126 telephone-event/8000',
  '',
].join('\r\n');

class FakeTrack {
  constructor() {
    this.kind = 'audio';
    this.enabled = true;
    this.stopped = false;
  }
  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  constructor() {
    this.track = new FakeTrack();
  }
  getTracks() {
    return [this.track];
  }
  getAudioTracks() {
    return [this.track];
  }
}

class FakeSender {
  constructor(track) {
    this.track = track;
    this.params = { encodings: [{}] };
    this.setParametersCalls = [];
  }
  getParameters() {
    return this.params;
  }
  async setParameters(params) {
    this.setParametersCalls.push(params);
    this.params = params;
  }
}

class FakePeerConnection {
  constructor(config) {
    this.config = config;
    this.signalingState = 'stable';
    this.iceConnectionState = 'new';
    this.localDescription = null;
    this.remoteDescription = null;
    this.senders = [];
    this.addedCandidates = [];
    this.closed = false;
    this.offerOptions = [];
    this.onicecandidate = null;
    this.ontrack = null;
    this.onnegotiationneeded = null;
    this.oniceconnectionstatechange = null;
  }
  addTrack(track) {
    const sender = new FakeSender(track);
    this.senders.push(sender);
    // Browsers fire negotiationneeded asynchronously after addTrack.
    queueMicrotask(() => {
      if (!this.closed && this.onnegotiationneeded) this.onnegotiationneeded();
    });
    return sender;
  }
  getSenders() {
    return this.senders;
  }
  async createOffer(options) {
    this.offerOptions.push(options);
    return { type: 'offer', sdp: SAMPLE_SDP };
  }
  async createAnswer() {
    return { type: 'answer', sdp: SAMPLE_SDP };
  }
  async setLocalDescription(desc) {
    if (desc.type === 'rollback') {
      this.localDescription = null;
      this.signalingState = 'stable';
      return;
    }
    this.localDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
  }
  async setRemoteDescription(desc) {
    this.remoteDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
  }
  async addIceCandidate(candidate) {
    if (!this.remoteDescription) {
      throw new Error('addIceCandidate called before remote description');
    }
    this.addedCandidates.push(candidate);
  }
  close() {
    this.closed = true;
    this.signalingState = 'closed';
  }
  emitIce(candidate) {
    if (this.onicecandidate) this.onicecandidate({ candidate });
  }
  setIceState(state) {
    this.iceConnectionState = state;
    if (this.oniceconnectionstatechange) this.oniceconnectionstatechange();
  }
}

/**
 * Wire meshes together like Supabase broadcast (sender does not get its own
 * message). Returns helpers to flush async delivery and inspect payloads.
 */
function makeNetwork() {
  const members = new Map(); // peerId -> mesh
  const pending = [];
  const sent = [];
  return {
    sent,
    add(mesh) {
      members.set(mesh.peerId, mesh);
    },
    sendSignalFrom(fromId) {
      return (payload) => {
        sent.push(payload);
        for (const [id, mesh] of members) {
          if (id === fromId) continue;
          pending.push(Promise.resolve().then(() => mesh.handleSignal(payload)));
        }
      };
    },
    async flush() {
      for (let i = 0; i < 100; i += 1) {
        const batch = pending.splice(0);
        await Promise.allSettled(batch);
        await new Promise((resolve) => setImmediate(resolve));
        if (pending.length === 0) {
          // One more turn for negotiation microtasks that send nothing.
          await new Promise((resolve) => setImmediate(resolve));
          if (pending.length === 0) return;
        }
      }
      throw new Error('network did not settle');
    },
  };
}

function makeMesh(network, { peerId, name, ...rest } = {}) {
  const pcs = [];
  const mesh = new CallMesh({
    peerId,
    name,
    sendSignal: network.sendSignalFrom(peerId),
    createPeerConnection: (config) => {
      const pc = new FakePeerConnection(config);
      pcs.push(pc);
      return pc;
    },
    getLocalStream: async () => new FakeStream(),
    iceServers: [{ urls: 'stun:stun.example:3478' }],
    ...rest,
  });
  mesh.testPcs = pcs;
  network.add(mesh);
  return mesh;
}

/* ---------------- capOpusBitrate ---------------- */

test('capOpusBitrate adds maxaveragebitrate and keeps other fmtp params', () => {
  const out = capOpusBitrate(SAMPLE_SDP);
  assert.match(out, /a=fmtp:111 minptime=10;useinbandfec=1;maxaveragebitrate=24000/);
  assert.match(out, /a=rtpmap:63 red\/48000\/2/);
  assert.ok(out.includes('\r\n'), 'CRLF line endings preserved');
});

test('capOpusBitrate replaces an existing maxaveragebitrate and honours kbps', () => {
  const sdp = SAMPLE_SDP.replace(
    'a=fmtp:111 minptime=10;useinbandfec=1',
    'a=fmtp:111 maxaveragebitrate=510000;useinbandfec=0'
  );
  const out = capOpusBitrate(sdp, 16);
  assert.match(out, /maxaveragebitrate=16000/);
  assert.match(out, /useinbandfec=1/);
  assert.doesNotMatch(out, /510000/);
  assert.equal(out.match(/maxaveragebitrate/g).length, 1);
});

test('capOpusBitrate inserts an fmtp line when Opus has none', () => {
  const sdp = SAMPLE_SDP.replace('a=fmtp:111 minptime=10;useinbandfec=1\r\n', '');
  const out = capOpusBitrate(sdp);
  assert.match(out, /a=rtpmap:111 opus\/48000\/2\r\na=fmtp:111 maxaveragebitrate=24000;useinbandfec=1/);
});

test('capOpusBitrate leaves SDP without Opus untouched', () => {
  const sdp = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 0\r\na=rtpmap:0 PCMU/8000\r\n';
  assert.equal(capOpusBitrate(sdp), sdp);
  assert.equal(capOpusBitrate(''), '');
});

test('createPeerId returns unique non-empty ids', () => {
  const a = createPeerId();
  const b = createPeerId();
  assert.ok(a && b && a !== b);
});

/* ---------------- discovery: hello / query ---------------- */

test('watcher discovers an active call via query/hello without joining', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' });
  const watcher = makeMesh(net, { peerId: 'peer-w', name: 'Wanda' });

  await alice.join();
  await bob.join();
  await net.flush();

  // Wanda never queried, but heartbeat-style hellos already told her.
  assert.deepEqual(
    watcher.snapshot().map((p) => p.name).sort(),
    ['Alice', 'Bob']
  );
  assert.equal(watcher.joined, false);
  assert.equal(watcher.testPcs.length, 0, 'watcher creates no peer connections');

  // A fresh watcher that missed the hellos learns the roster via query.
  const late = makeMesh(net, { peerId: 'peer-z', name: 'Zed' });
  late.query();
  await net.flush();
  assert.deepEqual(
    late.snapshot().map((p) => p.name).sort(),
    ['Alice', 'Bob']
  );
  // Replies are addressed to the querier only.
  const hellosToZed = net.sent.filter((p) => p.type === 'hello' && p.to === 'peer-z');
  assert.equal(hellosToZed.length, 2);

  alice.destroy();
  bob.destroy();
  watcher.destroy();
  late.destroy();
});

test('signaling payloads never contain session_id', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' });
  await alice.join();
  await bob.join();
  await net.flush();
  alice.toggleMute();
  alice.leave();
  await net.flush();
  assert.ok(net.sent.length > 0);
  for (const payload of net.sent) {
    assert.ok(!('session_id' in payload), `payload leaked session_id: ${JSON.stringify(payload)}`);
    assert.ok(payload.from, 'payload carries ephemeral peerId');
  }
  alice.destroy();
  bob.destroy();
});

/* ---------------- offer / answer between two meshes ---------------- */

test('two meshes negotiate a connection (perfect negotiation)', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' }); // polite
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' }); // impolite

  await alice.join();
  await net.flush();
  // Alone in the call: snapshot is just self.
  assert.deepEqual(alice.snapshot().map((p) => p.name), ['Alice']);
  assert.equal(alice.snapshot()[0].self, true);

  await bob.join();
  await net.flush();

  assert.equal(alice.testPcs.length, 1);
  assert.equal(bob.testPcs.length, 1);
  const [alicePc] = alice.testPcs;
  const [bobPc] = bob.testPcs;
  assert.equal(alicePc.signalingState, 'stable');
  assert.equal(bobPc.signalingState, 'stable');
  assert.ok(alicePc.remoteDescription, 'alice has a remote description');
  assert.ok(bobPc.remoteDescription, 'bob has a remote description');
  // Direct-first ICE config reaches the peer connection.
  assert.equal(alicePc.config.iceTransportPolicy, 'all');
  assert.deepEqual(alicePc.config.iceServers, [{ urls: 'stun:stun.example:3478' }]);
  // Offer/answer SDP was Opus-capped on the wire.
  const offers = net.sent.filter((p) => p.type === 'offer');
  const answers = net.sent.filter((p) => p.type === 'answer');
  assert.ok(offers.length >= 1 && answers.length >= 1);
  for (const p of [...offers, ...answers]) {
    assert.match(p.sdp.sdp, /maxaveragebitrate=24000/);
  }
  // Sender bitrate cap applied.
  assert.equal(alicePc.senders[0].params.encodings[0].maxBitrate, 24000);

  // Roster shows both, connecting until ICE reports connected.
  assert.deepEqual(alice.snapshot().map((p) => p.name), ['Alice', 'Bob']);
  assert.equal(alice.snapshot().find((p) => p.name === 'Bob').state, 'connecting');
  alicePc.setIceState('connected');
  bobPc.setIceState('connected');
  assert.equal(alice.snapshot().find((p) => p.name === 'Bob').state, 'connected');
  assert.equal(bob.snapshot().find((p) => p.name === 'Alice').state, 'connected');

  alice.destroy();
  bob.destroy();
});

test('a third participant joins the mesh (no participant cap)', async () => {
  const net = makeNetwork();
  const meshes = ['peer-a', 'peer-b', 'peer-c'].map((peerId, i) =>
    makeMesh(net, { peerId, name: ['Alice', 'Bob', 'Carol'][i] })
  );
  for (const mesh of meshes) {
    await mesh.join();
    await net.flush();
  }
  for (const mesh of meshes) {
    assert.equal(mesh.snapshot().length, 3, `${mesh.name} sees all 3 participants`);
    assert.equal(mesh.testPcs.length, 2, `${mesh.name} has a PC per other participant`);
    for (const pc of mesh.testPcs) assert.equal(pc.signalingState, 'stable');
  }
  meshes.forEach((m) => m.destroy());
});

/* ---------------- ICE queueing ---------------- */

test('ICE candidates arriving before the remote description are queued', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  await alice.join();
  await net.flush();

  const candidate = { candidate: 'candidate:1 1 udp 1 192.0.2.1 5000 typ host', sdpMid: '0' };
  // Candidate from a peer we have not seen an offer from yet.
  await alice.handleSignal({
    type: 'ice', from: 'peer-b', to: 'peer-a', name: 'Bob', muted: false, candidate,
  });
  assert.equal(alice.testPcs.length, 1);
  const [pc] = alice.testPcs;
  assert.equal(pc.addedCandidates.length, 0, 'candidate queued, not added early');

  // Bob's offer arrives; answering must flush the queue.
  await alice.handleSignal({
    type: 'offer', from: 'peer-b', to: 'peer-a', name: 'Bob', muted: false,
    sdp: { type: 'offer', sdp: SAMPLE_SDP },
  });
  await net.flush();
  assert.deepEqual(pc.addedCandidates, [candidate]);
  assert.equal(pc.signalingState, 'stable');
  const answer = net.sent.find((p) => p.type === 'answer' && p.to === 'peer-b');
  assert.ok(answer, 'answer sent to bob');

  // Candidates after the remote description go straight through.
  const late = { candidate: 'candidate:2 1 udp 1 192.0.2.2 5001 typ host', sdpMid: '0' };
  await alice.handleSignal({
    type: 'ice', from: 'peer-b', to: 'peer-a', name: 'Bob', muted: false, candidate: late,
  });
  assert.deepEqual(pc.addedCandidates, [candidate, late]);

  alice.destroy();
});

test('local ICE candidates are signaled to the right peer', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' });
  await alice.join();
  await bob.join();
  await net.flush();

  const candidate = { candidate: 'candidate:x', sdpMid: '0', toJSON() { return { candidate: 'candidate:x', sdpMid: '0' }; } };
  alice.testPcs[0].emitIce(candidate);
  alice.testPcs[0].emitIce(null); // end-of-candidates
  await net.flush();

  const ice = net.sent.filter((p) => p.type === 'ice' && p.from === 'peer-a');
  assert.equal(ice.length, 2);
  assert.equal(ice[0].to, 'peer-b');
  assert.deepEqual(ice[0].candidate, { candidate: 'candidate:x', sdpMid: '0' });
  assert.equal(ice[1].candidate, null);
  assert.equal(bob.testPcs[0].addedCandidates.length, 2);

  alice.destroy();
  bob.destroy();
});

/* ---------------- mute ---------------- */

test('toggleMute flips the track, broadcasts state, updates snapshots', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' });
  await alice.join();
  await bob.join();
  await net.flush();

  assert.equal(alice.toggleMute(), true);
  assert.equal(alice.localStream.track.enabled, false);
  assert.equal(alice.snapshot().find((p) => p.self).muted, true);
  await net.flush();
  assert.equal(bob.snapshot().find((p) => p.name === 'Alice').muted, true);
  const state = net.sent.find((p) => p.type === 'state' && p.from === 'peer-a');
  assert.equal(state.muted, true);

  assert.equal(alice.toggleMute(), false);
  assert.equal(alice.localStream.track.enabled, true);
  await net.flush();
  assert.equal(bob.snapshot().find((p) => p.name === 'Alice').muted, false);

  alice.destroy();
  bob.destroy();
});

/* ---------------- leave / bye / expiry ---------------- */

test('leave sends bye, stops tracks, closes PCs; peer removes the leaver', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice' });
  const bob = makeMesh(net, { peerId: 'peer-b', name: 'Bob' });
  await alice.join();
  await bob.join();
  await net.flush();
  const aliceTrack = alice.localStream.track;

  alice.leave();
  await net.flush();

  assert.equal(alice.joined, false);
  assert.equal(aliceTrack.stopped, true);
  assert.equal(alice.testPcs[0].closed, true);
  assert.ok(net.sent.some((p) => p.type === 'bye' && p.from === 'peer-a'));
  // Bob is alone again; Alice (now watching) still sees Bob in the call.
  assert.deepEqual(bob.snapshot().map((p) => p.name), ['Bob']);
  assert.deepEqual(alice.snapshot().map((p) => p.name), ['Bob']);
  assert.equal(alice.snapshot()[0].state, 'discovered');

  // Rejoining works after leaving.
  await alice.join();
  await net.flush();
  assert.deepEqual(alice.snapshot().map((p) => p.name), ['Alice', 'Bob']);
  assert.deepEqual(bob.snapshot().map((p) => p.name), ['Bob', 'Alice']);

  alice.destroy();
  bob.destroy();
});

test('discovered peers expire when heartbeats stop', async () => {
  const net = makeNetwork();
  const watcher = makeMesh(net, {
    peerId: 'peer-w', name: 'Wanda', expiryMs: 60, sweepMs: 10,
  });
  await watcher.handleSignal({ type: 'hello', from: 'peer-a', name: 'Alice', muted: false });
  assert.equal(watcher.snapshot().length, 1);
  await new Promise((resolve) => setTimeout(resolve, 160));
  assert.equal(watcher.snapshot().length, 0, 'peer expired after heartbeat silence');
  watcher.destroy();
});

test('heartbeat hello is broadcast while in call', async () => {
  const net = makeNetwork();
  const alice = makeMesh(net, { peerId: 'peer-a', name: 'Alice', heartbeatMs: 30 });
  await alice.join();
  const before = net.sent.filter((p) => p.type === 'hello').length;
  await new Promise((resolve) => setTimeout(resolve, 110));
  const after = net.sent.filter((p) => p.type === 'hello').length;
  assert.ok(after >= before + 2, `expected heartbeats, got ${after - before}`);
  alice.leave();
  const atLeave = net.sent.filter((p) => p.type === 'hello').length;
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(net.sent.filter((p) => p.type === 'hello').length, atLeave, 'no heartbeat after leave');
  alice.destroy();
});

/* ---------------- mic denial ---------------- */

test('microphone denial rejects join, reports error, stays out of the call', async () => {
  const net = makeNetwork();
  const errors = [];
  const denied = new Error('Permission denied');
  denied.name = 'NotAllowedError';
  const alice = makeMesh(net, {
    peerId: 'peer-a',
    name: 'Alice',
    getLocalStream: async () => { throw denied; },
    onError: (err) => errors.push(err),
  });
  await assert.rejects(() => alice.join(), /Permission denied/);
  assert.equal(alice.joined, false);
  assert.deepEqual(errors, [denied]);
  assert.equal(net.sent.filter((p) => p.type === 'hello').length, 0, 'no hello announced');
  alice.destroy();
});
