import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { usePrefs } from '../context/PrefsContext';
import { Bell, ChevronRight, Globe, Help, Lock, Moon, Monitor, Sun, Trash, Users, Volume } from '../components/Icons';
import { Screen, ScreenHeader, Toggle } from '../components/ui';
import { ConfirmModal, CloseLeaveModal, MemberLimitModal, RoomPasswordModal } from '../components/RoomModals';
import { useGoBack } from '../components/hooks';

function Row({ icon, label, children, onClick, danger }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={`settings-row ${danger ? 'danger' : ''}`} onClick={onClick}>
      <span className="settings-row__label">{icon}{label}</span>
      <span className="settings-row__value">{children}</span>
    </Tag>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const goBack = useGoBack('/');
  const { room, clearLocalChat } = useRoom();
  const { theme, setTheme, soundEnabled, toggleSound, notificationsEnabled, toggleNotifications } = usePrefs();
  const [modal, setModal] = useState(null); // 'limit' | 'password' | 'clear' | 'leave'

  const themes = [
    { id: 'light', label: 'Light', icon: <Sun size={15} /> },
    { id: 'dark', label: 'Dark', icon: <Moon size={15} /> },
    { id: 'system', label: 'System', icon: <Monitor size={15} /> }
  ];

  return (
    <Screen className="settings">
      <ScreenHeader title="Settings" onBack={goBack} />

      <h2 className="section-label">Appearance</h2>
      <div className="panel">
        <div className="settings-row settings-row--stack">
          <span className="settings-row__label">Theme</span>
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {themes.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} className={theme === t.id ? 'active' : ''} onClick={() => setTheme(t.id)}>
                {t.icon}{t.label}
              </button>
            ))}
          </div>
        </div>
        <Row icon={<Volume size={18} />} label="Sound"><Toggle checked={soundEnabled} onChange={toggleSound} label="Sound" /></Row>
        <Row icon={<Bell size={18} />} label="Notifications"><Toggle checked={notificationsEnabled} onChange={toggleNotifications} label="Notifications" /></Row>
      </div>

      {room && (
        <>
          <h2 className="section-label">Room</h2>
          <div className="panel">
            {room.is_creator && <Row icon={<Users size={18} />} label="Member Limit" onClick={() => setModal('limit')}>{room.max_members} <ChevronRight size={16} /></Row>}
            {room.is_creator && <Row icon={<Lock size={18} />} label="Password Protection" onClick={() => setModal('password')}>{room.has_password ? 'On' : 'Off'} <ChevronRight size={16} /></Row>}
            <Row icon={<Trash size={18} />} label="Clear Chat History" onClick={() => setModal('clear')}><ChevronRight size={16} /></Row>
          </div>
        </>
      )}

      <h2 className="section-label">Other</h2>
      <div className="panel">
        <Row icon={<Globe size={18} />} label="Language">English</Row>
        <Row icon={<Help size={18} />} label="Help & Support" onClick={() => navigate('/support')}><ChevronRight size={16} /></Row>
        <Row label="Privacy Policy" onClick={() => navigate('/privacy')}><ChevronRight size={16} /></Row>
        <Row label="Terms of Service" onClick={() => navigate('/terms')}><ChevronRight size={16} /></Row>
      </div>

      {room && (
        <button type="button" className="close-room-btn" onClick={() => setModal('leave')}>
          {room.is_creator ? 'Close Room' : 'Leave Room'} <ChevronRight size={18} />
        </button>
      )}
      <p className="version">Cloak · Version 2.0.0</p>

      {modal === 'limit' && <MemberLimitModal onClose={() => setModal(null)} />}
      {modal === 'password' && <RoomPasswordModal onClose={() => setModal(null)} />}
      {modal === 'leave' && <CloseLeaveModal onClose={() => setModal(null)} />}
      {modal === 'clear' && (
        <ConfirmModal
          title="Clear chat on this device?"
          text="This only clears what's shown on your screen right now. It doesn't delete anything for other people in the room."
          confirmLabel="Clear"
          onClose={() => setModal(null)}
          onConfirm={clearLocalChat}
        />
      )}
    </Screen>
  );
}
