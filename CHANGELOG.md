# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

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
