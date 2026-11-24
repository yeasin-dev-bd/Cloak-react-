import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { DURATIONS, MEMBER_LIMITS } from '../config';
import { ArrowRight, Clock, Lock, User, Users } from '../components/Icons';
import { BackLink, Button, ErrorText, PasswordField, Screen, ScreenHeader, SelectField, TextField, Toggle } from '../components/ui';

function Stepper({ step }) {
  return (
    <div className="stepper" aria-label={`Step ${step} of 3`}>
      {[1, 2, 3].map((n, i) => (
        <span key={n} className="stepper__item">
          <span className={`stepper__dot ${n === step ? 'active' : n < step ? 'done' : ''}`}>{n}</span>
          {i < 2 && <span className="stepper__line" />}
        </span>
      ))}
    </div>
  );
}

export default function CreateRoom() {
  const navigate = useNavigate();
  const { displayName, createRoom } = useRoom();
  const [name, setName] = useState(displayName);
  const [limit, setLimit] = useState('8');
  const [duration, setDuration] = useState('30');
  const [custom, setCustom] = useState('');
  const [customUnit, setCustomUnit] = useState('min');
  const [pwOn, setPwOn] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    if (!cleanName) return setError('Enter a name first.');
    if (pwOn && !pw) return setError('Enter a password, or turn the toggle off.');

    let minutes = parseInt(duration, 10);
    if (duration === 'custom') {
      const raw = parseInt(custom, 10);
      if (!raw || raw <= 0) return setError('Enter a valid custom duration.');
      minutes = customUnit === 'hour' ? raw * 60 : raw;
    }

    setBusy(true);
    const res = await createRoom({ name: cleanName, maxMembers: parseInt(limit, 10), durationMinutes: minutes, password: pwOn ? pw : '' });
    if (!res.ok) {
      setBusy(false);
      setError("Couldn't create the room. Please check your connection and try again.");
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Create Room" subtitle="Set up your anonymous chat room" onBack={() => navigate('/')} />
      <Stepper step={1} />

      <form className="form" onSubmit={submit} noValidate>
        <TextField id="cr-name" label="Display Name" icon={<User size={17} />} placeholder="Enter your name" maxLength={24}
                   value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />

        <SelectField id="cr-limit" label="Member Limit" icon={<Users size={17} />} value={limit} onChange={(e) => setLimit(e.target.value)}
                     options={MEMBER_LIMITS.map((n) => ({ value: String(n), label: `Up to ${n} members` }))} />

        <SelectField id="cr-duration" label="Session Duration" icon={<Clock size={17} />} value={duration} onChange={(e) => setDuration(e.target.value)} options={DURATIONS} />

        {duration === 'custom' && (
          <div className="custom-duration">
            <TextField id="cr-custom" inputMode="numeric" placeholder="e.g. 45" value={custom}
                       onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 4))} />
            <SelectField id="cr-unit" value={customUnit} onChange={(e) => setCustomUnit(e.target.value)}
                         options={[{ value: 'min', label: 'Minutes' }, { value: 'hour', label: 'Hours' }]} />
          </div>
        )}

        <div className="row-box">
          <span className="row-box__label"><Lock size={17} />
            <span>Password Protection<small>(Optional)</small></span>
          </span>
          <Toggle checked={pwOn} onChange={() => { setPwOn((v) => !v); setError(''); }} label="Password protection" />
        </div>

        {pwOn && (
          <PasswordField id="cr-pw" icon={<Lock size={17} />} placeholder="Enter password" maxLength={64}
                         value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        )}

        {error && <ErrorText>{error}</ErrorText>}

        <Button type="submit" loading={busy} iconRight={<ArrowRight size={18} />}>Create Room</Button>
      </form>

      <BackLink onClick={() => navigate('/')} />
    </Screen>
  );
}
