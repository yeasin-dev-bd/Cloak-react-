<div align="center">

# 🕵️ Cloak

### Privacy-first, end-to-end encrypted chat rooms — no account, no phone number, no file uploads.

<p>
  <a href="https://cloak2.vercel.app"><img src="https://img.shields.io/badge/Live-cloak2.vercel.app-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Live demo" /></a>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/E2EE-WebCrypto-2EA44F?style=for-the-badge" alt="End-to-end encrypted" />
</p>

**[▶ Open Cloak live](https://cloak2.vercel.app)** · Built in Bangladesh 🇧🇩 by [Yeasin Arafat](https://github.com/yeasin363317-tech)

</div>

---

## ✨ What is Cloak?

Cloak is a private chat-room app. Create a room, share the invite link, and chat — messages are encrypted in your browser before they ever leave your device. There is no sign-up, no phone number and no email required to join a room.

## 🔐 Privacy & encryption (honest details)

- **End-to-end encrypted messages** — keys are generated in the browser with the WebCrypto API (ECDH P-256 key agreement + AES-GCM). The room key travels inside the invite link's URL fragment (`#…`), which browsers never send to a server.
- **The server only stores ciphertext** — Supabase stores encrypted message payloads, room metadata and presence; it cannot read message content.
- **No file sending** — Cloak deliberately does **not** support file or image uploads. Messages only, by design, to keep the privacy surface small.
- **No accounts** — identity is a local display name plus a per-room avatar colour; nothing to register.
- **Ephemeral rooms** — rooms can be set to expire, and disappearing-message options are supported.
- **Only the public anon key ships to the browser** — configuration uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable/anon). Never put a service-role or secret key in client code or in `.env` files you commit; `.env` is git-ignored in this repo.

> ⚠️ Cloak is a personal project, not an audited security product. Treat it as privacy-focused, not as a replacement for audited tools like Signal for high-risk communication.

## 🧩 Features

- Create / join rooms via invite link (key included in the link fragment)
- Real-time encrypted messaging with typing indicators, reactions and replies
- Voice/video calls in rooms (WebRTC mesh)
- Dark & light themes, mobile-friendly layout
- Room expiry, member list, moderation basics (mute / remove / lock)
- Installable PWA assets (`manifest.json`, icons)

## 🛠️ Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, React Router, Vite |
| Backend | Supabase (Postgres, Realtime, Row Level Security) |
| Crypto | WebCrypto API — ECDH P-256 + AES-GCM |
| Calls | WebRTC (mesh) |
| Hosting | Vercel — [cloak2.vercel.app](https://cloak2.vercel.app) |

## 🚀 Run locally

```bash
npm install
cp .env.example .env   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (anon/publishable key only)
npm run dev            # http://localhost:5173
npm run build          # production build -> dist/
```

Deploying on Vercel: `vercel.json` already rewrites all routes to `index.html` for client-side routing.

## 📄 License

No license file is included yet — all rights reserved by the author unless stated otherwise.

<div align="center">

Made with care for private conversation · [cloak2.vercel.app](https://cloak2.vercel.app)

</div>
