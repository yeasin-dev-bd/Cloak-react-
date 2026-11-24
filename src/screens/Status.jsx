import { useLocation, useNavigate } from 'react-router-dom';
import { SUPPORT_EMAIL } from '../config';
import { Illustration } from '../components/Illustrations';
import { Mail } from '../components/Icons';
import { BackLink, Button, Screen, StatusScreen } from '../components/ui';
import { useGoBack } from '../components/hooks';

export function RoomNotFound() {
  const navigate = useNavigate();
  return (
    <StatusScreen illustration={<Illustration kind="search" />} title="Room Not Found" text="The room code you entered is incorrect or no longer available.">
      <Button onClick={() => navigate('/join', { replace: true })}>Try Another Code</Button>
      <Button variant="outline" onClick={() => navigate('/', { replace: true })}>Back to Home</Button>
    </StatusScreen>
  );
}

const CLOSED_TEXT = {
  owner: 'This room has been closed by the owner.',
  admin: 'An administrator closed this room to help keep Cloak running smoothly.',
  self: 'You closed this room.'
};

export function RoomClosed() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const reason = (state && state.reason) || 'owner';
  return (
    <StatusScreen illustration={<Illustration kind="door" />} title="Room Closed"
                  text={<>{CLOSED_TEXT[reason] || CLOSED_TEXT.owner}<br />All messages have been permanently deleted.</>}>
      <Button variant="outline" onClick={() => navigate('/', { replace: true })}>Back to Home</Button>
    </StatusScreen>
  );
}

export function SessionExpired() {
  const navigate = useNavigate();
  return (
    <StatusScreen illustration={<Illustration kind="hourglass" />} title="Session Expired" text="This room session has expired. Every message has been erased for everyone.">
      <Button onClick={() => navigate('/', { replace: true })}>Go to Home</Button>
    </StatusScreen>
  );
}

export function Support() {
  const goBack = useGoBack('/');
  return (
    <StatusScreen illustration={<Illustration kind="headset" />} title="Need Help?" text="Our support team is here to help you with any questions.">
      <Button icon={<Mail size={17} />} onClick={() => { window.location.href = `mailto:${SUPPORT_EMAIL}?subject=Cloak%20support`; }}>Contact Support</Button>
      <BackLink onClick={goBack} />
    </StatusScreen>
  );
}

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Screen className="status">
      <div className="status__body">
        <Illustration kind="ghost" />
        <p className="big-404">404</p>
        <h1 className="status__title">Page Not Found</h1>
        <p className="status__text">The page you are looking for doesn't exist.</p>
        <div className="status__actions"><Button onClick={() => navigate('/', { replace: true })}>Go to Home</Button></div>
      </div>
    </Screen>
  );
}

export function ErrorScreen({ onRetry }) {
  return (
    <StatusScreen illustration={<Illustration kind="alert" tone="danger" />} title="Something Went Wrong" text="An unexpected error occurred. Please try again later.">
      <Button onClick={onRetry || (() => window.location.assign('/'))}>Try Again</Button>
    </StatusScreen>
  );
}

export function Resuming() {
  return (
    <StatusScreen illustration={<Illustration kind="sync" spin />} title="Reconnecting" text="Getting your room ready…" />
  );
}

