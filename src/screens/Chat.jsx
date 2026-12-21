import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRoom } from '../context/RoomContext';
import { useToast } from '../context/ToastContext';
import { copyText, vibrate } from '../lib/notify';
import { CloseLeaveModal, MemberLimitModal, RoomPasswordModal } from '../components/RoomModals';
import { MessageBubble, Participants, SessionTimer } from '../components/ChatParts';
import { Copy, Dots, Gear, Leave, Lock, Send, ShieldFilled, Smile, Trash, Users, X } from '../components/Icons';
import { Logo } from '../components/ui';
import GroupCall from '../components/GroupCall';

const EMOJIS = ['😀', '😂', '😊', '😍', '😎', '🤔', '😢', '😡', '👍', '👎', '🙏', '👏', '🔥', '🎉', '❤️', '💯', '👀', '🤝', '😴', '🤯', '🥳', '😅', '🙌', '✨'];

export default function Chat() {
  const navigate = useNavigate();
  const toast = useToast();
  const { room, messages, typingName, sendMessage, sendTyping, keyStatus, sessionId, displayName } = useRoom();

  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [asideOpen, setAsideOpen] = useState(false);
  const [modal, setModal] = useState(null); // 'leave' | 'limit' | 'password'
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);
  const sendingRef = useRef(false);

  // The composer is a contenteditable div: Android's autofill toolbar
  // (key/card/location row above the keyboard) targets input/textarea
  // fields and ignores autocomplete="off" in some browsers.
  useEffect(() => {
    const el = inputRef.current;
    if (el && text === '' && el.innerText !== '') el.innerText = '';
  }, [text]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
  }, [messages, typingName]);

  // Browser/phone back button asks to leave instead of silently dropping out of the room.
  useEffect(() => {
    navigate('/chat', { state: { guard: true } });
    const onPop = () => {
      navigate('/chat', { state: { guard: true } });
      setModal('leave');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close the kebab menu on outside click.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const send = async () => {
    const t = text.trim();
    if (!t || sendingRef.current) return;
    sendingRef.current = true;
    try {
      const ok = await sendMessage(t, reply);
      if (!ok) { toast('Message could not be sent securely. Please try again.', 'error'); return; }
      setText('');
      setReply(null);
      setEmojiOpen(false);
      inputRef.current?.focus();
    } finally {
      sendingRef.current = false;
    }
  };

  const copyCode = () => {
    copyText(room.code);
    toast('Copied to clipboard!', 'success');
    vibrate(10);
  };

  const hasReal = messages.some((m) => !m.system);

  return (
    <div className="chat">
      <section className="chat__main">
        <header className="chat__header">
          <span className="chat__brand"><Logo size={22} /></span>

          <button type="button" className="code-pill" onClick={copyCode} aria-label="Copy room code">
            {room.has_password && <Lock size={13} />}
            <b>{room.code}</b>
            <Copy size={14} />
          </button>

          <div className="chat__actions">
            <button type="button" className="stat-pill stat-pill--btn" onClick={() => setAsideOpen(true)} aria-label="Show participants">
              <Users size={15} /> {room.member_count}
            </button>
            <SessionTimer expiresAt={room.expires_at} />
            <GroupCall room={room} sessionId={sessionId} displayName={displayName} />

            <div className="menu-wrap" ref={menuRef}>
              <button type="button" className="icon-btn" aria-label="Menu" onClick={() => setMenuOpen((v) => !v)}><Dots size={18} /></button>
              {menuOpen && (
                <div className="kebab-menu" role="menu">
                  <button type="button" onClick={() => { setMenuOpen(false); copyCode(); }}><Copy size={16} />Copy Code</button>
                  {room.is_creator && <button type="button" onClick={() => { setMenuOpen(false); setModal('limit'); }}><Users size={16} />Member Limit</button>}
                  {room.is_creator && <button type="button" onClick={() => { setMenuOpen(false); setModal('password'); }}><Lock size={16} />Password Protection</button>}
                  <button type="button" onClick={() => { setMenuOpen(false); navigate('/settings'); }}><Gear size={16} />Settings</button>
                  <button type="button" className="danger" onClick={() => { setMenuOpen(false); setModal('leave'); }}>
                    {room.is_creator ? <><Trash size={16} />Close Room</> : <><Leave size={16} />Leave Room</>}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {keyStatus !== 'ready' && (
          <div role="status" style={{ padding: '8px 14px', fontSize: 13, textAlign: 'center', color: 'var(--muted, #9aa)', borderBottom: '1px solid var(--border, rgba(127,127,127,.25))' }}>
            {keyStatus === 'pending'
              ? 'Waiting for a member to share the room key… You can read and send once it arrives.'
              : 'Secure encryption is unavailable right now. Messages cannot be sent.'}
          </div>
        )}

        <div className="chat__messages" ref={listRef}>
          {messages.map((m) =>
            m.system
              ? <div key={m.key} className="msg-system">{m.content}</div>
              : <MessageBubble key={m.key} msg={m} onReply={(msg) => { setReply({ sender: msg.mine ? 'You' : msg.sender, content: msg.content }); inputRef.current?.focus(); }} />
          )}
          {!hasReal && (
            <div className="chat__empty"><ShieldFilled size={34} /><p>Say something to start the conversation.</p></div>
          )}
        </div>

        <div className={`typing ${typingName ? 'show' : ''}`} aria-live="polite">
          {typingName && (<><span>{typingName} is typing</span><span className="typing__dots"><i /><i /><i /></span></>)}
        </div>

        {reply && (
          <div className="reply-bar">
            <div className="reply-bar__text"><b>{reply.sender}</b><span>{reply.content}</span></div>
            <button type="button" className="icon-btn" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={16} /></button>
          </div>
        )}

        {emojiOpen && (
          <div className="emoji-pop">
            {EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => { inputRef.current?.focus(); document.execCommand('insertText', false, e); }}>{e}</button>
            ))}
          </div>
        )}

        <div className="composer">
          <div className="composer__bar">
          <button type="button" className="composer__emoji" aria-label="Emoji" onClick={() => setEmojiOpen((v) => !v)}><Smile size={22} /></button>
          <div
            ref={inputRef}
            className="composer__input"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label="Type a message"
            data-placeholder="Type a message..."
            enterKeyHint="send"
            onInput={(e) => { setText(e.currentTarget.innerText.slice(0, 1000)); sendTyping(); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            onPaste={(e) => {
              e.preventDefault();
              const t = (e.clipboardData.getData('text/plain') || '').slice(0, 1000);
              document.execCommand('insertText', false, t);
            }}
            onFocus={() => setEmojiOpen(false)}
          />
          <button type="button" className="send-btn" aria-label="Send" onMouseDown={(e) => e.preventDefault()} onClick={send}><Send size={19} /></button>
          </div>
        </div>
      </section>

      <Participants open={asideOpen} onClose={() => setAsideOpen(false)} />

      {modal === 'leave' && <CloseLeaveModal onClose={() => setModal(null)} />}
      {modal === 'limit' && <MemberLimitModal onClose={() => setModal(null)} />}
      {modal === 'password' && <RoomPasswordModal onClose={() => setModal(null)} />}
    </div>
  );
}
