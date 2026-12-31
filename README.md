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

## Joining and presenting

Open the room on your laptop or phone: that is the **control view**. **Invite** shows the QR code, the link and the code, also as an image for slides. **Presenter view** opens a second window for the projector. It shows what you choose in the control view: how to join, the quiz, a poll, questions from the chat, or nothing. Solutions and counts appear there only after you reveal them, and open answers only one by one when you release them.

In the control view, space or the right arrow take the quiz one step further, and `B` blanks the projector.

Participants scan the code, type it on the start page (`k7m-pq2` works too) or open `your-domain/j/CODE`.

## Rooms

A room lasts 24 hours (`ROOM_TTL_HOURS`). On the dashboard you can name it, add time (up to 7 days ahead) or close it, which deletes its chat, polls and running quiz. The results of that quiz are saved first.

In the room, students ask questions in the chat, reply to each other and vote in polls. The host marks questions as answered, deletes messages, blocks authors or pauses the chat, and decides when poll results are visible.

Under **Features** in the room menu the host switches chat, polls, quiz and the panic buttons on and off, also in the middle of a lecture. The choice applies to your next rooms too.

The **panic buttons** ("Too fast", "I'm lost", …) show the host what share of the room pressed them in the last 3 minutes. Students see no numbers, and nobody does with fewer than 5 participants.

Students can **upvote** questions. With **approval** switched on, a message is seen only by its author and the host until it is approved.

By default students need no account. Their browser keeps a random identity per room, which nobody else gets to see.

With `ROOM_CREATION=guests`, anyone can create a room on the start page. Only that browser controls it, or whoever has the **host link**. Such rooms last 4 hours and have chat, polls and panic buttons; quizzes and saved results need an account.

## Accounts

By default only the first account and those a super admin creates under **Users** exist. There you also change roles, deactivate and delete accounts, and reset passwords: the reset produces a link that works once within 24 hours.

A forgotten super admin password is reset on the server:

```bash
docker compose exec app node dist/cli.js reset-password <username>
```

## Who may do what

| Action | Guest | `user` | `admin` | `superadmin` |
|---|---|---|---|---|
| Join a room | if `ROOM_JOIN=guests` | yes | yes | yes |
| Create a room | if `ROOM_CREATION=guests` | if `users` or `guests` | yes | yes |
| Host a room | with the host key | own | own | all |
| Create quizzes, upload images | no | if they may create rooms | yes | yes |
| See saved results | no | own | own | own |
| Manage users and invites | no | no | no | yes |

Two complete examples to copy into `.env`: [private](docs/examples/private.env) (only you have an account) and [university](docs/examples/university.env) (registration with a university address). Changing between them needs only `.env` and `docker compose up -d`.

## Quizzes

Create quizzes under **Quizzes** before the lecture, then start one in a room. A question has one correct answer, several, or none (survey). Other types are true or false, a number (with a tolerance; comma and point both work), a scale from 1 to 5 or 10, a word cloud and free text. Tags help to find a quiz again.

When starting, you can also run a **single question** of a quiz, or ask a **spontaneous question**, with a photo or screenshot, without saving a quiz.

Questions, options and explanations are Markdown: `` `inline code` ``, fenced code blocks with a language such as `java`, and formulas as `$a^2$` or `$$…$$`. Write a real dollar sign as `\$`. Images are uploaded with the question (PNG, JPEG, WebP or GIF, up to `MAX_UPLOAD_MB`, default 10); images linked in the text are not shown.

A quiz can be exported as a JSON file and imported again. Images are not part of that file.

### Running a quiz

For each question the host reveals the solution and then moves on. With a time limit, answers close when the countdown ends; the host can add time or stop it. Where several answers are correct, only the exact selection counts as correct. Open answers and words can be hidden before others see them; words and numbers reach the projector with the solution. The answer options can be mixed differently for every participant.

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
| `REDIS_MAXMEMORY` | no | Memory for live rooms, default `512mb`. From 85% on no new rooms are created |
| `DOCKER_SUBNET` | no | Internal network, default `172.30.0.0/24` |

### Access

All optional. The defaults are the strictest useful choice.

| Name | Default | Meaning |
|---|---|---|
| `REGISTRATION_MODE` | `closed` | Who may register: nobody (`closed`), holders of an invite link (`invite`), addresses of certain domains (`domain`) or anyone (`open`) |
| `ALLOWED_EMAIL_DOMAINS` | empty | Domains for `domain`, separated by commas; subdomains count only if listed |
| `ROOM_CREATION` | `admin` | Who may create rooms: admins (`admin`), every account (`users`) or everybody (`guests`) |
| `LOGIN_ENABLED` | `true` | `false` switches accounts off entirely and needs `ROOM_CREATION=guests` |
| `ROOM_JOIN` | `guests` | `users` lets only logged-in people join, one participant per account |
| `ROOM_TTL_HOURS` | `24` | How long a new room lasts, 1 to 168 |
| `MAX_ROOMS_PER_USER` | `20` | Open rooms one account may have |
| `MAX_PARTICIPANTS_PER_ROOM` | `200` | People in one room, the host not counted |
| `UPLOADS_ENABLED` | `true` | Whether images can be uploaded |
| `MAX_UPLOAD_MB` | `10` | Largest image, up to 100 |
| `SMTP_URL` | empty | Mail server for registration and "Forgot password"; required for `domain` |
| `MAIL_FROM` | empty | Sender of those mails; required with `SMTP_URL` |
| `REGISTRATION_LIMIT_PER_HOUR` | `5` | Registrations per address and hour; raise it where a campus shares one address |

With `open` and no `SMTP_URL`, no address is asked for, and only a super admin can reset a password. With `ROOM_JOIN=users`, people are anonymous to each other, but you as the operator could technically link answers to accounts while a room is open. Say so in your privacy policy, which must also cover the stored email addresses.

Wrong or unsafe values stop the start with a message naming the setting.

Changing `POSTGRES_PASSWORD` later does **not** change the password of an existing database. Change it inside Postgres too (`ALTER USER`).

## Update

```bash
scripts/backup.sh
git pull
docker compose up -d --build --wait
docker compose exec app node -e "fetch('http://127.0.0.1:3000/ready').then(r => r.text()).then(console.log)"
```

The last line prints `{"status":"ready"}`. Database migrations run automatically. A restart does not end running rooms, and clients come back by themselves.

**Coming from 0.12.0 or earlier**, run this once **before** `git pull`, or the running rooms are lost:

```bash
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli config set appendonly yes'
```

**The way back.** Migrations only go forward, so an older version needs the database from before the update. This deletes everything entered since that backup:

```bash
git checkout <previous version>
docker compose down
docker volume rm lectureflow_pgdata lectureflow_redisdata lectureflow_uploads   # deletes all data
docker compose up -d --build --wait
scripts/restore.sh backups/daily/lectureflow-<date>.tar.gpg
```

Scripts of this version are needed for the restore: copy `scripts/restore.sh` aside first if the older version has none.

## Backup and restore

A backup holds the database and the uploaded images, encrypted with a passphrase. It never contains `.env`, and no live rooms: they are short-lived.

```bash
openssl rand -hex 32 > backup.key    # once
scripts/backup.sh
```

Archives go to `backups/` (`BACKUP_DIR`): 7 daily and 4 weekly copies. None is kept longer than `RESULT_RETENTION_DAYS`. A result deleted from the server can live on in an archive for up to 4 weeks; say so in your privacy policy.

**Every day**, with `crontab -e` as a user who may run Docker:

```cron
30 3 * * * cd /path/to/LectureFlow && scripts/backup.sh >> backups.log 2>&1
```

**Copy the archives off the server**, for example with `rsync -a backups/ user@other-host:lectureflow-backups/`. Keep `.env` and `backup.key` separately and safely, such as in a password manager. Without the key the archives are worthless.

**Restore** into a new, empty installation:

1. Clone the repository and check out the version the backup was made with, or a newer one.
2. Put back `.env` and `backup.key`.
3. `docker compose up -d --build --wait`
4. `scripts/restore.sh /path/to/lectureflow-<date>.tar.gpg`

It refuses an installation that already has accounts or images. Afterwards everybody logs in again. `scripts/test-restore.sh` checks the whole cycle in a throwaway installation (needs ports 80 and 443).

## Monitoring

`/metrics` offers numbers for Prometheus inside the Docker network only: connections, rooms, events, errors, processing times, failed saves, memory and disk. No metric and no log line contains an address, a participant, a text or a room code.

```bash
docker compose -f docker-compose.yml -f docker-compose.monitoring.yml up -d --wait
```

This starts Prometheus on `127.0.0.1:9090` with the alerts of [monitoring/alerts.yml](monitoring/alerts.yml): app not ready, a failed save, disk or Redis above 80%. It shows them on its **Alerts** page only. To be notified, add an Alertmanager.

## Load test

```bash
LOADTEST_USER=name LOADTEST_PASSWORD=secret pnpm test:load \
  --url https://your-domain --allow your-domain --scenario quiz --participants 600
```

Scenarios: `join`, `poll`, `quiz`, `chat`, `lecture`, `reconnect` and `restart`. `pnpm test:load --help` lists the options. It refuses to run unless `--allow` names the host again. Run it from another machine than the server, and on the server `scripts/sample-stats.sh > stats.csv`.

The server needs `MAX_PARTICIPANTS_PER_ROOM` at least as high, and allows 1000 new participants per address in 10 minutes. It really creates a room, and quiz scenarios leave saved results behind. Measured numbers are in [docs/performance.md](docs/performance.md).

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
pnpm test:load:quick  # a quiz with 100 simulated participants
```

`scripts/reset-dev.sh` empties the development data. After changing `backend/src/db/schema.ts`, run `pnpm db:generate` and commit the migration.

The tests start their own Postgres and Redis on ports 55432 and 56379 and never touch development data. Changes are listed in [CHANGELOG.md](CHANGELOG.md), the technical background is in [docs/architecture.md](docs/architecture.md).
