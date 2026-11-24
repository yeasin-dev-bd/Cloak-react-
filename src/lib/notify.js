let audioCtx = null;

export function playPop(enabled) {
  if (!enabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch (e) { /* ignore */ }
}

export function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}

// Fires only when notifications are on, permitted, and the tab isn't focused.
export function notifyHidden(enabled, title, body, tag = 'cloak-message') {
  if (!enabled) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (document.hasFocus() && !document.hidden) return;
  try {
    const n = new Notification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png', tag, renotify: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch (e) { /* ignore */ }
}

export const vibrate = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  try { document.execCommand('copy'); } catch (e) { /* ignore */ }
  document.body.removeChild(ta);
}
