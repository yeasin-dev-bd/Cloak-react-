import { useState } from 'react';
import { useRoom } from '../context/RoomContext';
import { useToast } from '../context/ToastContext';
import { EXTEND_OPTIONS, MEMBER_LIMITS } from '../config';
import { Illustration } from './Illustrations';
import { Ban, Clock, Lock, Trash } from './Icons';
import { Button, ErrorText, Modal, PasswordField, Toggle } from './ui';
import { useOnline } from './hooks';

const IconBubble = ({ children, tone = 'primary' }) => <div className={`modal__icon modal__icon--${tone}`}>{children}</div>;

/* Creator: close for everyone. Member: just leave. */
export function CloseLeaveModal({ onClose }) {
  const { room, closeRoom, leaveRoom } = useRoom();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!room) return null;

  const run = async (fn) => {
    setBusy(true);
    const ok = await fn();
    if (!ok) {
      setBusy(false);
      toast('The request failed. Check your connection and try again.', 'error');
      return;
    }
    onClose();
  };

  if (room.is_creator) {
    return (
      <Modal onClose={onClose}>
        <IconBubble tone="danger"><Trash size={26} /></IconBubble>
        <h3>Close this conversation?</h3>
        <p>Everything will be permanently deleted for everyone. This can't be undone.</p>
        <Button variant="danger" loading={busy} onClick={() => run(closeRoom)}>Yes, Close Room</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </Modal>
    );
  }
  return (
    <Modal onClose={onClose}>
      <h3>Leave this room?</h3>
      <p>You'll exit the conversation, but it keeps going for everyone else. You can rejoin anytime with the code, as long as it's still open.</p>
      <div className="modal__row">
        <Button variant="ghost" onClick={onClose}>Stay</Button>
        <Button variant="danger" loading={busy} onClick={() => run(leaveRoom)}>Leave</Button>
      </div>
    </Modal>
  );
}

export function ConfirmModal({ title, text, confirmLabel, cancelLabel = 'Cancel', danger = true, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal onClose={onClose}>
      <h3>{title}</h3>
      <p>{text}</p>
      <div className="modal__row">
        <Button variant="ghost" onClick={onClose}>{cancelLabel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={async () => { setBusy(true); const result = await onConfirm(); if (result === false) { setBusy(false); return; } onClose(); }}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function MemberLimitModal({ onClose }) {
  const { room, setMemberLimit } = useRoom();
  const toast = useToast();
  const [limit, setLimit] = useState(room.max_members);
  const [busy, setBusy] = useState(false);

  const options = Array.from(new Set([...MEMBER_LIMITS, room.max_members])).sort((a, b) => a - b);

  const save = async () => {
    if (limit === room.max_members) { onClose(); return; }
    setBusy(true);
    const ok = await setMemberLimit(limit);
    if (!ok) toast('Could not update the limit', 'error');
    onClose();
  };

  return (
    <Modal onClose={onClose}>
      <h3>Member Limit</h3>
      <p>Currently up to {room.max_members} people ({room.member_count} here now). It can't go below how many people are already in the room.</p>
      <div className="pill-group">
        {options.map((n) => (
          <button key={n} type="button" disabled={n < room.member_count} className={`pill ${n === limit ? 'active' : ''}`} onClick={() => setLimit(n)}>{n}</button>
        ))}
      </div>
      <div className="modal__row">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={busy} onClick={save}>Update</Button>
      </div>
    </Modal>
  );
}

export function RoomPasswordModal({ onClose }) {
  const { room, setRoomPassword } = useRoom();
  const toast = useToast();
  const wasOn = !!room.has_password;
  const [on, setOn] = useState(wasOn);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError('');
    if (on && !wasOn && !pw) { setError('Enter a password.'); return; }
    if (on && wasOn && !pw) { onClose(); return; } // blank = keep current
    setBusy(true);
    const res = await setRoomPassword(on ? pw : null);
    if (!res.ok) { setError(res.message); setBusy(false); return; }
    toast(on ? 'Password protection on!' : 'Password protection off', 'success');
    onClose();
  };

  return (
    <Modal onClose={onClose} className="modal--left">
      <h3 className="center">Password Protection</h3>
      <p className="center">Only people with the password can join. It's erased for good when the room closes.</p>
      <div className="row-box">
        <span>Require a password</span>
        <Toggle checked={on} onChange={() => { setOn((v) => !v); setError(''); }} label="Require a password" />
      </div>
      {on && (
        <PasswordField
          id="room-pw"
          label={wasOn ? 'New Password' : 'Room Password'}
          icon={<Lock size={16} />}
          maxLength={64}
          placeholder={wasOn ? 'Leave blank to keep the current password' : 'Set a password'}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <div className="modal__row">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={busy} onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

export function BanConfirmModal({ member, onClose }) {
  const { banMember } = useRoom();
  const toast = useToast();
  return (
    <ConfirmModal
      title={`Remove ${member.display_name}?`}
      text="They'll be removed from the room right away and won't be able to rejoin with this code."
      confirmLabel="Remove"
      onClose={onClose}
      onConfirm={async () => {
        const ok = await banMember(member.member_ref);
        toast(ok ? `${member.display_name} removed` : 'Could not remove that person', ok ? 'success' : 'error');
      }}
    />
  );
}

/* ---------- global overlays ---------- */

function SessionWarningModal() {
  const { room, closeModal, closeRoom, extendSession, handleRoomClosed } = useRoom();
  const toast = useToast();
  const [view, setView] = useState('main');
  const [chosen, setChosen] = useState(EXTEND_OPTIONS[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isCreator = !!room.is_creator;

  const apply = async () => {
    setBusy(true);
    const res = await extendSession(chosen);
    if (res === 'ok') { toast('Session extended!', 'success'); return; }
    setError('Too late — this room already closed.');
    setTimeout(() => { closeModal(); handleRoomClosed(false); }, 1400);
  };

  if (view === 'extend') {
    return (
      <Modal onClose={closeModal}>
        <IconBubble><Clock size={26} /></IconBubble>
        <h3>Add More Time</h3>
        <p>Choose how much longer this room should stay open.</p>
        <div className="pill-group">
          {EXTEND_OPTIONS.map((n) => (
            <button key={n} type="button" className={`pill ${n === chosen ? 'active' : ''}`} onClick={() => setChosen(n)}>{n >= 60 ? `${n / 60}h` : `${n}m`}</button>
          ))}
        </div>
        {error && <ErrorText>{error}</ErrorText>}
        <Button loading={busy} onClick={apply}>Apply</Button>
        <Button variant="ghost" onClick={closeModal}>Cancel</Button>
      </Modal>
    );
  }

  return (
    <Modal onClose={closeModal}>
      <IconBubble><Clock size={26} /></IconBubble>
      <h3>Session Ending Soon</h3>
      <p>{isCreator ? 'This room will close in less than a minute. Add more time, or close it now.' : 'This room will close in less than a minute.'}</p>
      {isCreator && <Button onClick={() => setView('extend')}>Increase Session Time</Button>}
      {isCreator
        ? <Button variant="danger" onClick={async () => { const ok = await closeRoom(); if (ok) closeModal(); else toast('Could not close the room. Please try again.', 'error'); }}>Close Room Now</Button>
        : <Button onClick={closeModal}>Got It</Button>}
    </Modal>
  );
}

function BannedModal() {
  const { dismissBanned } = useRoom();
  return (
    <Modal>
      <IconBubble tone="danger"><Ban size={26} /></IconBubble>
      <h3>You've Been Removed</h3>
      <p>The host removed you from this room. You won't be able to rejoin with this code.</p>
      <Button onClick={dismissBanned}>OK</Button>
    </Modal>
  );
}

export function GlobalOverlays() {
  const online = useOnline();
  const { room, connection, modal } = useRoom();

  if (!online) {
    return (
      <div className="overlay-screen" role="alert">
        <Illustration kind="wifiOff" />
        <h1 className="status__title">No Internet Connection</h1>
        <p className="status__text">Check your connection and try again.</p>
        <div className="status__actions"><Button onClick={() => window.location.reload()}>Retry</Button></div>
      </div>
    );
  }

  return (
    <>
      {room && connection === 'lost' && (
        <div className="overlay-screen" role="alert">
          <Illustration kind="sync" spin />
          <h1 className="status__title">Connection Lost</h1>
          <p className="status__text">Trying to reconnect…</p>
          <span className="dots-loader"><i /><i /><i /><i /><i /></span>
        </div>
      )}
      {modal === 'warning' && room && <SessionWarningModal />}
      {modal === 'banned' && <BannedModal />}
    </>
  );
}

