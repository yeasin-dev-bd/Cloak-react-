import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { useToast } from '../context/ToastContext';
import { copyText, vibrate } from '../lib/notify';
import { formatDurationMinutes } from '../lib/format';
import { RoomCreatedBurst } from '../components/Illustrations';
import { ArrowRight, Clock, Copy, Lock, Users } from '../components/Icons';
import { Button, Screen } from '../components/ui';
import { ConfirmModal } from '../components/RoomModals';

export default function RoomCreated() {
  const { pending, startChatting, discardPending } = useRoom();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  if (!pending) return <Navigate to="/" replace />;

  const { room, password } = pending;
  const minutes = room.expires_at ? Math.max(1, Math.round((new Date(room.expires_at).getTime() - Date.now()) / 60000)) : null;

  const copy = () => {
    copyText(room.code);
    toast('Copied to clipboard!', 'success');
    vibrate(10);
  };

  return (
    <Screen className="created">
      <RoomCreatedBurst />
      <h1 className="page-title">Room Created!</h1>
      <p className="page-sub">Share this code with your friends<br />to join the room.</p>

      <button type="button" className="code-display" onClick={copy} aria-label="Copy room code">
        <span className="code-display__chars">{room.code.split('').map((c, i) => <b key={i}>{c}</b>)}</span>
        <Copy size={22} />
      </button>

      <ul className="meta-list">
        <li><Clock size={18} /> {minutes ? formatDurationMinutes(minutes) : 'No time limit'}</li>
        <li><Users size={18} /> Up to {room.max_members} members</li>
        {password && <li><Lock size={18} /> Password Protected</li>}
      </ul>

      <div className="stack">
        <Button icon={<Copy size={17} />} onClick={copy}>Copy Code</Button>
        <Button variant="outline" iconRight={<ArrowRight size={18} />} loading={busy} onClick={async () => { setBusy(true); const ok = await startChatting(); if (!ok) { setBusy(false); toast('Could not start secure chat. Please try again.', 'error'); } }}>Go to Chat</Button>
        <button type="button" className="text-danger" onClick={() => setConfirmClose(true)}>Close Room</button>
      </div>

      {confirmClose && (
        <ConfirmModal
          title="Close this room?"
          text="You haven't started chatting yet. This will delete the room immediately — nobody will be able to join with this code."
          confirmLabel="Close Room"
          cancelLabel="Stay"
          onClose={() => setConfirmClose(false)}
          onConfirm={discardPending}
        />
      )}
    </Screen>
  );
}
