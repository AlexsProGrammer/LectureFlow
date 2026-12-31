# AI Context Manifest: Audience Response System (ARS)

## 1. System Overview
**Project Goal:** Build a highly performant, secure, and privacy-compliant (German DSGVO) Audience Response System (ARS) for educational environments (universities, lectures). 
**Context for AI Agents:** This document serves as the architectural master plan. You are to act as the executing Engineer. When implementing features, strictly adhere to the stack, the architectural constraints, and the sequential roadmap outlined below. 

The system handles both spontaneous interactions (like Tweedback) and prepared, structured examinations (like OnlineTED), with a heavy emphasis on real-time performance to handle "thundering herd" traffic spikes (200+ simultaneous users clicking at the exact same millisecond).

---

## 2. Core Architecture & Tech Stack
Do not deviate from these technologies unless explicitly instructed by the user.

- **Infrastructure:** Docker Compose (Self-hosted on Hetzner VM, Germany).
- **One domain:** Caddy serves the frontend and forwards `/api`, `/uploads` and `/socket.io` to the backend; only Caddy publishes ports. The frontend uses relative URLs. In development the Vite proxy takes Caddy's role.
- **Logins:** server-side sessions, the browser only holds an `HttpOnly` cookie. Every change needs an `Origin` equal to `PUBLIC_URL`, and so does the Socket.io handshake. Who may do what is decided only by `can()` in `backend/src/services/permissions.ts`; its test covers every role under every setting.
- **Access settings:** routes that a setting switches off are not registered. Rooms of guests have an empty `ownerId` and the hash of a host key; they cannot run quizzes. The frontend reads `/api/config` and only hides, the server decides.
- **Links:** verify, reset and invite tokens are stored as hashes and used up in the same transaction that acts on them. Registration by mail answers the same whatever happens.
- **Errors:** new routes validate with zod and throw `AppError`; clients get a code, the texts live in the translation files.
- **Contracts:** socket event schemas, types, error codes and limits live in `shared/`. A new error code needs a German and an English text.
- **Socket events:** register them only with `handle()` (`backend/src/sockets/handler.ts`), which checks membership, room, role, rate limit and payload, and answers `{ ok, data | error }`. The server remembers the room per socket; clients never send it again. State that must survive a reconnect goes into the snapshot, because Socket.io delivers an event at most once.
- **Room data:** call `registerKey()` (`backend/src/services/rooms.ts`) after every write to a room's key, so that it expires and is deleted with the room. Redis drops keys 5 minutes after a room ends; in between, the cleanup job closes it.
- **Features:** chat, polls, quiz and pulse are settings of the room (`backend/src/services/features.ts`). Events name theirs in `handle()`, which refuses them with `FEATURE_DISABLED`; the frontend only hides.
- **Pulse:** one sorted set per kind, the participant ID scored with the time the press expires. The host gets shares only, and no numbers below `PULSE_MIN_PARTICIPANTS`.
- **Chat approval:** waiting messages are kept apart from the published ones and go to their author and the host only, in events and in the snapshot.
- **Question types:** the rules of each are in `shared/src/questionTypes.ts`. A spontaneous question runs as a quiz without a `quizId`.
- **Chat and polls:** never read, change and write back a whole list. Messages and polls are written once; their state lives in separate sets, and checks that must not race are one Lua script. Frequent updates go through `throttleRoom()`.
- **Live quiz:** `backend/src/services/liveQuiz.ts`. Every change of phase and every answer is one Lua script; host steps carry `expectedIndex`. Clients get the whole state as `quiz:state`, built per role; what participants see of a question is listed field by field in `toParticipantQuestion()`. Answers in bursts are announced through `throttleRoom()`.
- **Projector:** `/room/:code/present` joins with `as: 'presenter'` (needs `room.present`). `handle()` refuses every event of a presenter except those marked `watching`. It gets what a participant gets, plus only the open answers the host released. What it shows is kept in the room's settings (`backend/src/services/present.ts`). The QR code and join links never contain a host key.
- **Results:** `saveRun()` upserts by `runId`, so repeating it is harmless. A room close hook that fails keeps the room. Live data is deleted only after saving worked. Postgres holds aggregates and a copy of each question, and the media cleanup keeps images that results refer to.
- **Logs and metrics:** log through `logFailure()` (`backend/src/lib/log.ts`), never `console`: database and Redis errors carry the values of the failed command. Requests are logged with their route pattern. `/metrics` labels hold event names and error codes only.
- **Several instances:** WebSocket only, so no sticky sessions. Nothing that matters lives in process memory (throttles and pulse watchers only decide when to send), and every periodic job takes a lock (`services/locks.ts`). `test/instances.test.ts` runs two. The Redis Streams adapter was not needed so far.
- **Full Redis:** `noeviction` rejects writes, which clients see as `SERVER_BUSY`; from 85% on no rooms are created.
- **Anonymity:** participant IDs never leave the server and never go into logs or Postgres.
- **Configuration:** one `.env` in the repository root, validated in `backend/src/config.ts`, the only place that reads `process.env`.
- **Database changes:** edit `schema.ts`, run `pnpm db:generate`, commit the migration. The backend applies migrations at startup.
- **Backend (API & WebSockets):** Node.js, Fastify, Socket.io.
- **Database (Persistent):** PostgreSQL 16 + Drizzle ORM.
- **State/Cache (Volatile/Real-time):** Redis 7 (Crucial for buffering high-traffic Socket.io events).
- **Frontend (SPA):** React (Vite), TypeScript, TailwindCSS, Zustand (State), React-i18next.

### 🛑 Architectural Constraints & Security
1. **DSGVO (Privacy by Design):** STRICT anonymity for students. Zero IP address logging in the database. No external CDNs (e.g., Google Fonts must be bundled locally via `@fontsource`).
2. **The Redis Buffer:** Postgres is for persistent data only (Admins, Quiz Catalogs, Final Results). ALL live interactions (clicks, live chat, active rooms) MUST be buffered in Redis via WebSockets to prevent Postgres connection pool exhaustion during traffic spikes.
3. **Anti-Brute-Force:** Rooms are protected by a 6-digit alphanumeric code (`[a-z0-9]`). Global and endpoint-specific rate-limiting (backed by Redis) is mandatory.

---

## 3. Feature Matrix

### Admin & Core Functionality
- **Role-Based Access:** Super-Admin (can manage other admins) and normal Admins.
- **Room Management:** Rooms auto-delete after 24 hours via Cron/Redis TTL (can be manually extended).

### Live Room Features (Spontaneous)
- **Robust WebSockets:** Auto-reconnection logic for mobile devices switching from Wi-Fi to LTE.
- **Chatwall:** Anonymous Q&A with replies. Students can ask and delete their own messages. Hosts can mark questions as answered, delete, block authors and pause the chat.
- **Ad-Hoc Polls:** Quick, on-the-fly polling generated by the Admin and pinned to the top of the chatroom.

### Advanced Quiz Engine (Prepared)
- **Quiz Catalogs:** Created offline, saved in DB, and activated within a live room.
- **Media Support:** Upload images/attachments. Displayed inline or available for download.
- **Live Controls:** Timer, skip question functionality, and live results reveal.
- **Personalized Feedback:** Students see their specific answer vs. the correct answer (Right, Wrong, NaN/Unanswered).
- **Open Text Questions:** Students submit text. Admin sees a live feed of incoming answers.

### AI & Automation
- **Quiz Generation:** LLM integration to generate quiz questions via prompt.
- **Semantic Analysis:** AI embeddings / Regex to cluster and group identical or semantically similar open-text answers for the Admin.

---

## 4. Target Directory Structure
This represents the intended monorepo structure. AI agents should build towards this layout.

```text
/ars-monorepo
├── docker-compose.yml          # Production: Caddy (with the built UI), API, DB, Redis
├── docker-compose.dev.yml      # Development: DB and Redis only
├── .env.example                # Template for environment variables
├── README.md                   # This file
│
├── shared/                     # Types, schemas and limits used by both sides
│
├── backend/                    # Node.js API & WebSocket Server
│   ├── package.json
│   ├── tsconfig.json
│   ├── drizzle.config.ts       # ORM Config
│   ├── src/
│   │   ├── db/                 # Drizzle schema, instance, and migrations
│   │   ├── api/                # Fastify REST routes (Auth, Uploads, CRUD)
│   │   ├── sockets/            # Socket.io event handlers and Redis logic
│   │   ├── services/           # AI integration, clustering logic
│   │   └── utils/              # Rate limiters, DSGVO middlewares
│   └── uploads/                # Local storage for media attachments
│
└── frontend/                   # React SPA
    ├── package.json
    ├── vite.config.ts
    ├── src/
    │   ├── assets/             # Local fonts, images
    │   ├── components/         # Reusable UI (Buttons, Inputs, Modals)
    │   ├── features/           # Domain logic (Chatwall, QuizBoard, AdminDash)
    │   ├── store/              # Zustand state slices
    │   ├── i18n/               # react-i18next translation files
    │   └── App.tsx

```

---

## 5. Development Roadmap (The "General Parts")

The project is divided into 7 strict, sequential phases to avoid merge conflicts and ensure a stable architectural foundation.

* **Part 1: Infrastructure & DB Setup** (Docker, Postgres, Redis, Drizzle Schema).
* **Part 2: Backend Core & REST API** (Fastify, Sessions, Admin CRUD, Rate Limiting).
* **Part 3: The Real-time Engine** (Socket.io, Redis state management, Room codes).
* **Part 4: Frontend Base** (React, Vite, Zustand, i18n, Local Assets/Fonts).
* **Part 5: Live Rooms & Chatwall** (WS integration, Anonymous Chat, Ad-hoc Polls).
* **Part 6: Advanced Quiz Engine** (Media uploads, Timers, Result statistics).
* **Part 7: AI Integration** (LLM Quiz generation, Open-text semantic clustering).

> **AI Agent Directive:** Before writing code, verify which "Part" you are currently implementing and ensure all dependencies from previous parts are met.
