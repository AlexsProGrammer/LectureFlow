# LectureFlow Audit

Date: 2026-12-30 · Commit: `c6fab78` · Scope: whole repository (backend, frontend, Docker, docs)

## 1. Summary

LectureFlow has a sound foundation, and most of the code planned for Parts 1–6 of the README exists. **It is not usable yet.** The frontend never joins a room, so chat, polls and quizzes all do nothing in the real UI. A one-line fix brings chat, polls and multiple-choice quizzes to life, but several more blockers sit behind it.

**It must not go on a public server yet.** Anyone can crash it with a single message and no login.

| Area | State |
|---|---|
| Architecture and stack | Good. Fits the goal, no rewrite needed |
| Tweedback part (chat, polls) | Basic version written, blocked by C1. Replies, upvotes, moderation and panic buttons missing |
| OnlineTED part (quizzes) | Multiple choice nearly works. Open text, editing and images are broken |
| Access settings (who may register, log in, create rooms) | Not started |
| User management | Not started. Only the first super admin can be created |
| Security | Not ready for the internet |
| Mobile, UI/UX | Clean base style. Admin area unusable on phones |
| Tests, CI, deployment | No tests or CI. Backend image builds, frontend has no deployment |

| Severity | Count | Meaning |
|---|---|---|
| Critical | 7 | Server takeover or crash, or a core function that cannot work at all |
| High | 19 | Data loss, leaks, abuse, wrong results, or a blocker for real use |
| Medium | 16 | Should be fixed before a university-sized rollout |
| Low | 9 | Cleanup |

**Evidence labels:** **[tested]** means reproduced on an isolated copy of the app. **[code]** means found by reading the code or config. Section 9 describes the method and its limits.

**Effort labels:** S = a few lines, M = several files, L = a new subsystem.

## 2. Progress against the README roadmap

| Part | State | What is missing |
|---|---|---|
| 1 Infrastructure and DB | Mostly done | Migrations, safe ports, frontend service, uploads volume |
| 2 Backend core and REST | Partly done | User management, `GET /quizzes/:id`, media routes, results routes, input validation |
| 3 Real-time engine | Partly done | Error handling, rate limits, reconnect state, expiry of data |
| 4 Frontend base | Done | Build type errors, responsive admin layout |
| 5 Live rooms and chat | Written, not working | Joining the room (C1), poll management, moderation |
| 6 Quiz engine | Written, partly broken | Open text, editing, images, timer, results view |
| 7 AI integration | Not started | Optional. I would leave it until everything else is stable |

**Worth keeping:** clear module structure, Drizzle with parameterised queries, bcrypt with cost 12, ownership checks in the quiz CRUD routes, correct answers stripped before questions go to students, locally bundled fonts, complete German and English translation files, no IP addresses in the request logs [tested].

## 3. Critical issues

### C1. The frontend never joins a room [tested]
[useRoomStore.ts:84](frontend/src/store/useRoomStore.ts#L84) connects the socket but never emits `join_room`. No commit in the history ever did. The page looks connected, but `roomCode` stays `null`, so every action is silently dropped.

**Fix (S):** emit `join_room` in the `connect` handler, which also covers reconnects. Only treat the user as connected after `joined` arrives.

### C2. One message from anyone crashes the whole server [tested]
Socket handlers are `async` and have no error handling. An unexpected payload becomes an unhandled rejection, and Node exits. All rooms go down for everyone.

- `emit("join_room")` without data: server dead, no login needed ([room.events.ts:18](backend/src/sockets/room.events.ts#L18))
- `emit("submit_poll", null)`: server dead
- A teacher starting a quiz with **no questions**: server dead ([quiz.events.ts:79](backend/src/sockets/quiz.events.ts#L79)). This can happen through normal use

**Fix (M):** register every handler through one wrapper that validates the payload with a schema (e.g. zod), catches errors and returns an error to the client. Reject empty quizzes.

### C3. Anyone can become super admin if `JWT_SECRET` is missing [tested]
[index.ts:63](backend/src/index.ts#L63) falls back to `dev-secret-change-me`, which is public in the repo. I started the server without the variable, signed my own token and was accepted as super admin. The placeholder in `.env.example` is accepted too. Your current local `.env` uses its own value, so it is not affected.

**Fix (S):** refuse to start if the secret is missing, shorter than 32 characters or a known placeholder.

### C4. Redis and Postgres are exposed to the network [code]
[docker-compose.yml](docker-compose.yml) publishes `6379` (Redis, **no password**) and `5435` (Postgres) on all interfaces. Docker's published ports bypass common firewall setups such as `ufw`. On a public VM, anyone could read or wipe all live data, and open Redis servers are routinely taken over by bots. The database password `lectureflow_dev` is also committed in this file.

**Fix (S):** remove both `ports` entries for production, or bind them to `127.0.0.1` for development. Set a Redis password and read all credentials from `.env`.

### C5. Open-text questions cannot be answered [tested]
The student view uses `myAnswer !== null` to mean "already submitted" ([StudentQuizView.tsx:40](frontend/src/features/room/quiz/StudentQuizView.tsx#L40)), but typing also writes to `myAnswer`. After typing "Because", the field contained `B`, was locked, and there was no submit button.

**Fix (S):** keep the draft in local state and set `myAnswer` only on submit.

### C6. Existing quizzes cannot be edited [tested]
The editor calls `GET /quizzes/:id` and `GET /quizzes/:id/questions/:qid/media` ([QuizEditor.tsx:33](frontend/src/features/admin/QuizEditor.tsx#L33)). Neither route exists, both return 404, and the editor opens empty with "Error". Images can only be uploaded in edit mode, so **image upload is unreachable too**.

**Fix (M):** add one route that returns the quiz with its ordered questions and media.

### C7. Hosts cannot control their own room [tested]
Two independent causes:
1. The dashboard opens the room in a new tab with `noopener` ([AdminDashboardPage.tsx:143](frontend/src/pages/AdminDashboardPage.tsx#L143)). Browsers do not copy `sessionStorage` there, so the login is gone and the host is treated as a student.
2. The room only shows quiz controls to **super** admins ([LiveRoomPage.tsx:83](frontend/src/features/room/LiveRoomPage.tsx#L83)). A normal admin in their own room sees "Waiting for quiz".

**Fix (S):** the server should send `isHost` with `joined`, and the UI should use only that. Open the room in the same tab for now; the httpOnly cookie from H14 solves it properly.

## 4. High issues

### Privacy and security

**H1. Anonymity is broken and identities can be taken over [tested].** Every chat message is broadcast with the author's `sessionId` ([room.events.ts:41](backend/src/sockets/room.events.ts#L41)). That links all messages of one person. The server also accepts any `sessionId` a client sends, so I copied a student's ID and deleted their message.
*Fix (M):* the server issues a signed secret token and sends clients only `isMine` or a per-room pseudonym.

**H2. Votes can be faked without limit [tested].** One client voted 501 times, including for an option that does not exist. Quiz answers have the same problem ([room.events.ts:116](backend/src/sockets/room.events.ts#L116), [quiz.events.ts:90](backend/src/sockets/quiz.events.ts#L90)). "Already voted" exists only in the browser.
*Fix (M):* store one vote per session on the server and check that the poll and option exist.

**H3. Sockets have no limits [tested].** The HTTP rate limit does not cover sockets. I wrote a 900 KB message into a room that does not exist, and it stays in Redis forever. There is also no limit on guessing room codes.
*Fix (M):* require that the socket joined the room, cap text length (e.g. 1,000 characters), lower `maxHttpBufferSize`, and rate-limit per session and event. Limit by IP only loosely, because a whole lecture hall can share one address.

**H4. Students receive live results [tested].** `quiz_answer_update` goes to everyone in the room ([quiz.events.ts:106](backend/src/sockets/quiz.events.ts#L106)), including the text of all open answers. It is visible in the browser's developer tools before the reveal.
*Fix (S):* use a separate host channel such as `room:<code>:host`.

**H5. Admins can access each other's quizzes [tested].** A second admin exported a foreign quiz with all solutions ([export.routes.ts:9](backend/src/api/export.routes.ts#L9)), started it in their own room, and attached files to its questions. This matters as soon as several teachers share a server.
*Fix (S):* apply the existing ownership check in all three places.

**H6. Any file type can be uploaded and is served publicly [tested].** An `.html` file with a script was accepted and delivered as a web page, with no Content Security Policy ([uploads.routes.ts:29](backend/src/api/uploads.routes.ts#L29)). If API and frontend share a domain, this can steal logins. An 11 MB file was cut to 10 MB and still reported as successful.
*Fix (M):* allow only PNG, JPEG, WebP and GIF, check the real file content, choose the extension on the server, reject truncated files and delete leftovers. Treat this as critical if you open registration.

**H7. The first visitor owns a new server [tested].** `/api/setup/init` is open until a super admin exists. Three parallel requests also created **three** super admins ([setup.routes.ts:18](backend/src/api/setup.routes.ts#L18)).
*Fix (S):* require a `SETUP_TOKEN` from `.env`, or create the admin from `.env`, and run the check inside a locked transaction.

**H8. Logins never expire [tested].** Tokens have no `exp`. There is no way to revoke them or change a password, and deleting an admin does not end their access.
*Fix (M):* short-lived tokens plus a revocable server-side session (see H14).

**H9. Login protection is weak, and one user can block everyone [tested].** Login only has the global limit of 100 requests per minute. `trustProxy` is not set, so behind a reverse proxy all users count as **one** address. After I used up the limit, other requests from that address got a 429.
*Fix (S):* set `trustProxy` to your actual proxy, and add a strict login limit per account and address.

**H10. Live data is never deleted [tested].** The room expires after 24 hours, but chat, polls and answers have no expiry. This contradicts the README's privacy promise and fills memory. If a code is reused, old messages reappear.
*Fix (S):* give every room key the room's expiry and add a "close room" action that deletes all of them.

**H11. Outdated dependencies [tested].** `pnpm audit` reports 6 critical, 80 high, 49 moderate and 7 low advisories. Many concern build tools or code paths you do not use; I did not check each one. Update these first because they handle untrusted input:

| Package | Installed | Needed |
|---|---|---|
| `fast-jwt` (via `@fastify/jwt`) | 5.0.6 | 6.3.4 |
| `fastify` | 5.10.0 | 5.12.5 |
| `engine.io`, `socket.io-parser`, `ws` (via `socket.io`) | 6.6.9, 4.2.6, 8.21.0 | 6.6.13, 4.2.7, 8.23.0 |
| `@fastify/busboy` (via `@fastify/multipart`) | 3.2.0 | 3.2.2 |
| `@fastify/static` | 9.3.0 | 10.1.2 |
| `drizzle-orm` | 0.44.7 | 0.45.2 |
| `react-router-dom`, `axios` | 7.18.1, 1.18.1 | 7.18.5, 1.22.0 |
| `vite` (dev server) | 6.4.3 | 6.4.6 |

### Correctness and data loss

**H12. Marking a question as answered corrupts the chat [tested].** The code reads the whole list, deletes it and writes it back ([redisState.ts:66](backend/src/services/redisState.ts#L66)). With 30 marks during 30 new messages, 180 expected entries became **1,020**. Ten messages were lost, and only 6 of 30 marks were saved. Deleting a message uses the same pattern.
*Fix (M):* store messages in a hash by ID plus a sorted set for order.

**H13. Quiz results get lost [tested].**
- Clicking "Next" on the last question shows "Quiz ended" with no button to finish. Results are **never saved**, and no new quiz can be started without a reload ([quiz.events.ts:140](backend/src/sockets/quiz.events.ts#L140)).
- The running quiz expires after one hour ([redisQuizState.ts:36](backend/src/services/redisQuizState.ts#L36)), even in the middle of a lecture.
- Restarting a quiz in the same room adds to the old votes.
- Reloading or joining late shows "Waiting for quiz", for students and the host alike.

*Fix (M):* save when the last question ends, tie the expiry to the room, give every run its own ID, and send the current quiz state on join.

**H14. Login storage does not fit the app [tested].** The token in `sessionStorage` disappears in new tabs (C7) and can be read by any injected script (H6).
*Fix (M):* use an `httpOnly`, `Secure`, `SameSite` cookie, and check the `Origin` header on changing requests.

**H15. The host sees wrong percentages [tested].** Votes arrive as text and are joined instead of added. With 5 and 1 votes, the screen showed "Responses: **015**", 33% and 7% ([AdminQuizControl.tsx:85](frontend/src/features/room/quiz/AdminQuizControl.tsx#L85)).
*Fix (S):* convert to numbers on the server.

**H16. Questions change order and deleted ones come back [tested / code].** There is no position column or `ORDER BY`. After editing question 1, the order became 2, 3, 1 [tested]. Removing a question in the editor only hides it and never deletes it on the server ([QuizEditor.tsx:82](frontend/src/features/admin/QuizEditor.tsx#L82)) [code].
*Fix (M):* add `position` and save the whole quiz in one transaction.

**H17. Images fail at every step [tested].** Beyond C6:
- The UI sends the file before `question_id`, so a 500 KB image is rejected with a 400. Tiny files happen to work.
- The browser blocks images from the API's address because of Helmet's default resource policy.
- Only the first question's image is loaded ([quiz.events.ts:59](backend/src/sockets/quiz.events.ts#L59)) [code].
- The container has no volume for uploads, so rebuilding it deletes them [code].

*Fix (M):* fix all four together and test with a real photo.

### Operations

**H18. A fresh installation does not work by following the repo [code].**
- There are no database migrations; the `drizzle/` folder is empty, and nothing creates tables at startup.
- `.env.example` uses port 5432 and another password, while Compose uses 5435 and `lectureflow_dev`.
- The frontend is in neither Compose nor any image, and `VITE_API_URL` is undocumented.

*Fix (M):* commit migrations and run them at startup, use one consistent `.env.example`, and serve everything through one reverse proxy with HTTPS. One shared domain also removes the CORS and image problems.

**H19. No safety net [tested].** There are no tests and no CI. Type checking fails in both parts, so the frontend's `pnpm build` fails as well. ESLint is configured but not installed as a direct dependency.
*Fix (M):* repair the types, then add CI with type check, lint and an end-to-end test of "host creates room, student joins, chats, votes, answers". That single test would have caught C1, C5, C6 and C7.

## 5. Medium and low issues

### Medium

| ID | Issue | Fix | Effort |
|---|---|---|---|
| M1 | Every vote is sent to everyone. 200 students voting once caused **40,000 messages** [tested]. The final tally still arrived in 152 ms locally, but phones on lecture hall Wi-Fi will feel it | Bundle updates, at most about 4 per second per room | M |
| M2 | Each open-text answer resends the complete list of answers [code] | Send only the new answer, to the host only | S |
| M3 | `KEYS` scans all of Redis for the dashboard and when ending a quiz [code] | Keep a set of rooms per user and a set of keys per run | M |
| M4 | About 18% of room codes contain `-` or `_` [tested]. New codes are not checked for collisions and could overwrite a room [code] | Use an alphabet without 0/O, 1/I/L, and create with "only if absent" | S |
| M5 | REST input is not validated; bad values return a 500 [tested] | Fastify schemas for every route | M |
| M6 | Login reveals which usernames exist: 197 ms for a real one, 4 ms for an unknown one [tested] | Always run one bcrypt comparison | S |
| M7 | Content Security Policy is switched off [code] | Enable it once everything runs on one domain | S |
| M8 | Saved results have no run ID and no transaction, and nothing can display them [code] | Add a `quiz_runs` table, a results API and page | M |
| M9 | Rooms cannot be closed, extended or named, though the README promises extending [code] | Add routes and buttons | M |
| M10 | If the backend is down, `/admin` shows "Loading..." forever [tested] | Error state with a retry button | S |
| M11 | Answers are identified by their text, so duplicate options merge [code] | Give options stable IDs | M |
| M12 | The quiz list makes one request per quiz, which can hit the rate limit [code] | Return the question count with the list | S |
| M13 | The image is 1.04 GB, runs as root [tested], and ignores the lockfile, so builds are not repeatable [code] | Multi-stage build, lockfile, non-root user, health checks | M |
| M14 | Poll results are missing after a reload or late join until someone votes [tested] | Send results with `room_state` | S |
| M15 | Most server errors are never shown in the room, and error texts are fixed English [code] | Error codes, translated in the frontend, shown as toasts | M |
| M16 | `isQuizActive` is called without `await`, so the check never works [code] ([quiz.events.ts:91](backend/src/sockets/quiz.events.ts#L91)) | Add `await` | S |

### Low

- CSV export allows spreadsheet formulas in cells. Prefix values starting with `=`, `+`, `-` or `@`.
- The server does not shut down cleanly, so running requests are cut off on restart.
- Generated `tsbuildinfo` files are committed.
- `requireSuperAdmin`, `deletePoll`, `setQuizStatus` and the `csv-parse` package are unused.
- `pino-pretty` is a dev dependency but required at runtime.
- `reset-dev.sh` deletes all data without asking.
- `.gitignore` excludes `drizzle/meta/`, which migrations need.
- Quiz import exists in the API but has no button, and it can leave half-imported quizzes.
- Some handlers call the room `roomId`, others `roomCode`.

## 6. Missing features

Priority: **1** = needed for a usable first version, **2** = important for real teaching, **3** = later.

### Tweedback side

| Feature | LectureFlow today | Priority |
|---|---|---|
| Anonymous chat | Written, blocked by C1, and see H1 | 1 |
| Replies from host and other students | Missing. You named this as a core feature | 1 |
| Host deletes messages, blocks a session, pauses chat | Missing. An anonymous chat needs it | 1 |
| Quick polls | Basic. Cannot be closed, deleted or hidden | 1 |
| Upvotes and sorting by votes or unanswered | Missing | 2 |
| Panic buttons ("too fast", "too slow", "example please") | Missing. A signature Tweedback feature | 2 |
| Switch single features on or off per room | Missing | 2 |
| Approve messages before they appear | Missing | 3 |

### OnlineTED side

| Feature | LectureFlow today | Priority |
|---|---|---|
| Single choice | Works after C1, percentages wrong (H15) | 1 |
| Open text | Broken (C5) | 1 |
| Images in questions | Broken (C6, H17) | 1 |
| Code blocks with highlighting | Missing, shown as plain text. You named this as a core feature | 1 |
| Join by QR code and link | Missing | 1 |
| Multiple correct answers | Missing. "Multiple choice" allows only one | 1 |
| Presenter view for the projector | Missing | 1 |
| Results page and export (CSV, Excel) | Missing. Only the questions can be exported | 2 |
| Timer | Missing, promised in the README | 2 |
| Formulas (LaTeX) | Missing | 2 |
| Word cloud, number and scale questions | Missing | 2 |
| Copy quizzes, folders, reorder questions | Missing | 2 |
| Audio and video | Missing | 3 |
| Self-paced homework over several days | Missing. OnlineTED offers it, and it suits tutoring well | 3 |

**What can set LectureFlow apart:** one room and one code for both tools, self-hosted and free, open to students and tutors. OnlineTED requires proof of a teaching position, which is exactly the gap you ran into.

## 7. Access settings

### Recommendation

Keep security settings in `.env`, check them at startup, and refuse to start if they are invalid. Nobody can then open up the server through a stolen admin account. Harmless options (server name, logo, default language) can go into the database with a settings page later.

### Proposed settings

| Setting | Values | Private (you) | University |
|---|---|---|---|
| `REGISTRATION_MODE` | `closed`, `invite`, `domain`, `open` | `closed` | `domain` |
| `ALLOWED_EMAIL_DOMAINS` | list | empty | `uni-example.de` |
| `ROOM_CREATION` | `admin`, `users`, `guests` | `admin` | `users` or `guests` |
| `LOGIN_ENABLED` | `true`, `false` | `true` | `true` |
| `ROOM_JOIN` | `guests`, `users` | `guests` | `guests` |
| `ROOM_TTL_HOURS` | number | `24` | `24` |
| `MAX_ROOMS_PER_USER` | number | `20` | `5` |
| `MAX_PARTICIPANTS_PER_ROOM` | number | `50` | `600` |
| `UPLOADS_ENABLED`, `MAX_UPLOAD_MB` | | `true`, `10` | `true`, `5` |
| `RESULT_RETENTION_DAYS` | number | `365` | `180` |
| `PUBLIC_URL`, `TRUSTED_PROXY`, `JWT_SECRET`, `SETUP_TOKEN` | | required | required |

- **Private:** only your account exists. `/register` does not exist, and students join with a code.
- **University:** staff register with a verified university address. With `guests`, anyone can open a room.
- **Fully public without accounts:** `LOGIN_ENABLED=false` requires `ROOM_CREATION=guests`. Any other combination should stop the server from starting.

### What has to change

1. **Roles (M):** turn `admins` into `users` with an email and a role (`superadmin`, `admin`, `user`) and an "active" flag.
2. **One permission check (M):** a single function such as `can(user, "room.create")`, used by REST **and** sockets. Hiding a button is not protection.
3. **Guest hosts (M):** rooms belong to an admin ID today. A guest host needs a secret host key, issued on creation and stored hashed in Redis. Guests should get chat and polls but no uploads or saved quizzes.
4. **Public config route (S):** `GET /api/config` tells the frontend what to show, without exposing secrets.
5. **User management page (M):** create, invite, deactivate, reset password.
6. **Email sending (M):** needed for `domain` and password resets. `closed` and `invite` can work with copied links, so build those first.
7. **University login via OIDC or Shibboleth (L):** only once a university is seriously interested.

Each room also needs its own options: chat on or off, who may reply, message approval, who sees poll results, room locked.

## 8. UI/UX

### Bugs

| Problem | Fix |
|---|---|
| The logout button stretches across the whole page and covers content [tested] | Add `relative` to the sidebar in [AdminLayout.tsx:24](frontend/src/layouts/AdminLayout.tsx#L24) |
| The admin area is unusable on phones: the sidebar takes over half of a 390 px screen and content is cut off [tested] | Collapsible menu on small screens |
| The language button covers part of "Create poll" in the room [tested] | Move it into the header |
| The host has no logout, language switch or way back to the dashboard inside a room [code] | Host menu in the room header |
| Sidebar links reload the whole app [code] | Use `NavLink` |
| Fixed texts in one language ("Quiz aktiv", "votes", "Mark as answered", "Loading...") [code] | Move them into the translation files |
| The language choice is lost on reload [code] | Save it and detect the browser language |
| Bold text looks blurry, as only one font weight is loaded [code] | Import Inter 500, 600 and 700 |

### Improvements

1. **Start page:** add "Log in" and, if allowed, "Create room". Today the login is only reachable by typing `/admin`.
2. **Quiz start:** students stay on the chat tab and miss it. Switch automatically or show a clear notice.
3. **Room creation:** open the new room directly with code, link and QR code, and let the host name it.
4. **Presenter view:** a separate full-screen page with a large question, code and join link, without controls. The host's private view should show the correct answer, which it currently does not.
5. **Chat:** only scroll down if the reader is already at the bottom. Add times, a character counter and an "unanswered" filter.
6. **Poll space:** several polls push the chat off a phone screen. Show the active one and collapse the rest.
7. **Editor:** warn about unsaved changes, allow images before the first save, add a preview, and require a correct answer or mark the question as a survey.
8. **Safety:** confirm "End quiz". It sits right next to "Next question".
9. **Reconnecting:** show a small banner instead of replacing the page, so typed text is not lost.
10. **Accessibility:** modals need keyboard focus and Escape. Icon buttons need labels, tabs need proper roles, and right or wrong must not rely on colour alone.
11. **Legal pages:** a public German service needs an imprint and a privacy policy. Neither exists.

## 9. Recommended order

**Step 1: make it work.** C1, C2, C5, C6, C7, H12, H13, H15, H16, H17, plus the end-to-end test from H19.
*Done when* a host and two students can run a full session with chat, a poll, and a quiz with an image and open text.

**Step 2: make it safe.** C3, C4, H1–H11, H14, H18, M4–M7.
*Done when* it can run on a public server for your own tutoring.

**Step 3: access settings.** Section 7, items 1–5, starting with `closed` and `invite`.
*Done when* the private and the university setup both pass automated permission tests.

**Step 4: match the originals.** All priority 1 features, then replies, moderation, code blocks, presenter view and QR code polished on mobile.

**Step 5: scale and extend.** M1–M3, M8, M9, M13, priority 2 features, then a load test with 500 or more users. AI features come last.

Do not open registration or guest rooms before step 2 is complete. Several issues are contained today only because few people have an account.

## Appendix: method and limits

- I read all source files and ran a copy of the app with separate, temporary Postgres and Redis containers. No project file other than this one was changed, and all test services were removed.
- I tested the API and sockets with scripts, the UI in headless Chromium, and 200 simulated students on one machine. The original UI and a copy with the C1 fix were both tested, because C1 hides everything behind it.
- **Not tested:** a full Docker Compose start, a real server behind a proxy, several backend instances, Safari and Firefox, screen readers, real mobile networks. This is not a legal review of GDPR compliance.
- **Comparison sources:** OnlineTED's [features](https://onlineted.de/de/vorteile), [pricing](https://onlineted.de/de/preise) and [FAQ](https://onlineted.de/de/faqs) pages. Tweedback's site could not be read automatically, so its features come from your description and search summaries of guides by [TiHo Hannover](https://www.tiho-hannover.de/fileadmin/04_ZELDA/E-Learning/Anleitungen_Dozierende/Tweedback_Dozierende_Kurzanleitung.pdf) and [TU Munich](https://www.edu.sot.tum.de/fileadmin/w00bed/td/Toolbox/17_Tweedback.pdf). Upvotes and message approval are my own suggestions, not confirmed Tweedback features.
