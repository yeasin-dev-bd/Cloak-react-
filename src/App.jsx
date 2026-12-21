import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useRoom } from './context/RoomContext';
import { GlobalOverlays } from './components/RoomModals';
import Home from './screens/Home';
import CreateRoom from './screens/CreateRoom';
import RoomCreated from './screens/RoomCreated';
import JoinRoom from './screens/JoinRoom';
import RoomPreview from './screens/RoomPreview';
import PasswordVerify from './screens/PasswordVerify';
import Chat from './screens/Chat';
import Settings from './screens/Settings';
import { Privacy, Terms } from './screens/Legal';
import { ErrorScreen, NotFoundPage, Resuming, RoomClosed, RoomNotFound, SessionExpired, Support } from './screens/Status';

function RequireRoom({ children }) {
  const { room } = useRoom();
  return room ? children : <Navigate to="/" replace />;
}

export default function App() {
  const { booting } = useRoom();

  // Track the visible viewport so the chat composer stays above the mobile keyboard.
  useEffect(() => {
    const set = () => {
      const vv = window.visualViewport;
      const h = vv ? vv.height : window.innerHeight;
      document.documentElement.style.setProperty('--app-height', `${h}px`);
      // When the keyboard opens the visual viewport shifts down by offsetTop;
      // without this the chat sits too high and a blank strip shows below it.
      document.documentElement.style.setProperty('--app-offset', `${vv ? vv.offsetTop : 0}px`);
    };
    set();
    window.addEventListener('resize', set);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', set);
      window.visualViewport.addEventListener('scroll', set);
    }
    return () => {
      window.removeEventListener('resize', set);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', set);
        window.visualViewport.removeEventListener('scroll', set);
      }
    };
  }, []);

  if (booting) return <Resuming />;

  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/create" element={<CreateRoom />} />
        <Route path="/created" element={<RoomCreated />} />
        <Route path="/join" element={<JoinRoom />} />
        <Route path="/preview" element={<RoomPreview />} />
        <Route path="/password" element={<PasswordVerify />} />
        <Route path="/chat" element={<RequireRoom><Chat /></RequireRoom>} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/support" element={<Support />} />
        <Route path="/room-not-found" element={<RoomNotFound />} />
        <Route path="/room-closed" element={<RoomClosed />} />
        <Route path="/session-expired" element={<SessionExpired />} />
        <Route path="/error" element={<ErrorScreen />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <GlobalOverlays />
    </>
  );
}
