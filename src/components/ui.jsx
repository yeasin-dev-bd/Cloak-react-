import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { usePrefs } from '../context/PrefsContext';
import { ArrowLeft, ChevronDown, ChevronRight, Eye, EyeOff, Moon, ShieldFilled, Sun, User } from './Icons';

/* ---------- layout ---------- */

export function Screen({ children, className = '' }) {
  return (
    <main className={`screen ${className}`}>
      <div className="screen__inner">{children}</div>
    </main>
  );
}

export function ScreenHeader({ title, subtitle, onBack }) {
  return (
    <header className="screen-header">
      {onBack && (
        <button type="button" className="icon-btn screen-header__back" onClick={onBack} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
      )}
      <h1 className="screen-header__title">{title}</h1>
      {subtitle && <p className="screen-header__sub">{subtitle}</p>}
    </header>
  );
}

export function BackLink({ onClick, children = 'Back' }) {
  return (
    <button type="button" className="back-link" onClick={onClick}>
      <ArrowLeft size={15} /> {children}
    </button>
  );
}

export function Card({ children, className = '' }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function Logo({ size = 26 }) {
  return (
    <span className="logo">
      <ShieldFilled size={size} />
      <span>Cloak</span>
    </span>
  );
}

/* ---------- controls ---------- */

export function Button({ variant = 'primary', loading = false, icon, iconRight, children, className = '', disabled, type = 'button', ...rest }) {
  return (
    <button type={type} className={`btn btn--${variant} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <span className="spinner" aria-label="Loading" /> : (<>{icon}<span>{children}</span>{iconRight}</>)}
    </button>
  );
}

export function TextField({ label, icon, right, error, id, className = '', ...input }) {
  return (
    <div className={`field ${className}`}>
      {label && <label className="field__label" htmlFor={id}>{label}</label>}
      <div className={`field__control ${error ? 'is-error' : ''}`}>
        {icon && <span className="field__icon">{icon}</span>}
        <input id={id} className="field__input" autoComplete="off" {...input} />
        {right}
      </div>
    </div>
  );
}

export function PasswordField({ label, icon, error, id, ...input }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      id={id}
      label={label}
      icon={icon}
      error={error}
      type={shown ? 'text' : 'password'}
      right={
        <button type="button" className="field__action" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'}>
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
      {...input}
    />
  );
}

export function SelectField({ label, icon, id, value, onChange, options }) {
  return (
    <div className="field">
      {label && <label className="field__label" htmlFor={id}>{label}</label>}
      <div className="field__control">
        {icon && <span className="field__icon">{icon}</span>}
        <select id={id} className="field__input field__select" value={value} onChange={onChange}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span className="field__chevron"><ChevronDown size={18} /></span>
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? 'on' : 'off'}`} onClick={onChange} />
  );
}

export function ErrorText({ children }) {
  return <p className="error-text" role="alert">{children}</p>;
}

/* ---------- 6-box room code input ---------- */

export function CodeInput({ value, onChange, length = 6, autoFocus = false }) {
  const refs = useRef([]);
  const chars = Array.from({ length }, (_, i) => value[i] || '');
  const clean = (s) => s.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  useEffect(() => {
    if (autoFocus && refs.current[0]) refs.current[0].focus();
  }, [autoFocus]);

  const focusAt = (i) => {
    const el = refs.current[Math.max(0, Math.min(length - 1, i))];
    if (el) { el.focus(); el.select(); }
  };

  const handleChange = (i, raw) => {
    const incoming = clean(raw);
    if (!incoming) {
      const next = chars.slice(); next[i] = '';
      onChange(next.join('').slice(0, length));
      return;
    }
    const next = chars.slice();
    let pos = i;
    for (const ch of incoming) {
      if (pos >= length) break;
      next[pos++] = ch;
    }
    onChange(next.join('').slice(0, length));
    focusAt(pos);
  };

  const handleKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !chars[i] && i > 0) { e.preventDefault(); const n = chars.slice(); n[i - 1] = ''; onChange(n.join('')); focusAt(i - 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focusAt(i + 1); }
  };

  const handlePaste = (e) => {
    const text = clean(e.clipboardData.getData('text'));
    if (!text) return;
    e.preventDefault();
    onChange(text.slice(0, length));
    focusAt(Math.min(text.length, length - 1));
  };

  return (
    <div className="code-boxes" onPaste={handlePaste}>
      {chars.map((ch, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          className={`code-box ${ch ? 'filled' : ''}`}
          value={ch}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={length}
          aria-label={`Code character ${i + 1}`}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

/* ---------- avatar ---------- */

export function Avatar({ name = '', size = 34 }) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 360;
  const letter = name.trim().charAt(0).toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hash} 62% 52%), hsl(${(hash + 40) % 360} 62% 38%))` }}>
      {letter || <User size={size * 0.55} />}
    </span>
  );
}

/* ---------- modal ---------- */

export function Modal({ onClose, children, className = '' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && onClose) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true">{children}</div>
    </div>,
    document.body
  );
}

/* ---------- home theme pill ---------- */

export function ThemePill() {
  const { effectiveTheme, toggleTheme } = usePrefs();
  const navigate = useNavigate();
  return (
    <div className="theme-pill">
      <button type="button" className="theme-pill__btn" onClick={toggleTheme} aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} theme`}>
        {effectiveTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      <button type="button" className="theme-pill__btn" onClick={() => navigate('/settings')} aria-label="Settings">
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

/* ---------- centred status screen (errors / empty states) ---------- */

export function StatusScreen({ illustration, title, text, children }) {
  return (
    <Screen className="status">
      <div className="status__body">
        {illustration}
        <h1 className="status__title">{title}</h1>
        {text && <p className="status__text">{text}</p>}
        <div className="status__actions">{children}</div>
      </div>
    </Screen>
  );
}
