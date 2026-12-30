# LectureFlow
Audience Response System for university lectures: chat, quizzes and polls. Students take part anonymously, everything runs on your own server.

## Quick start

You need Docker with Compose, a server with ports 80 and 443 open, and a domain pointing to it.

```bash
cp .env.example .env
openssl rand -hex 32                        # run once per secret, paste into .env
docker compose up -d --build --wait
```

In `.env`, set `PUBLIC_URL` to `https://your-domain`, and fill `APP_SECRET`, `POSTGRES_PASSWORD` and `REDIS_PASSWORD`. Caddy gets the HTTPS certificate by itself.

Then create the first account at `https://your-domain/admin/setup`. It asks for a setup token: either `SETUP_TOKEN` from your `.env`, or, if that is empty, the one printed by `docker compose logs app`.

Logins end after 14 days, or after 3 days without use. You can change your password and log out everywhere under **Account**. The site only accepts changes when opened under exactly the address in `PUBLIC_URL`.

**Try it on your own machine:** use `PUBLIC_URL=http://localhost` and open exactly that address. Plain HTTP works for `localhost` only.

## Rooms

A room lasts 24 hours. On the dashboard you can name it, add time (up to 7 days ahead) or close it, which deletes its chat, polls and running quiz. The results of that quiz are saved first.

In the room, students ask questions in the chat, reply to each other and vote in polls. The host marks questions as answered, deletes messages, blocks authors or pauses the chat, and decides when poll results are visible.

Students need no account. Their browser keeps a random identity per room, which nobody else gets to see.

## Quizzes

Create quizzes under **Quizzes** before the lecture, then start one in a room. A question has one correct answer, several, or none (survey), or asks for free text.

Questions, options and explanations are Markdown: `` `inline code` ``, fenced code blocks with a language such as `java`, and formulas as `$a^2$` or `$$…$$`. Write a real dollar sign as `\$`. Images are uploaded with the question (PNG, JPEG, WebP or GIF, up to 10 MB); images linked in the text are not shown.

A quiz can be exported as a JSON file and imported again. Images are not part of that file.

### Running a quiz

For each question the host reveals the solution and then moves on. With a time limit, answers close when the countdown ends; the host can add time or stop it. Where several answers are correct, only the exact selection counts as correct. Open answers can be hidden before others see them.

## Results

Results are saved after the last question, when the quiz is ended and when the room closes. They are listed under **Results** with a CSV export. Only distributions and open answer texts are stored, never who gave which answer.

Open answers can contain personal data. Saved results are therefore deleted after `RESULT_RETENTION_DAYS` (default 365). State this period in your privacy policy.

If the database is unreachable, the room keeps the data and offers to try again. That works only until the room expires.

## Settings

| Name | Required | Meaning |
|---|---|---|
| `PUBLIC_URL` | yes | Address users open, without path or trailing slash |
| `APP_SECRET` | yes | At least 32 characters |
| `POSTGRES_PASSWORD` | yes | Use hex, it ends up inside a URL |
| `REDIS_PASSWORD` | yes | Use hex |
| `POSTGRES_USER`, `POSTGRES_DB` | no | Default `lectureflow` |
| `SETUP_TOKEN` | no | Token for the first account |
| `INSTANCE_NAME` | no | Name shown in the UI |
| `IMPRINT_URL`, `PRIVACY_URL` | no | Links to your legal pages. You provide the texts |
| `RESULT_RETENTION_DAYS` | no | Saved results are deleted after this many days, default 365 |
| `DOCKER_SUBNET` | no | Internal network, default `172.30.0.0/24` |

Wrong or unsafe values stop the start with a message naming the setting.

Changing `POSTGRES_PASSWORD` later does **not** change the password of an existing database. Change it inside Postgres too (`ALTER USER`).

## Update

```bash
git pull
docker compose up -d --build --wait
```

Database migrations run automatically. Make a backup first.

## Backup

Back up `.env`, the database and the uploaded files:

```bash
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > backup.sql
docker compose cp app:/app/backend/uploads ./backup-uploads
```

Live rooms are kept in Redis and are not part of a backup.

## Development

Needs Node 22 or newer, pnpm and Docker. In `.env`, use the "Local development" block at the end of `.env.example`.

```bash
pnpm install
pnpm --filter @lectureflow/e2e exec playwright install chromium   # once
docker compose -f docker-compose.dev.yml up -d                    # Postgres and Redis
pnpm dev              # backend
pnpm dev:frontend     # http://localhost:5173
pnpm check            # types, lint and backend tests
pnpm test:e2e         # a full session in a real browser
```

`scripts/reset-dev.sh` empties the development data. After changing `backend/src/db/schema.ts`, run `pnpm db:generate` and commit the migration.

The tests start their own Postgres and Redis on ports 55432 and 56379 and never touch development data. Changes are listed in [CHANGELOG.md](CHANGELOG.md), the technical background is in [docs/architecture.md](docs/architecture.md).
