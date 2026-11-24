// Hand-built SVG illustrations. Colours come from CSS variables, so they follow dark/light automatically.

export function HoodFigure({ size = 200 }) {
  return (
    <svg className="hood" viewBox="0 0 220 200" width={size} height={(size * 200) / 220} aria-hidden="true">
      <defs>
        <radialGradient id="hood-glow" cx="50%" cy="46%" r="55%">
          <stop offset="0" stopColor="var(--primary)" stopOpacity=".5" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hood-cloth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#223458" />
          <stop offset="1" stopColor="#060a14" />
        </linearGradient>
        <radialGradient id="hood-eye" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#bfe4ff" />
          <stop offset=".45" stopColor="#4fb0ff" />
          <stop offset="1" stopColor="#2b7bff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="102" rx="104" ry="92" fill="url(#hood-glow)" />
      {/* shoulders */}
      <path d="M18 200c4-40 36-62 92-62s88 22 92 62z" fill="url(#hood-cloth)" />
      <path d="M62 150c14 8 30 12 48 12s34-4 48-12" fill="none" stroke="#35508a" strokeWidth="1.4" opacity=".6" strokeLinecap="round" />
      {/* hood */}
      <path d="M110 10C62 10 36 50 36 94c0 24 9 40 20 52 14-12 34-19 54-19s40 7 54 19c11-12 20-28 20-52 0-44-26-84-74-84z" fill="url(#hood-cloth)" />
      <path d="M110 10C62 10 36 50 36 94" fill="none" stroke="#3b5aa0" strokeWidth="1.6" opacity=".55" strokeLinecap="round" />
      {/* face opening */}
      <path d="M110 38c-27 0-46 23-46 53 0 26 15 44 46 44s46-18 46-44c0-30-19-53-46-53z" fill="#02050b" />
      <path d="M110 38c-27 0-46 23-46 53 0 26 15 44 46 44s46-18 46-44c0-30-19-53-46-53z" fill="none" stroke="#2c4a88" strokeWidth="1.4" opacity=".7" />
      {/* eyes */}
      <ellipse cx="90" cy="88" rx="15" ry="9" fill="url(#hood-eye)" />
      <ellipse cx="130" cy="88" rx="15" ry="9" fill="url(#hood-eye)" />
      <path d="M81 88c3-4 12-4 18 0-6 3-15 3-18 0z" fill="#d6efff" />
      <path d="M121 88c3-4 12-4 18 0-6 3-15 3-18 0z" fill="#d6efff" />
    </svg>
  );
}

const PATHS = {
  search: (<><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>),
  door: (<><path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14" /><path d="M2 20h20M14 12v.01" /></>),
  hourglass: (<><path d="M5 22h14M5 2h14" /><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" /><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" /></>),
  wifiOff: (<><path d="M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-8.6-3.7M5 12.9a10 10 0 0 1 5-2.7M19 12.9a10 10 0 0 0-2.4-1.9M8.5 16.4a5 5 0 0 1 7 0" /><path d="M12 20h.01M2 2l20 20" /></>),
  sync: (<><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></>),
  headset: (<><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" /></>),
  ghost: (<><path d="M9 10h.01M15 10h.01" /><path d="M12 2a8 8 0 0 0-8 8v12l3-3 2.5 2.5L12 19l2.5 2.5L17 19l3 3V10a8 8 0 0 0-8-8z" /></>),
  alert: (<><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.5h.01" /></>),
  lockShield: (<><path d="M12 2 4 5v6c0 5 3.4 8.8 8 10 4.6-1.2 8-5 8-10V5l-8-3z" /><rect x="9" y="10.5" width="6" height="5" rx="1" /><path d="M10.5 10.5V9a1.5 1.5 0 0 1 3 0v1.5" /></>),
  users: (<><circle cx="9" cy="8" r="3.2" /><circle cx="16" cy="9" r="2.6" /><path d="M3 20c0-3.9 2.7-6.5 6-6.5s6 2.6 6 6.5" /><path d="M14 14.2c2.6.3 4 2.4 4 5.8" /></>)
};

const WITH_RED_X = new Set(['search', 'door']);

export function Illustration({ kind, tone = 'primary', size = 112, spin = false }) {
  const color = tone === 'danger' ? 'var(--danger)' : 'var(--primary)';
  return (
    <div className="illo" style={{ width: size, height: size, '--illo': color }}>
      <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden="true">
        <circle cx="48" cy="48" r="46" fill="var(--illo)" opacity=".08" />
        <circle cx="48" cy="48" r="34" fill="var(--illo)" opacity=".13" />
        <g transform="translate(24 24)">
          <g className={spin ? 'illo-spin' : ''} style={{ transformBox: 'fill-box', transformOrigin: 'center' }}>
            <g transform="scale(2)" stroke="var(--illo)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
              {PATHS[kind]}
            </g>
          </g>
        </g>
        {WITH_RED_X.has(kind) && (
          <g>
            <circle cx="70" cy="28" r="12" fill="var(--danger)" />
            <path d="M65 23l10 10M75 23L65 33" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        )}
      </svg>
    </div>
  );
}

export function RoomCreatedBurst({ size = 130 }) {
  const rays = Array.from({ length: 10 }, (_, i) => i * 36);
  return (
    <svg className="burst" viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <defs>
        <radialGradient id="burst-fill" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#6fb4ff" />
          <stop offset="1" stopColor="var(--primary)" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="60" r="44" fill="var(--primary)" opacity=".16" />
      {rays.map((deg) => (
        <line key={deg} x1="60" y1="8" x2="60" y2={deg % 72 === 0 ? 18 : 14} stroke="var(--primary)" strokeWidth="3" strokeLinecap="round"
              transform={`rotate(${deg} 60 60)`} opacity=".85" />
      ))}
      <circle cx="60" cy="60" r="32" fill="url(#burst-fill)" />
      <path d="M44 61l11 11 22-24" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
