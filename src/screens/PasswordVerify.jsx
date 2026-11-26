import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { Illustration } from '../components/Illustrations';
import { ArrowRight } from '../components/Icons';
import { BackLink, Button, ErrorText, PasswordField, Screen } from '../components/ui';

export default function PasswordVerify() {
  const navigate = useNavigate();
  const { preview, joinRoom } = useRoom();
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!preview) return <Navigate to="/join" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!pw) return setError('Enter the room password.');
    setBusy(true);
    const res = await joinRoom(pw);
    if (!res.ok) {
      setBusy(false);
      if (res.error === 'WRONG_PASSWORD') setError('Wrong password, try again.');
      else if (res.error === 'GENERIC' || res.error === 'CRYPTO_UNAVAILABLE') setError("Couldn't join securely. Please check your connection and device security support, then try again.");
    }
  };

  return (
    <Screen>
      <div className="center"><Illustration kind="lockShield" size={120} /></div>
      <h1 className="page-title">Enter Password</h1>
      <p className="page-sub">This room is password protected.<br />Please enter the password to continue.</p>

      <form className="form" onSubmit={submit} noValidate>
        <PasswordField id="pv-pw" placeholder="Enter password" maxLength={64} autoFocus value={pw}
                       error={!!error} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" loading={busy} iconRight={<ArrowRight size={18} />}>Continue</Button>
      </form>
      <BackLink onClick={() => navigate('/preview')} />
    </Screen>
  );
}
