import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { useToast } from '../context/ToastContext';
import { copyText } from '../lib/notify';
import { timeLeftLabel } from '../lib/format';
import { Illustration } from '../components/Illustrations';
import { ArrowRight, Copy, Lock } from '../components/Icons';
import { Avatar, BackLink, Button, Card, ErrorText, Screen } from '../components/ui';

export default function RoomPreview() {
  const navigate = useNavigate();
  const toast = useToast();
  const { preview, joinRoom } = useRoom();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!preview) return <Navigate to="/join" replace />;

  const { info, code } = preview;
  const full = info.member_count >= info.max_members;
  const seats = Math.max(info.max_members - info.member_count, 0);

  const proceed = async () => {
    setError('');
    if (info.has_password) { navigate('/password'); return; }
    setBusy(true);
    const res = await joinRoom('');
    if (!res.ok) {
      setBusy(false);
      if (res.error === 'GENERIC' || res.error === 'WRONG_PASSWORD' || res.error === 'CRYPTO_UNAVAILABLE') setError("Couldn't join the room. Please check your connection and try again.");
    }
  };

  return (
    <Screen>
      <div className="center"><Illustration kind="users" size={96} /></div>
      <h1 className="page-title">Room Preview</h1>

      <Card>
        <div className="preview-code">
          <div>
            <small>Room Code</small>
            <strong>{code}</strong>
          </div>
          <button type="button" className="icon-btn" aria-label="Copy room code" onClick={() => { copyText(code); toast('Copied to clipboard!', 'success'); }}><Copy size={18} /></button>
        </div>

        <div className="creator-row">
          <Avatar name={info.creator_name} size={40} />
          <div><small>Created By</small><strong>{info.creator_name}</strong></div>
        </div>

        <dl className="info-list">
          <div><dt>Status</dt><dd><span className="online-dot" /> {full ? 'Full' : 'Active'}</dd></div>
          <div><dt>Available Seats</dt><dd>{seats} / {info.max_members}</dd></div>
          <div><dt>Password</dt><dd>{info.has_password ? <><Lock size={14} /> Protected</> : 'None'}</dd></div>
          <div><dt>Session Duration</dt><dd>{info.expires_at ? timeLeftLabel(info.expires_at) : 'Timed'}</dd></div>
        </dl>
      </Card>

      {error && <ErrorText>{error}</ErrorText>}
      <div className="stack">
        <Button disabled={full} loading={busy} iconRight={!full && <ArrowRight size={18} />} onClick={proceed}>{full ? 'Room is full' : 'Continue'}</Button>
      </div>
      <BackLink onClick={() => navigate('/join')} />
    </Screen>
  );
}
