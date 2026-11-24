import { useRef, useState } from 'react';
import { useRoom } from '../context/RoomContext';
import { useToast } from '../context/ToastContext';
import { copyText, vibrate } from '../lib/notify';
import { formatCountdown, formatTime } from '../lib/format';
import { BanConfirmModal } from './RoomModals';
import { Ban, Check, CheckDouble, Clock, Copy, Crown, Lock, X } from './Icons';
import { Avatar } from './ui';
import { useMsLeft } from './hooks';
import { EXPIRY_WARNING_MS } from '../config';

/* ---------- one chat message (swipe right to reply) ---------- */

export function MessageBubble({ msg, onReply }) {
  const [dx, setDx] = useState(0);
  const drag = useRef(null);
  const moved = useRef(false);
  const [timeHint, setTimeHint] = useState(false);

  const onDown = (e) => {
    drag.current = { x: e.clientX };
    moved.current = false;
    if (e.currentTarget.setPointerCapture) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
  };
  const onMove = (e) => {
    if (!drag.current) return;
    const d = Math.max(0, Math.min(90, e.clientX - drag.current.x));
    if (d > 4) moved.current = true;
    setDx(d);
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dx > 60) { onReply(msg); vibrate(8); }
    setDx(0);
  };

  const bubble = (
    <div
      className={`bubble ${msg.mine ? 'bubble--mine' : 'bubble--theirs'} ${dx ? 'is-swiping' : ''}`}
      style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClick={() => { if (!moved.current) setTimeHint((v) => !v); }}
    >
      {msg.replyToContent && (
        <div className="bubble__quote">
          <b>{msg.replyToSender}</b>
          <span>{msg.replyToContent}</span>
        </div>
      )}
      <span className="bubble__text">{msg.content}</span>
      <span className={`bubble__meta ${timeHint ? 'show' : ''}`}>
        {msg.failed ? <em className="bubble__failed">Failed to send</em> : formatTime(msg.createdAt)}
        {msg.mine && !msg.failed && (msg.id ? <CheckDouble size={13} /> : <Check size={13} />)}
      </span>
    </div>
  );

  if (msg.mine) return <div className="msg-row mine">{bubble}</div>;
  return (
    <div className="msg-row theirs">
      <Avatar name={msg.sender} size={32} />
      <div className="msg-col">
        <span className="msg-sender">{msg.sender}</span>
        {bubble}
      </div>
    </div>
  );
}

/* ---------- countdown pill in the header ---------- */

export function SessionTimer({ expiresAt }) {
  const ms = useMsLeft(expiresAt);
  if (ms == null) return null;
  return (
    <span className={`stat-pill ${ms <= EXPIRY_WARNING_MS ? 'urgent' : ''}`} title="Time left">
      <Clock size={14} /> {formatCountdown(ms)}
    </span>
  );
}

/* ---------- participants (sidebar on desktop, slide-over on mobile) ---------- */

export function Participants({ open, onClose }) {
  const { room, participants, sessionId } = useRoom();
  const toast = useToast();
  const [banTarget, setBanTarget] = useState(null);

  const copy = () => {
    copyText(room.code);
    toast('Copied to clipboard!', 'success');
    vibrate(10);
  };

  return (
    <>
      {open && <div className="aside-backdrop" onClick={onClose} />}
      <aside className={`chat__aside ${open ? 'open' : ''}`}>
        <div className="aside__head">
          <h2>Participants <span className="muted">({room.member_count})</span></h2>
          <button type="button" className="icon-btn aside__close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <ul className="people">
          {participants.length === 0 && <li className="people__empty">No one here yet.</li>}
          {participants.map((m) => (
            <li key={m.session_id} className="people__row">
              <Avatar name={m.display_name} size={34} />
              <div className="people__name">
                <span>{m.display_name}{m.session_id === sessionId ? ' (You)' : ''}</span>
                {m.is_creator && <small>Creator</small>}
              </div>
              {m.is_creator && <span className="crown" title="Creator"><Crown /></span>}
              <span className="online-dot" title="Online" />
              {room.is_creator && m.session_id !== sessionId && (
                <button type="button" className="icon-btn icon-btn--danger" title="Remove" onClick={() => setBanTarget(m)}><Ban size={16} /></button>
              )}
            </li>
          ))}
        </ul>

        <div className="aside__invite">
          <p>Invite others by sharing</p>
          <button type="button" className="code-pill code-pill--block" onClick={copy}>
            {room.has_password && <Lock size={13} />}
            <b>{room.code}</b>
            <Copy size={15} />
          </button>
        </div>

        <dl className="info-list info-list--compact">
          <div><dt>Members</dt><dd>{room.member_count} / {room.max_members}</dd></div>
          <div><dt>Password</dt><dd>{room.has_password ? 'Protected' : 'None'}</dd></div>
          <div><dt>Session ends</dt><dd>{room.expires_at ? formatTime(room.expires_at) : 'No limit'}</dd></div>
          <div><dt>Your role</dt><dd>{room.is_creator ? 'Creator' : 'Member'}</dd></div>
        </dl>
      </aside>
      {banTarget && <BanConfirmModal member={banTarget} onClose={() => setBanTarget(null)} />}
    </>
  );
}
