# Cloak — React app

Vite + React 18 + React Router + Supabase. Dark & light themes, all 18 screens from the design.

## Run
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build -> dist/
```
`.env` already holds your Supabase URL/anon key (copied from the HTML file). Put `manifest.json`, `icon-192.png`, `icon-512.png` in `public/`.
Deploying on Vercel: `vercel.json` already rewrites all routes to `index.html`.

## Screens → routes
| # | Screen | Route |
|---|--------|-------|
| 01 | Home | `/` |
| 02 | Create Room | `/create` |
| 03 | Room Created | `/created` |
| 04 | Join Room | `/join` (`?code=ABC123` prefills) |
| 05 | Room Preview | `/preview` |
| 06 | Password Verification | `/password` |
| 07 | Room Not Found | `/room-not-found` |
| 08 | Room Closed | `/room-closed` |
| 09 | Chat | `/chat` |
| 10 | Settings | `/settings` |
| 11/12 | Privacy / Terms | `/privacy`, `/terms` |
| 13 | Support | `/support` |
| 14 | No Internet | overlay (auto) |
| 15 | Connection Lost | overlay (auto, realtime drop) |
| 16 | Session Expired | `/session-expired` |
| 17 | 404 | `*` |
| 18 | General Error | `/error` + ErrorBoundary |

## Structure
- `src/context/RoomContext.jsx` — all Supabase logic (RPCs, realtime, polling, E2E encryption, resume).
- `src/context/PrefsContext.jsx` — theme (dark/light/system), sound, notifications.
- `src/components/Icons.jsx`, `Illustrations.jsx` — all SVGs (theme-aware).
- `src/styles/global.css` — design tokens for both themes (top of file).
