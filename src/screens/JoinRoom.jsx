import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { ArrowRight, User } from '../components/Icons';
import { BackLink, Button, CodeInput, ErrorText, Screen, ScreenHeader, TextField } from '../components/ui';

export default function JoinRoom() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { displayName, previewRoom, clearPreview } = useRoom();

  const initialCode = (params.get('code') || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState(displayName);
  const [error, setError] = useState((location.state && location.state.error) || '');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    if (code.length !== 6) return setError('Codes are 6 characters.');
    if (!cleanName) return setError('Enter a name first.');
    setBusy(true);
    clearPreview();
    const res = await previewRoom(code, cleanName);
    setBusy(false);
    if (!res.ok && res.error === 'GENERIC') {
      setError("Couldn't look up that room. Please check your connection and try again.");
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Join Room" onBack={() => navigate('/')} />
      <form className="form" onSubmit={submit} noValidate>
        <p className="form__hint center">Enter 6-digit room code</p>
        <CodeInput value={code} onChange={setCode} autoFocus={!initialCode} />

        <TextField id="jr-name" label="Your Name" icon={<User size={17} />} placeholder="Enter your name" maxLength={24}
                   value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />

        {error && <ErrorText>{error}</ErrorText>}

        <Button type="submit" loading={busy} iconRight={<ArrowRight size={18} />}>Join Room</Button>
      </form>
      <BackLink onClick={() => navigate('/')} />
    </Screen>
  );
}
