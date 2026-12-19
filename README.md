# GUESS TOGETHER

**多人即時猜謎派對遊戲** — 輪流出題、互相提問、一起推理；或開啟 **AI 臥底模式**，由 AI 每回合出新題目，找出混在大家之中的臥底。iPhone、iPad、電腦瀏覽器都能加入同一個房間，免安裝。

A real-time multiplayer social guessing game for 2–8 players. One shared responsive web app for iPhone, iPad and desktop browsers, in Traditional Chinese (Taiwan).

---

## 快速開始（中文）

需要 Node.js 20 以上。

```bash
npm install
npm run dev
```

- 電腦打開 <http://localhost:5173>
- **同一個 Wi-Fi 的手機／平板**：打開 `http://<電腦的區網 IP>:5173`（例如 `http://192.168.1.23:5173`）。終端機中 Vite 會列出 `Network:` 網址。
- 一個人建立房間 → 把 4 碼房間代碼或邀請連結傳給朋友 → 大家按「準備」→ 房主開始遊戲。
- **AI 臥底模式**：建立房間時選「AI 臥底」（至少 3 人）。在 `server/.env` 設定 `ANTHROPIC_API_KEY` 就會由 AI 即時出題；沒有設定時會使用內建題庫，一樣可以玩。

正式上線請見 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

---

## How to play

1. The host creates a private room and shares the 4-letter code (or invite link, `…/join/ABCD`).
2. Everyone picks a name and avatar and taps **Ready**. The host starts.
3. Each round, one player is the **Question Setter** and secretly types *any* answer: a person, film, food, brand, concept… Optional alternative answers are accepted too (e.g. `bubble tea` for `珍珠奶茶`).
4. The others ask **yes/no questions** (setter answers 是 / 否 / 不確定) or **open questions** (setter types a reply), and submit **guesses** with a separate button.
5. First correct guess **+10**, later correct guesses **+5**, setter **+3** for completing the round.
6. The setter role rotates until everyone has set (configurable 1–3 times each). Then the final leaderboard appears.

### AI impostor mode (AI 臥底)

1. Each round the server generates a fresh **secret answer**, a **public question** about it and a **category hint** (AI with `ANTHROPIC_API_KEY`, otherwise the built-in database).
2. Crew players see the secret. One or two hidden **impostors** see only the category hint.
3. Everyone answers the public question in a word or two, then everyone votes for the impostor.
4. Crew who vote for an impostor **+3**. An impostor who isn't caught **+10**. A caught impostor gets one guess at the secret: **+8** if right.

Details, validation rules and configuration: [docs/AI_CONTENT.md](docs/AI_CONTENT.md).

## Features

- **Rooms**: private 4-letter codes, invite links and the native share sheet, 2–8 players, host settings (max players, setter turns per player, round time, answer-entry time, question mode, end rule, guess limit), ready check, host transfer, late joining.
- **AI impostor mode**: server-side AI content generation (Claude) for secret answers, public questions and impostor hints across 14 categories; batched per game, validated on the server (no answer leaks, Traditional Chinese only, no repeats, varied questions), with a 112-item fallback database when the AI is unavailable. The secret is only ever sent to crew players.
- **Gameplay**: unrestricted secret answers with accepted alternatives; yes/no and open question modes; separate *Ask* and *Guess* controls; guess normalization (Chinese and English, full-width characters, punctuation, case, spaces); duplicate-proof scoring; live leaderboard; round results with reveal; final podium and per-round history.
- **Multiplayer**: authoritative Socket.IO server, per-player state snapshots (secrets never sent to unauthorized clients), automatic reconnection after reload, lock screen or network loss, and a second tab takes over the session.
- **Reliability and security**: zod-validated payloads, input sanitization, per-connection and per-IP rate limiting, grace periods for disconnected setters and hosts, abandoned-room cleanup, optional PostgreSQL/Supabase persistence with RLS (no public access), and the secret only written to the DB after reveal.
- **iPhone**: portrait-first layout, bottom tab bar (Q&A / Guess / Rankings), keyboard-aware layout via `visualViewport`, 16 px inputs (no zoom), safe-area insets, large touch targets, no horizontal overflow, "Add to Home Screen" support.
- **iPad / desktop**: split panels. Two columns in portrait (conversation | guesses + rankings), three in landscape (rankings | conversation | guesses). Larger player cards and lobby grid.
- **Polish**: navy, charcoal and soft-purple theme, subtle animations (with a reduced-motion setting), generated sound effects, haptics where supported, profile with local game history and stats.

## Project structure

```
guess-together/
├── shared/src/            # Types, constants, text normalization (used by client and server)
├── server/                # Node.js + Express + Socket.IO (authoritative game server)
│   ├── src/game/room.ts       # Game engine: phases, rotation, questions, guesses, scoring, special cases
│   ├── src/game/manager.ts    # Room registry, room codes
│   ├── src/content/           # AI content generation, validation, fallback database (impostor mode)
│   ├── src/socket.ts          # Socket.IO events, validation, rate limits, per-player broadcasts
│   ├── src/db/                # Persistence port, PostgreSQL implementation, migration runner
│   ├── src/app.ts / index.ts  # HTTP server, static client hosting, config
│   └── test/                  # Unit, multiplayer integration, database tests
├── client/                # React 18 + TypeScript + Tailwind CSS + Vite
│   └── src/
│       ├── net.ts             # Socket client, reconnection, actions, notifications
│       ├── store.ts           # Zustand state
│       ├── screens/           # Main menu, create/join, lobby, settings, game, results, leaderboard, profile
│       └── components/        # UI kit, avatars, layout, dialogs
├── supabase/migrations/   # SQL schema (PostgreSQL / Supabase)
├── e2e/run.mjs            # Playwright cross-device end-to-end test
├── docs/                  # Socket events, deployment, testing
├── Dockerfile, render.yaml
```

## Screens

| # | Screen | Route |
|---|---|---|
| 1 | Main Menu | `/` |
| 2 | Create Room | `/create` |
| 3 | Join Room | `/join`, `/join/:code` (invite link) |
| 4 | Waiting Lobby | `/room/:code` (status `lobby`) |
| 5 | Game Settings | `/room/:code/settings` |
| 6 | Secret Answer Entry | `/room/:code`, setter in `setting` phase |
| 7 | Question Interface | `/room/:code`, `asking` phase (Q&A tab / panel) |
| 8 | Guessing Interface | `/room/:code`, `asking` phase (Guess tab / panel) |
| 9 | Round Results | `/room/:code`, `reveal` phase |
| 10 | Final Leaderboard | `/room/:code` (status `finished`) |
| 11 | Player Profile | `/profile` |
| 12 | Settings | `/settings` |

## Commands

| Command | Description |
|---|---|
| `npm install` | Install all workspaces |
| `npm run dev` | Server (`:3001`, auto-reload) + client (`:5173`, proxies `/socket.io`) |
| `npm run build` | Build client (`client/dist`) and server (`server/dist`) |
| `npm start` | Run the production server; also serves the built client on `:3001` |
| `npm test` | Server unit and multiplayer tests (`TEST_DATABASE_URL` enables DB tests) |
| `npm run test:e2e` | Browser test (needs a running server and Playwright) |
| `npm run test:e2e:impostor` | Browser test of AI impostor mode |
| `npm run typecheck` | Type-check server and client |
| `npm run db:migrate` | Apply SQL migrations to `DATABASE_URL` |

Configuration: copy `server/.env.example` to `server/.env` (and optionally `client/.env.example` to `client/.env.local`). All variables are optional for local play.

## Documentation

- [docs/SOCKET_EVENTS.md](docs/SOCKET_EVENTS.md): event payloads, guessing rules, state machine, error codes, special cases
- [docs/AI_CONTENT.md](docs/AI_CONTENT.md): impostor mode, AI content generation architecture, validation, fallback database, configuration
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Render / Docker / Vercel + Render / Supabase, environment variables
- [docs/TESTING.md](docs/TESTING.md): automated suites, latest results, manual device checklist
- [supabase/migrations/](supabase/migrations/): database schema with constraints, indexes and RLS

## Development checklist

**Phase 1: Core application**
- [x] Main menu, create room, join room (code + invite link), lobby, player profiles
- [x] Responsive UI system (iPhone / iPad / desktop)

**Phase 2: Game engine**
- [x] Secret answers with alternatives, both question modes, separate guessing
- [x] Setter rotation, phases, timers, round management, special cases

**Phase 3: Multiplayer**
- [x] Socket.IO server, per-player snapshots, room management, reconnection
- [x] Multiplayer integration tests (2 and 8 players, simultaneous guesses, disconnects)

**Phase 4: Game experience**
- [x] Server-side scoring, live leaderboard, round results, final podium
- [x] Animations, notifications, sounds and haptics, local game history

**Phase 5: Optimization and verification**
- [x] Cross-device e2e (iPhone + iPad + desktop in one room), portrait/landscape, overflow checks
- [x] PostgreSQL persistence verified, including access control
- [ ] Manual test on physical iPhone / iPad Safari (see docs/TESTING.md)
- [ ] Production deployment (needs your Render/Vercel/Supabase accounts; see docs/DEPLOYMENT.md)

## Known limitations

- Single server instance (game state lives in memory). See the scaling note in DEPLOYMENT.md.
- Automated browser tests use Chromium with device emulation, not real WebKit/Safari.
- Answers are compared after normalization, not by meaning. Common variants such as 臺/台 are folded, but Traditional and Simplified Chinese are treated as different text, so setters should add alternatives for synonyms or other scripts.
- Player identity is per device (no accounts). History and stats on the Profile screen are stored locally.
