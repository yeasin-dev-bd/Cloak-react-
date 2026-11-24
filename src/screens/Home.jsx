import { useNavigate } from 'react-router-dom';
import { HoodFigure } from '../components/Illustrations';
import { ArrowRight, EyeSlashEye, Trash, UserPlusOff, Users } from '../components/Icons';
import { Button, Logo, Screen, ThemePill } from '../components/ui';

const FEATURES = [
  { icon: <UserPlusOff size={22} />, label: 'No Sign Up' },
  { icon: <EyeSlashEye size={22} />, label: 'No Tracking' },
  { icon: <Trash size={22} />, label: 'Auto Delete' }
];

export default function Home() {
  const navigate = useNavigate();
  return (
    <Screen className="home">
      <header className="home__top">
        <Logo />
        <ThemePill />
      </header>

      <HoodFigure />

      <h1 className="home__title">
        Chat Freely,<br />Stay <span className="accent">Anonymous</span>
      </h1>
      <p className="home__sub">Create temporary rooms, share the code, and chat without leaving a trace.</p>

      <div className="stack">
        <Button iconRight={<ArrowRight size={18} />} onClick={() => navigate('/create')}>Create Room</Button>
        <Button variant="outline" icon={<Users size={18} />} onClick={() => navigate('/join')}>Join Room</Button>
      </div>

      <ul className="features">
        {FEATURES.map((f) => (
          <li key={f.label}>{f.icon}<span>{f.label}</span></li>
        ))}
      </ul>

      <footer className="home__footer">
        <span>Cloak © {new Date().getFullYear()} · Your Privacy, Our Priority</span>
        <span className="home__links">
          <button type="button" onClick={() => navigate('/privacy')}>Privacy</button>
          <i>·</i>
          <button type="button" onClick={() => navigate('/terms')}>Terms</button>
        </span>
      </footer>
    </Screen>
  );
}
