export function formatTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatCountdown(ms) {
  const total = Math.max(Math.floor(ms / 1000), 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${String(m).padStart(2, '0')}:${ss}`;
}

export function formatDurationMinutes(min) {
  if (!min) return 'No limit';
  if (min < 60) return `${min} Minute${min === 1 ? '' : 's'}`;
  const h = min / 60;
  if (Number.isInteger(h)) return `${h} Hour${h === 1 ? '' : 's'}`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}

// Time left until an ISO timestamp, as a friendly string ("12 min left").
export function timeLeftLabel(expiresAt) {
  if (!expiresAt) return 'No limit';
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'Ending';
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `${min} min left`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m left` : `${h}h left`;
}
