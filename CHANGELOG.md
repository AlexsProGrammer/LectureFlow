# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.15.0] - 2027-01-01

Presenter controls, dedicated Polls tab, quiz answer privacy, and instant mood feedback.

### Upgrading from 0.14.0

- No database change. Reload open pages after updating.
- Docker Compose now forwards `PULSE_MIN_PARTICIPANTS` (default `5`) into the `app` container. Rebuild/restart the `app` service after changing it in `.env`.

### Added

- Collapsible host control dock in Presenter Mode (`PresenterDock.tsx`) with **Back to room**, view switching, contextual Quiz controls (start, 10s timer, +time, stop timer, reveal, next, end), contextual Poll controls (create, show/hide results, close/reopen), fullscreen toggle, and keyboard shortcuts (`Space`/`ArrowRight`/`B`).
- Independent `showPollResults` toggle on `PresentState` and `PresentSetSchema`, allowing hosts to reveal animated live poll bars on the projector while voting stays open.
- Default-hidden quiz answer privacy in `AdminQuizControl` with an accessible **Show answer / Hide answer** eye toggle during `phase === 'question'` (auto-resets on every new question for safe screensharing).
- Dedicated **Polls** tab for students and narrow screens (with unvoted open-poll badge and one-time auto-switch that preserves chat drafts), and a **Quiz | Polls** segmented switcher on the desktop host's right split pane.
- Return link helper `roomLink(code, hostKey?)` in `frontend/src/lib/roomCode.ts` so both logged-in and guest hosts keep host rights when returning from Presenter Mode.

### Changed

- Presenter sockets now pass `{ role: "host", watching: true }` checks on host control events (`present:set`, `quiz:start`, `quiz:startAdhoc`, `quiz:startTimer`, `quiz:addTime`, `quiz:stopTimer`, `quiz:reveal`, `quiz:next`, `quiz:end`, `poll:create`, `poll:close`, `poll:reopen`, `poll:delete`). They still never join `channels.host(code)`, so quiz solutions and premature counts remain hidden until revealed.
- Creating a new poll or switching the projected poll resets `showPollResults` to `false`.
- `PollOnScreen` displays letter badges (`A`, `B`, …), a clean open-voting state while results are hidden, and staggered reveal animations when results first become visible.
- `PollBoard` includes a **Show results / Hide results** projector button for hosts and a **Create Poll** action in its empty state.
- Desktop host panel collapse toggle now collapses the combined right pane (`Quiz` / `Polls`) to expand Chatwall full-width.

### Fixed

- Forwarded `PULSE_MIN_PARTICIPANTS` in `docker-compose.yml` so Docker deployments honor custom thresholds.
- `pulse:press` now emits throttled mood updates within ~250 ms instead of waiting up to 3 seconds for the expiry interval tick.

## [0.14.0] - 2027-01-01

Live room, quiz, polls, mood feedback, and admin server info polish.

### Upgrading from 0.13.0

- No database change. Reload open pages after updating.
- Optional: set `PULSE_MIN_PARTICIPANTS` (default `5`, range `1`–`1000`) in `.env` if you want mood bars to show live percentages with fewer participants (e.g. `1` for tutoring or local testing).

### Added

- Editable per-question time limit (`timeLimitSeconds`) in the quiz editor and ad-hoc question dialog, with quick preset chips (`Off`, `10s`, `30s`, `60s`, `120s`).
- Live quiz countdown controls (`quiz:startTimer`) with quick preset buttons (**Close in 10s**, `15s`, `30s`), smooth countdown progress bars, and safe atomic server-side auto-reveal at `0:00` (guarded by `expectedDeadline` for multi-instance safety).
- OnlineTED-style animated reveal CSS (`lf-bar-reveal`, `lf-correct-pop`, `lf-fade-up`), letter badges, bolder percentage/count readouts, and dimmed non-correct options on graded questions (respecting `prefers-reduced-motion`).
- Persistent chat drafts in `localStorage` per room and reply thread (`lf-draft:*`), cleared on successful send or room close.
- Configurable `PULSE_MIN_PARTICIPANTS` environment variable and always-visible host mood bar strip (dimmed below threshold with inline status).
- Dedicated **Server Info** page (`/admin/info`) backed by `GET /api/admin/info` (admin/superadmin only), plus a summary card on the Admin Dashboard showing safe non-secret `.env` settings and app version.
- Host desktop toggle (**Hide Quiz** / **Show Quiz**) persisted locally in `localStorage` to collapse the Quiz panel for full-screen chat without disabling quizzes for students.
- Dedicated Presenter empty states (`PollEmptyOnScreen`, `QuizEmptyOnScreen`) when polls/quizzes are enabled but none exists yet, with inline hints in the presenter bar.

### Changed

- Auto-switch to Quiz happens once per `runId` (tracked in `sessionStorage`), even if the student is mid-sentence in Chat, with a brief toast confirming their draft is saved.
- Hosts can now create polls anytime (before, during, or after a quiz).
- `PulseSummary` now includes `minParticipants`, and `QuizState` now includes `timerDurationMs` and `autoReveal`.

### Fixed

- Crossing the `PULSE_MIN_PARTICIPANTS` threshold via participant join/leave now updates the host's mood bars immediately without waiting for a button press.

### Security

- `GET /api/admin/info` uses an explicit non-secret allowlist and requires `admin` or `superadmin` role; secrets (`APP_SECRET`, `DATABASE_URL`, `REDIS_URL`, passwords, `SETUP_TOKEN`, `SMTP_URL`) are never exposed.

## [0.13.0] - 2026-12-31

Scaling and operations: encrypted backups with restore, a load test, monitoring and safer updates.

### Upgrading from 0.12.0

- **Before** `git pull`, run `docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli config set appendonly yes'`. Without it Redis starts empty and the running rooms are lost.
- Set up the backup: `openssl rand -hex 32 > backup.key` and a daily job (see README).
- The database is updated automatically. Reload open pages: older ones cannot connect any more.
- A proxy of your own in front of Caddy has to forward WebSockets.

### Added

- `scripts/backup.sh` and `scripts/restore.sh`, with a test of the whole cycle in CI.
- Load test with scenarios for joining, polls, quiz, chat, a whole lecture, reconnecting and a restart (`pnpm test:load`), and a quick run in CI. Numbers in `docs/performance.md`.
- `/metrics` for Prometheus, alert rules and an optional `docker-compose.monitoring.yml`.
- `REDIS_MAXMEMORY` (default `512mb`). A full server says so (`SERVER_BUSY`) and creates no new rooms from 85% on.
- Weekly grouped dependency updates with Dependabot, and `SECURITY.md`.

### Changed

- Sockets use WebSocket only, no long polling, so several app instances need no sticky sessions.
- A restart of the server keeps running rooms (Redis writes to disk), and clients reconnect spread out over a few seconds.
- Base images are fixed to a digest. Container logs are rotated and the open-file limit is raised.
- Database connections have a limited number and time limits.

### Fixed

- A lost database connection could end the app.
- Periodic cleanup ran on every instance at once.

### Security

- Logs no longer contain room codes from request addresses or the values of failed database and Redis commands. Caddy's error log leaves the request out.

## [0.12.0] - 2026-12-30

Teaching extras: panic buttons, upvotes and approval for the chat, more question types, and less preparation.

### Upgrading from 0.11.0

- Nothing to configure. The database is updated automatically (tags, settings of the new question types, the features new rooms start with).
- New rooms start with everything switched on, including the panic buttons. Switch off what you do not need under **Features** in the room menu.
- Reload open pages.

### Added

- **Features** in the room menu: chat, polls, quiz and panic buttons can be switched on and off while the room is running. The choice is remembered for your new rooms. The server rejects whatever is switched off.
- Panic buttons: "Too fast", "Too slow", "Example, please", "I'm lost" and "All good", as far as the host shows them. A press counts for 3 minutes. The host sees shares as bars and can reset them; students see no numbers, and in rooms with fewer than 5 participants neither does the host.
- Upvotes for chat questions, and sorting by "New" or "Popular". The order moves only when asked to.
- Approval for the chat: new messages reach only their author and the host until they are approved.
- Question types true or false, number (with tolerance), scale (1–5 or 1–10) and word cloud, in the editor, the room, the projector, the results and the CSV.
- Tags for quizzes, with a filter.
- Starting a single question of a quiz, or a spontaneous question with a photo or screenshot without saving a quiz.
- Answer options can be mixed differently for every participant.

### Changed

- Socket messages may be up to 64 KB, for spontaneous questions.

### Fixed

- A poll vote could answer before the voter was able to receive the numbers of an "after voting" poll.

### Security

- Messages waiting for approval are never sent to other participants, neither live nor when they join or reconnect.

## [0.11.0] - 2026-12-30

Presenter view and joining. The projector shows a QR code, and after that exactly what the host chooses.

### Upgrading from 0.10.0

- Nothing to configure, and no database change.
- **Create room** on the dashboard now asks in a dialog and then opens the room in the same tab.
- Reload open pages.

### Added

- A presenter view for the projector with five screens: join, quiz, poll, chat and blank. Text is sized to fit without scrolling; it has a full-screen button and keeps the display on where the browser can.
- A bar in the room to steer it: what it shows, text size, new questions beside it, and whether starting a quiz or poll switches automatically. It also says whether a projector is connected.
- "Show on projector" for a chat question, a poll and single open answers.
- Keys for the host: space or right arrow for the next quiz step, `B` for a blank screen.
- "Invite": QR code (also as an image for slides), copy link, copy code and the share function of phones.
- Short links `/j/<code>`.
- On the start page: "Recently visited" rooms that are still open, and "Create a room" for everyone who may create one.
- A quiz can be chosen while creating a room, so that starting it is one click.

### Changed

- The code field accepts lower case, spaces, hyphens and pasted links, and joins as soon as the code is complete.
- A code without a room leads back to the start page with an explanation, keeping what was typed.
- Creating a room opens it at once with the QR code. For guests the host link is shown there.

### Security

- The presenter view needs the rights of the host and can only watch. The server sends it no solution and no counts before the reveal.

## [0.10.0] - 2026-12-30

UI, UX and accessibility. Everything works on a phone, with a keyboard and in both languages, and looks like one product.

### Upgrading from 0.9.0

- The database is updated automatically (a column for image descriptions).
- The app now follows the language of the browser. A choice made in the app is remembered.
- Reload open pages.

### Added

- A description for each question image, set in the quiz editor and part of the quiz export. Without one, the image is called "Image for question 3".
- One header in the room with code, connection state and a menu: dashboard, language, close room, log out.
- Students are taken to a quiz when it starts. If they are typing, a button offers it instead.
- Marks on the tabs for new messages and a running quiz.
- Hosts see chat and quiz side by side from 1,024 px on.
- Dark mode, following the device.
- A browser title for each page, a favicon and a "Skip to content" link.
- Loading, empty and error states with "Try again" on every page with server data, and a "Reload" page after a crash.
- Automatic checks: accessibility in both languages, keyboard only, layout at 360, 768 and 1280 px, unused and missing translations, fixed texts in the UI, and a JavaScript budget for students (150 kB compressed).

### Changed

- Below 768 px the administration has a top bar with a slide-in menu.
- Questions before deleting or ending something are dialogs of the app instead of browser pop-ups.
- Buttons and inputs are at least 44 px high, and inputs do not make iPhones zoom in.
- The administration, the editor and the room are loaded only when opened.
- On phones the host's chat controls are folded behind one button.
- Dates and percentages follow the chosen language.

### Fixed

- The logout button stretched across the whole admin page.
- The language button covered "Create poll" in the room, and the legal links covered the bottom right corner.
- Menu entries of the administration reloaded the whole app.
- A long room name made the dashboard scroll sideways on phones.
- Switching between chat and quiz lost what was typed.
- Bold text was imitated by the browser.

### Removed

- The dependency `axios`; a small client of our own takes its place.

## [0.9.0] - 2026-12-30

Access settings. The same software fits a private server and a university: a few lines in `.env` decide who may register, log in, create rooms and join.

### Upgrading from 0.8.0

- Without new lines in `.env`, the server stays as closed as before, with these differences:
  - A room holds at most 200 participants (`MAX_PARTICIPANTS_PER_ROOM`) and an account at most 20 open rooms (`MAX_ROOMS_PER_USER`).
  - Accounts with the role `user` can no longer create rooms or quizzes unless `ROOM_CREATION` is `users` or `guests`.
  - A super admin can no longer read or delete the saved results of others.
- The database is updated automatically.
- Use the new `docker-compose.yml`: it passes the new settings to the app.

### Added

- Settings for registration, room creation, login, joining, room lifetime, limits and uploads, with two examples in `docs/examples/`. Combinations that make no sense stop the start.
- User management for super admins: create, change role, deactivate, delete and reset passwords.
- Invite links, registration with an email address, and "Forgot password" with a mail server.
- Rooms without an account, controlled by a host key and a host link.
- Rooms that only logged-in people can join, with one participant per account.
- `node dist/cli.js reset-password <username>` for a forgotten password.

### Changed

- The login page is titled "Log in" instead of "Admin Login".
- What a setting switches off is hidden in the UI and answers 404.

### Security

- Every default is the strictest useful one.
- Registration and "Forgot password" do not reveal whether an address has an account.
- Links work once; only their hashes and those of host keys are stored.
- The last active super admin cannot be removed, also not by two requests at once.
- Changing role, password or status ends the logins of that account.

## [0.8.0] - 2026-12-30

Live quiz and results. Everyone sees the right state at any time, every answer counts once, and results are saved and can be viewed later.

### Upgrading from 0.7.0

- End running quizzes before the update; they are not carried over.
- Reload every open page: the quiz events have changed.
- **The old table of quiz results is dropped.** Nothing in the app could show it. Export it first if you read it yourself:
  `docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "COPY quiz_results TO STDOUT CSV HEADER"' > quiz_results.csv`
- Saved results are deleted after 365 days. Set `RESULT_RETENTION_DAYS` to change that.

### Added

- A results page for each run, with distribution, share of correct answers and open answers, also reachable from the quiz.
- CSV export of results for Excel.
- A countdown for questions with a time limit. The host can add 30 seconds or stop the timer.
- Students can choose several options where several are correct, and see which they missed. At the end they see their number of correct answers.
- The host sees how many have answered, and can hide inappropriate open answers. Identical ones are grouped.

### Changed

- A question runs in two steps: answers are accepted until the solution is revealed or the time is over.
- A single choice is chosen and then confirmed, so that a slip of the finger does not count.
- One answer per participant and question. It can no longer be changed.
- Results are saved as soon as the last question is done, when the quiz is ended, when the room is closed and shortly before it expires. A saved run keeps a copy of its questions, so editing or deleting the quiz does not change it.
- A running quiz has to be ended before another one can start.
- A running quiz now lasts as long as its room, not one hour.

### Fixed

- Results could be lost or saved twice.
- A double click on "Next question" skipped a question.
- Percentages of questions with several answers are now based on the people who answered.
- A room whose results cannot be saved is not closed, and the host can try again.

### Security

- Students receive neither the solution nor the distribution nor the answers of others before the solution is revealed.
- Cells of the CSV export that a spreadsheet would run as a formula are disarmed.
- Results can only be opened by the owner of the room in which the quiz ran, and by a super admin.

## [0.7.0] - 2026-12-30

Quiz editor and media. Saved quiz results are still unfinished.

### Upgrading from 0.6.0

- End running quizzes before the update.
- The database is converted automatically: questions keep their order, options and correct answer. "Multiple choice" becomes "One correct answer".
- **Images uploaded before are no longer attached to their questions.** They were never checked, so upload them again. The old files stay in the uploads folder.
- The quiz API has changed, and the CSV export of quizzes is gone. Scripts using the old routes need to be updated.

### Added

- Questions with several correct answers, survey questions without a right answer, and an explanation shown with the solution.
- Markdown with code highlighting and formulas in questions, options and explanations.
- A new editor with preview, reordering and duplicating of questions, image upload with progress, messages at the wrong field, and a warning before unsaved changes are lost.
- Copy, export, import and search of quizzes.

### Changed

- A quiz is loaded and saved as a whole, in one step. Saving keeps the order of the questions.
- If someone else saved in the meantime, nothing is overwritten: reload, or save as a copy.
- Images are rewritten as WebP, at most 2000 px wide.
- Another user's quiz is now reported as "not found".

### Fixed

- Questions could change their order after editing, and questions without text were silently dropped.
- Renaming an option lost the mark of the correct answer.
- Only the image of the first question was shown in a live quiz.
- The logout button of the admin area covered the bottom of long pages.

### Security

- Only real PNG, JPEG, WebP and GIF images are accepted, never SVG. Every upload is re-encoded, which removes hidden content and metadata such as GPS positions.
- Images in Markdown are not shown, so that no other server learns the address of a student.
- Uploads are limited to 10 MB each and 30 per 10 minutes. Unused images are deleted after a day.

## [0.6.0] - 2026-12-30

Chat and polls. Saved quiz results are still unfinished.

### Upgrading from 0.5.0

- Accounts and quizzes are kept. Open live rooms have to be created again; their chat and polls are not carried over.
- Reload every open page: the chat and poll events have changed.

### Added

- Replies to questions, one level deep, with a "Host" badge and the time of each message.
- The host can mark questions as answered or open them again, delete messages, block an author and unblock everyone, pause the chat, and limit replies to the host.
- A filter for unanswered questions, a "New messages" button, and a character counter for long messages.
- Polls can be closed, reopened and deleted, and the host chooses when results are visible: immediately, after voting (default) or after closing.

### Changed

- One vote per participant and poll, decided by the server.
- Poll results arrive bundled, at most every quarter of a second.
- The newest open poll is shown in full, the others are folded, and polls take at most 40 % of the screen.
- The chat keeps the newest 500 questions with 50 replies each; a room holds at most 20 polls.
- The chat only scrolls down if you are already at the end.

### Fixed

- Messages could get lost or come back when marking, deleting and writing happened at the same time.
- Someone who joins late sees the existing poll results.
- A few texts were English in the German interface.

### Security

- Poll results are only sent to those who may see them.
- A participant can vote once per poll, also by script or double click.

## [0.5.0] - 2026-12-30

The real-time core. Fair polls, chat moderation and saved quiz results are still unfinished.

### Upgrading from 0.4.0

- Open live rooms have to be created again; their chat, polls and running quiz are not carried over. Accounts and quizzes are kept.
- Reload every open page: the live connection speaks a new protocol.
- Scripts using `POST /api/rooms` now get `201`, and the room list no longer contains `status`.

### Added

- Rooms can be named, extended (to at most 7 days ahead) and closed. The dashboard shows the time left.
- The host sees how many people are in the room.
- A banner while reconnecting, and a message when a room has ended.
- Failed actions are explained, in German and English.
- "End quiz" after the last question, so the results can still be saved.
- A `shared/` package with the event schemas, types, error codes and limits used by both sides.

### Changed

- A reload or network change restores chat, poll results, the current quiz question, your own answer and a revealed solution. Typed text stays.
- Every socket event is answered with a result or an error code. Events were renamed to `room:*`, `chat:*`, `poll:*` and `quiz:*`.
- Room codes use only characters that are hard to confuse (no `0`, `1`, `i`, `l`, `o`).
- All data of a room now lasts as long as the room, instead of a running quiz ending after one hour.
- The super admin sees every room in the dashboard.

### Security

- Students are anonymous to everyone, including the host: messages no longer carry an identifier of their author.
- A signed per-room token identifies a participant; it cannot be forged or moved to another room.
- Every event is validated, checked for permission and rate limited. Messages over 16 KB close the connection.
- Wrong room codes and new participants are limited per address.
- Votes and answers are only counted for existing options.
- Live quiz answers are sent to the host only, not to other students.

## [0.4.0] - 2026-12-30

Logins and sessions. Anonymity, vote limits and live-room safety are still unfinished, so this is not ready for a public server yet.

### Upgrading from 0.3.0

- The database is migrated automatically. Accounts and quizzes are kept; make a backup first.
- Everyone has to log in again, and open live rooms have to be created again.
- Usernames are now lowercase. If two accounts differ only in upper and lower case, rename one before upgrading.
- Open the site under exactly the address in `PUBLIC_URL`, otherwise logging in and every other change is refused.

### Added

- Account page: change the password, or log out on every device.
- User roles (`superadmin`, `admin`, `user`) and one central permission check.
- The page you wanted opens after logging in.
- An error with "Try again" if the server cannot be reached, instead of endless loading.

### Changed

- Logins are stored on the server and travel in an `HttpOnly` cookie. They end after 14 days, or after 3 days without use.
- New passwords need at least 10 characters and at most 72 bytes.
- Rooms open in a new tab again.
- The super admin may host every room.
- Login and setup errors are returned as codes (`{ "error": { "code": ... } }`) and translated in the interface.
- The room list and quiz data use `ownerId` instead of `adminId` and `admin_id`.

### Removed

- JSON Web Tokens: no token is stored in the browser or returned by the API.

### Security

- Logging out, changing the password and deactivating an account end access at once, including open live connections.
- Changes and live connections from other websites are refused.
- Failed logins are limited per account and address, and slowed down for accounts attacked from many addresses.
- Unknown users and wrong passwords get the same answer in about the same time.
- Exporting a quiz, starting it and uploading media now require that the quiz is your own.

## [0.3.0] - 2026-12-30

Configuration and deployment. Login, anonymity and live-room safety are still unfinished, so this is not ready for a public server yet.

### Upgrading from 0.2.0

- Move your settings to `.env` in the repository root (see `.env.example`) and rename `JWT_SECRET` to `APP_SECRET`. `FRONTEND_URL` and `VITE_API_URL` are no longer used.
- Reset databases created with `db:push` once: they have no migration history.
- The production Compose file keeps data in named volumes, no longer in `./data`.
- For development, start `docker-compose.dev.yml`; `docker-compose.yml` is now the production setup.

### Added

- Validated configuration: unsafe or missing settings stop the start and name the setting.
- Database migrations, applied automatically at startup.
- Production setup with Caddy (automatic HTTPS) on one domain, health checks and persistent uploads.
- `/ready` endpoint and clean shutdown on `SIGTERM` and `SIGINT`.
- Instance name and optional legal notice and privacy links.
- CI job that builds the images and runs the end-to-end test against them, and a check for missing migrations.

### Changed

- The frontend uses relative URLs; Vite proxies the backend during development.
- `scripts/reset-dev.sh` asks before deleting and refuses to run in production.
- The backend image contains compiled code and production dependencies only and runs as an unprivileged user.
- Production logs are plain JSON.
- The README is now for users; the technical background moved to `docs/architecture.md`.

### Removed

- `db:push` and `db:migrate` scripts, and CORS support.

### Security

- No more default secrets.
- Only the web server publishes ports; Redis requires a password and never evicts data.
- First-time setup needs a token, is rate limited and cannot create two super admins.
- Content Security Policy and further security headers; uploaded files are sandboxed.
- Forwarded client addresses are trusted from the configured proxy only.

## [0.2.0] - 2026-12-30

This release is for local use and demos only. Do not put it on the internet yet: anonymity, vote limits, reconnect state and image upload are still incomplete.

### Added

- `pnpm check` (types, lint, backend tests) and `pnpm test:e2e` (a full session with a host and two students).
- Throwaway test database and Redis in `docker-compose.test.yml`.
- GitHub Actions workflow for checks, build, tests and a non-blocking dependency audit.

### Changed

- The server decides who hosts a room. Host controls no longer depend on the browser's login state.
- Opening a room from the dashboard now stays in the same tab.
- Vote counts are sent as numbers.
- Creating or importing a question with an unknown type returns status 400.
- Starting a quiz without questions returns an error.
- The project pins pnpm 12.14.0. Install script permissions and version overrides now live in `pnpm-workspace.yaml`.

### Fixed

- Students and hosts join the live room after connecting and after every reconnect.
- Invalid socket messages, including an event named `error`, no longer stop the server.
- Open-text answers are submitted as typed and are no longer marked "Correct" or "Incorrect".
- A normal admin can control quizzes in their own room, not only a super admin.
- Quiz percentages add up correctly.
- Answers sent while no quiz is active are rejected.
- TypeScript errors that broke the frontend build.

### Removed

- Unused `csv-parse` dependency, the stale `db:seed` script and committed `*.tsbuildinfo` files.

### Security

- Updated Fastify and its plugins, Socket.io, bcrypt, Drizzle ORM, Axios, React Router and Vite.
- Request logs no longer contain IP addresses or ports.
- Removed `minimumReleaseAge=0`, so pnpm's protection against freshly published packages is active again.

## [0.1.0]

Initial development version: chat, polls, quizzes, media upload and first-time setup.
