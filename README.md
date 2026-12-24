# Doodle Relay

Doodle Relay is a free, self-hosted multiplayer drawing game: a game of "telephone" with doodles. Every player writes a prompt, then players take turns drawing the previous prompt or guessing the previous drawing. By the end, the original prompt has usually turned into something completely different. Rooms support 2–12 players on phones, tablets, laptops, and older browsers.

The project is a full web app with accounts, progression, a Points Shop, an affiliate program, a solo mode, an admin panel, and a local AI server for bots and the pre-generated doodle cache.

## Features

- **Multiplayer rooms** - create or quick-join a room, share a room link, and play with live WebSocket updates. Includes host controls, preset draw/guess timers, extra closing pass, and an untimed mode.
- **Game modes** - Normal, Score, Animation, Secret Saboteur, and Spot the Bot.
- **Score mode** - correct guesses and close guesses earn full or partial points using Levenshtein-based fuzzy matching. Bots guess from the drawing only, never from the hidden prompt. Score points also add to the signed-in player's account Points.
- **Gameplay modifiers** - Invisible Ink, One-Line Challenge, No Undo/Clear, Shaky Brush, Mirror Mode, Cursed Timer, custom round timers, custom prompt lists, and unlocked prompt packs.
- **Reveal and sharing** - final chain reveal with live emoji reactions, end-of-round voting for Best Drawing and Funniest Guess, crowns, and one-click chain image export (Copy Image / Download PNG).
- **Solo Endless** - a single-player "guess the bot's doodle" streak mode served from the local doodle cache. Close guesses earn partial credit and partial rewards.
- **Accounts and profiles** - local email/password accounts with email verification, optional Google/GitHub/Discord OAuth, TOTP/passkey/email MFA, public/friends/private profiles, follows and friends, notifications, and public profiles that show level, XP, Points, crowns, titles and frames according to the player's stats privacy setting.
- **Progression and Points Shop** - earn XP, Points and crowns from matches, votes, daily first matches, Solo Endless and friends. Level milestones unlock titles, frames and Point multipliers. Spend Points on themes (Light, Dark, Retro, Pastel, OLED), brush palettes, avatar frames, titles, emoji packs and prompt packs. Level-only rewards are marked **Off sale**.
- **Affiliate program** - every signed-in player can share an invite link from the Affiliate & Points tab. New accounts that sign up with the link or enter the invite code on the signup screen and verify their email give both players +1000 XP and +500 Points, for up to 5 rewarded friends per account. Self-referrals, same-email signups, same-network alt accounts and duplicate accounts are rejected.
- **Sound effects** - synthesized pop, scribble, timer tick and win sounds with a mute toggle.
- **Explore and admin** - browse public doodles, search players, like and report content, and manage users, doodles, reports and showcase metadata in the admin panel.
- **Retro client** - an ES5 fallback client at `/retro` for older browsers and devices such as the Nintendo 3DS.

## Stack

- **Web app:** TanStack Start + TanStack Router, React 19, plain JavaScript/JSX, Vite, Tailwind CSS, SCSS, shadcn/ui, lucide icons, framer-motion.
- **Server:** Node 24 running the TanStack Start handler plus `src/server.js`, which serves the built client, exposes HTTP endpoints and hosts the WebSocket room actors.
- **Realtime game logic:** `shims/sdk/actors.js` (room actors, room registry, turns, bots, scoring, reveal, results) and `src/lib/relay/` (client hooks, prompts, tones, sound effects, export helpers).
- **Database:** PostgreSQL 16 with Prisma 8 (`prisma/schema.prisma`, migrations in `migrations/`, generated contract in `src/prisma/`).
- **Auth:** local JWT sessions stored in the database, with optional OAuth providers and MFA. Admin access comes from the `role` field or `ADMIN_EMAILS`.
- **AI server:** a small FastAPI service in `ai-server/` (port 7865) that draws prompt sketches, guesses strokes, and serves the pre-generated doodle cache used by bots and Solo Endless. It accepts an optional `style=lazy|tryhard` for bot personalities.

## Project layout

```text
src/
  routes/                 TanStack file routes (pages, auth API, room, solo, shop, legal pages)
  routes/api/base44/auth/$.jsx  Auth/profile/progression/shop/affiliate API
  components/             UI (game, account, home, auth, admin, shadcn ui)
  lib/
    progression.js        XP curve, reward rates, shop catalog, affiliate constants
    matchScore.js         Levenshtein / keyword fuzzy answer matching
    relay/                Room hook, prompts, sounds, export, palette, tones
    retro/                Legacy ES5 client
    server-fns.js         Signed-in server functions (doodles, account)
  server.js               Self-hosted HTTP + WebSocket server
shims/sdk/                Local Base44-compatible SDK shim and room actors
ai-server/                FastAPI drawing/guessing service + doodle cache
prisma/                   Prisma schema
migrations/               Prisma 8 migrations and snapshots
src/prisma/               Generated Prisma 8 contract
docker/ nginx.conf        Nginx reverse proxy and TLS helper
```

## Run with Docker (recommended)

Requirements: Docker with Docker Compose.

```bash
cp .env.example .env
# edit .env: set JWT_SECRET, PUBLIC_URL, ADMIN_EMAILS, and any OAuth/SMTP values you use
docker compose up -d --build
```

Services started:

- `app` - the web app on `http://localhost:3001` (container port 3000)
- `postgres` - PostgreSQL on `localhost:5432`, data in the `postgres_data` volume
- `ai-server` - drawing/guessing API on `http://localhost:7865`
- `nginx` - reverse proxy on `http://localhost:3080` and `https://localhost:3443`

The app container signs an existing database (if needed) and runs the Prisma 8 migrations at startup, so the database schema stays in sync with the contract. Uploaded/generated data lives in the Docker volumes. To apply the committed migrations manually instead, run `npm run db:migrate` against your database.

## Environment variables

Copy `.env.example` to `.env`. Important values:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (`postgres:5432` inside Docker). |
| `JWT_SECRET` | Signs session tokens. Use a long random value in production. |
| `NEXTAUTH_SECRET` / `AUTH_SECRET` | Secrets for OAuth/Auth.js helpers when OAuth is enabled. |
| `PUBLIC_URL` | Public origin used in invite/affiliate links, OAuth callbacks and emails. |
| `AI_BASE_URL` | URL of the AI server (`http://ai-server:7865` inside Docker). |
| `PORT`, `HOST` | Listen address for the Node server. |
| `ADMIN_EMAILS` | Comma-separated emails that always have admin access. |
| `GOOGLE_*`, `GITHUB_*`, `DISCORD_*` | Optional OAuth client IDs and secrets. Leave blank to hide those providers. |
| `SMTP_*`, `RESEND_API_KEY`, `EMAIL_FROM` | Outgoing email for verification codes and password resets. |

## Local development

```bash
npm ci
npm run dev       # Vite dev server for pages and API routes
npm run lint      # ESLint
npm run build     # builds dist/client and dist/server
```

For the full self-hosted server (static assets + WebSocket rooms), use the Docker setup above or run the production build with Node:

```bash
npm run build
node dist/server/server.js
```

The Node server expects PostgreSQL and the AI server to be reachable. If you change `prisma/schema.prisma`, run `npm run db:emit` to regenerate `src/prisma/contract.json`, then `npx prisma migration plan --name <change> --config prisma.config.mjs` and `npm run db:migrate` to apply the change.

## Routes

| Route | Page |
| --- | --- |
| `/` | Home, create/join room |
| `/room/$code` | Multiplayer room, lobby, game and reveal |
| `/quick` | Quick join matchmaking |
| `/explore` | Explore public doodles and players |
| `/doodle/$id` | Public doodle view |
| `/u/$id` | Player profile with level, XP, Points, crowns and stats |
| `/solo` | Solo Endless mode |
| `/shop` | Points Shop |
| `/account` | Redirects to `/account/settings` |
| `/account/settings` | Profile, privacy, appearance, connected accounts, MFA, password and account deletion |
| `/account/doodles` | Saved doodles, game stats, download/delete doodles |
| `/account/likes` | Liked doodles (private list) |
| `/account/affiliate` | Level/Points overview and affiliate sharing tools |
| `/admin` | Admin panel (roles/permissions required) |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/mfa` | Auth pages (`/register?ref=CODE` applies an affiliate invite) |
| `/retro` | Legacy retro client |
| `/privacy`, `/terms` | Privacy Policy and Terms of Service |

The API lives under `/api/base44/auth/*` (auth, profile, progression, shop, affiliate, solo, rewards) and `/api/relay/rooms` (room creation). Room WebSockets connect to `/api/actors/relay/:code`.

## Progression, Score mode and affiliate notes

- Reward amounts are fixed in `src/lib/progression.js` and applied on the server for match rewards and Solo Endless. Match rewards are deduplicated per user and match.
- Score mode uses `src/lib/matchScore.js`: exact or very close answers get full points, matching key words or similar full phrases get partial points, and unrelated answers get zero. Bots only ever receive drawing strokes when guessing.
- Affiliate links look like `/register?ref=CODE`, or a friend can enter your invite code with the discreet "Have an invite code?" field on the signup screen. A referral is recorded at signup and rewarded only after the new account verifies its email. Each referrer is capped at 5 rewarded referrals, and self-referrals, same-email accounts and same-network alt accounts are rejected. Signup IP addresses are stored only as a salted hash for this check.

## AI server

`ai-server/main.py` exposes:

- `POST /draw` - draw a sketch for a prompt; optional `style=lazy|tryhard` changes the cached stroke count used for bot personalities.
- `POST /guess` - guess a doodle from its strokes.
- `GET /cache/random` - random cached prompt.
- `GET /cache/random-doodle` - random cached prompt and strokes for Solo Endless.

The cache lives in `ai-server/doodle_cache/` and is built/packed by the scripts in that folder. The server runs with `uvicorn` in Docker on port 7865.

## Checks

```bash
npm run lint
npm run db:emit
npm run build
```

There is no automated test suite. Run the app locally and check the affected flows in a browser after changes, especially multiplayer rooms, reveal actions, Score mode results, Solo Endless, shop purchases and affiliate signup.
