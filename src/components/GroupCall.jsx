import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase as sb } from '../lib/supabase';
import { CallMesh } from '../lib/callMesh';

// Group audio call for a room: every room member can join, no participant cap
// (full WebRTC mesh — see callMesh.js). Signaling rides Supabase Realtime
// broadcast on 'room-call-<room.id>'; payloads carry only a random ephemeral
// peerId, never the session_id. TURN credentials come from the
// 'turn-credentials' Edge Function so no TURN secret ships in the frontend.
//
// Integration: render inside the chat header actions, e.g.
//   <GroupCall room={room} sessionId={sessionId} displayName={displayName} />
// The phone button sits inline; the call panel drops down below it.

const STUN_FALLBACK = [{ urls: 'stun:stun.relay.metered.ca:80' }];
const ICE_FETCH_TIMEOUT_MS = 6000;
const MIC_CONSTRAINTS = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  video: false,
};

/* ---------- inline icons (same stroke style as Icons.jsx) ---------- */
const Svg = ({ size = 18, children }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
       strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const PhoneIcon = (p) => (
  <Svg {...p}><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" /></Svg>
);
const MicIcon = (p) => (
  <Svg {...p}><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v4M8 23h8" /></Svg>
);
const MicOffIcon = (p) => (
  <Svg {...p}><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v4M8 23h8" /><path d="M2 2l20 20" /></Svg>
);
const SpeakerIcon = (p) => (
  <Svg {...p}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></Svg>
);
const SpeakerOffIcon = (p) => (
  <Svg {...p}><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m22 9-6 6M16 9l6 6" /></Svg>
);
const XIcon = (p) => (
  <Svg {...p}><path d="M18 6 6 18M6 6l12 12" /></Svg>
);

/* ---------- ICE servers: Edge Function first, STUN-only fallback ---------- */
async function fetchIceServers(roomId, sessionId) {
  try {
    const invoke = sb.functions.invoke('turn-credentials', {
      body: { room_id: roomId, session_id: sessionId },
    });
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('turn-credentials timed out')), ICE_FETCH_TIMEOUT_MS);
    });
    const { data, error } = await Promise.race([invoke, timeout]);
    const servers = !error && data && Array.isArray(data.iceServers)
      ? data.iceServers.filter((s) => s && s.urls)
      : [];
    if (servers.length === 0) throw new Error('no ICE servers returned');
    return { iceServers: servers, relayUnavailable: false };
  } catch {
    return { iceServers: STUN_FALLBACK, relayUnavailable: true };
  }
}

function micErrorMessage(err) {
  if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
    return 'Microphone permission was denied. Allow microphone access in your browser to join the call.';
  }
  if (err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError')) {
    return 'No microphone was found on this device.';
  }
  if (err && err.name === 'NotReadableError') {
    return 'Your microphone is busy in another app. Close it and try again.';
  }
  return 'Could not start the call. Please try again.';
}

/* ---------- one remote participant's audio element ---------- */
function RemoteAudio({ stream, speakerOn, onBlocked, registerEl }) {
  const ref = useRef(null);

  useEffect(() => {
    registerEl(ref.current);
    return () => registerEl(null);
  }, [registerEl]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    const played = el.play();
    if (played && typeof played.catch === 'function') played.catch(() => onBlocked());
  }, [stream, onBlocked]);

  useEffect(() => {
    if (ref.current) ref.current.muted = !speakerOn;
  }, [speakerOn]);

  return <audio ref={ref} autoPlay playsInline />;
}

export default function GroupCall({ room, sessionId, displayName }) {
  const [peers, setPeers] = useState([]);
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [relayUnavailable, setRelayUnavailable] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [sinkSupported] = useState(
    () => typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype
  );

  const meshRef = useRef(null);
  const audioElsRef = useRef(new Map());
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;

  const roomId = room && room.id;

  // Listen for an active call from mount, joined or not.
  useEffect(() => {
    if (!roomId) return undefined;
    let channel = null;
    const mesh = new CallMesh({
      name: displayNameRef.current || 'Guest',
      sendSignal: (payload) => {
        if (!channel) return;
        const sent = channel.send({ type: 'broadcast', event: 'call-signal', payload });
        if (sent && typeof sent.catch === 'function') sent.catch(() => {});
      },
      onPeersChange: (snapshot) => {
        setPeers(snapshot);
        setJoined(mesh.joined);
        setMuted(mesh.muted);
      },
      onError: (err) => {
        // Signaling/ICE hiccups are non-fatal; mic errors surface in joinCall.
        // eslint-disable-next-line no-console
        console.warn('[group-call]', err);
      },
    });
    meshRef.current = mesh;

    channel = sb
      .channel('room-call-' + roomId)
      .on('broadcast', { event: 'call-signal' }, ({ payload }) => {
        mesh.handleSignal(payload).catch(() => {});
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') mesh.query();
      });

    return () => {
      mesh.destroy(); // sends bye if in call, stops tracks, closes PCs
      if (meshRef.current === mesh) meshRef.current = null;
      sb.removeChannel(channel);
      setPeers([]);
      setJoined(false);
      setMuted(false);
      setPanelOpen(false);
      setError('');
    };
  }, [roomId]);

  // Keep the announced name current.
  useEffect(() => {
    if (meshRef.current && displayName) meshRef.current.setName(displayName);
  }, [displayName]);

  const joinCall = useCallback(async () => {
    const mesh = meshRef.current;
    if (!mesh || mesh.joined || joining) return;
    setError('');
    setJoining(true);
    setPanelOpen(true);
    // Start the mic inside the click (user activation) while ICE credentials
    // are fetched in parallel, so neither waits on the other.
    const micPromise = navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
    const icePromise = fetchIceServers(roomId, sessionId);
    try {
      const stream = await micPromise;
      if (meshRef.current !== mesh) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ice = await icePromise;
      setRelayUnavailable(ice.relayUnavailable);
      await mesh.join(ice.iceServers, { stream });
    } catch (err) {
      setError(micErrorMessage(err));
    } finally {
      setJoining(false);
    }
  }, [joining, roomId, sessionId]);

  const leaveCall = useCallback(() => {
    if (meshRef.current) meshRef.current.leave();
    setPanelOpen(false);
    setError('');
    setRelayUnavailable(false);
    setAudioBlocked(false);
  }, []);

  const onPhoneClick = () => {
    if (joined) setPanelOpen((open) => !open);
    else joinCall();
  };

  const toggleMute = () => {
    if (meshRef.current) meshRef.current.toggleMute();
  };

  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    audioElsRef.current.forEach((el) => {
      el.muted = !next;
      if (typeof el.setSinkId === 'function') el.setSinkId('').catch(() => {});
    });
  };

  const enableAudio = () => {
    audioElsRef.current.forEach((el) => {
      const played = el.play();
      if (played && typeof played.catch === 'function') played.catch(() => {});
    });
    setAudioBlocked(false);
  };

  const onAudioBlocked = useCallback(() => setAudioBlocked(true), []);

  if (!roomId) return null;

  const discoveredCount = joined ? 0 : peers.length;
  const callActive = joined || discoveredCount > 0;
  const alone = joined && peers.length <= 1;
  const showPanel = panelOpen && (joined || joining || error);
  const phoneLabel = joined
    ? 'Group call — show or hide call panel'
    : discoveredCount > 0
      ? `Join group call (${discoveredCount} in call)`
      : 'Start group call';

  const stateLabel = (peer) => {
    if (peer.self) return peer.muted ? 'Muted' : 'Connected';
    if (peer.state === 'connected') return 'Connected';
    if (peer.state === 'failed') return 'Connection failed';
    return 'Connecting…';
  };

  return (
    <div className="group-call">
      <button
        type="button"
        className={`icon-btn group-call__btn${callActive ? ' group-call__btn--active' : ''}`}
        onClick={onPhoneClick}
        aria-label={phoneLabel}
        title={phoneLabel}
      >
        <PhoneIcon size={18} />
        {discoveredCount > 0 && <span className="group-call__badge">{discoveredCount}</span>}
      </button>

      {/* Remote audio lives outside the panel so collapsing it keeps sound. */}
      {peers
        .filter((peer) => !peer.self && peer.stream)
        .map((peer) => (
          <RemoteAudio
            key={peer.peerId}
            stream={peer.stream}
            speakerOn={speakerOn}
            onBlocked={onAudioBlocked}
            registerEl={(el) => {
              if (el) audioElsRef.current.set(peer.peerId, el);
              else audioElsRef.current.delete(peer.peerId);
            }}
          />
        ))}

      {showPanel && (
        <div className="group-call__panel" role="dialog" aria-label="Group call">
          <div className="group-call__head">
            <span className="group-call__title">
              <span className="group-call__dot" aria-hidden="true" />
              Group call
              {joined && <span className="group-call__count">{peers.length}</span>}
            </span>
            <button
              type="button"
              className="icon-btn group-call__collapse"
              onClick={() => setPanelOpen(false)}
              aria-label="Hide call panel"
            >
              <XIcon size={16} />
            </button>
          </div>

          {error ? (
            <div className="group-call__error" role="alert">
              <p>{error}</p>
              <div className="group-call__error-actions">
                <button type="button" className="group-call__retry" onClick={joinCall}>
                  Try again
                </button>
                <button
                  type="button"
                  className="group-call__dismiss"
                  onClick={() => { setError(''); setPanelOpen(false); }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : joining && !joined ? (
            <p className="group-call__waiting">Joining call…</p>
          ) : (
            <>
              <ul className="group-call__people">
                {peers.map((peer) => (
                  <li key={peer.peerId} className="group-call__person">
                    <span className="group-call__avatar" aria-hidden="true">
                      {(peer.name || '?').trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <span className="group-call__person-name">
                      {peer.name}
                      {peer.self ? ' (You)' : ''}
                    </span>
                    {peer.muted && (
                      <span className="group-call__muted-icon" title="Muted">
                        <MicOffIcon size={14} />
                      </span>
                    )}
                    <span className={`group-call__state group-call__state--${peer.self ? 'connected' : peer.state}`}>
                      {stateLabel(peer)}
                    </span>
                  </li>
                ))}
              </ul>

              {alone && <p className="group-call__waiting">Waiting for others to join…</p>}
              {relayUnavailable && (
                <p className="group-call__note">Relay unavailable — direct connection only</p>
              )}
              {audioBlocked && (
                <button type="button" className="group-call__enable-audio" onClick={enableAudio}>
                  Tap to enable audio
                </button>
              )}

              <div className="group-call__controls">
                <button
                  type="button"
                  className={`group-call__control${muted ? ' group-call__control--off' : ''}`}
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-pressed={muted}
                  title={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <MicOffIcon size={19} /> : <MicIcon size={19} />}
                </button>
                {sinkSupported && (
                  <button
                    type="button"
                    className={`group-call__control${speakerOn ? '' : ' group-call__control--off'}`}
                    onClick={toggleSpeaker}
                    aria-label={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}
                    aria-pressed={speakerOn}
                    title={speakerOn ? 'Speaker on' : 'Speaker off'}
                  >
                    {speakerOn ? <SpeakerIcon size={19} /> : <SpeakerOffIcon size={19} />}
                  </button>
                )}
                <button
                  type="button"
                  className="group-call__leave"
                  onClick={leaveCall}
                  aria-label="Leave call"
                  title="Leave call"
                >
                  <span className="group-call__leave-icon"><PhoneIcon size={19} /></span>
                  Leave
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
