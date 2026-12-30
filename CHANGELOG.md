# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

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
