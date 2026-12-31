#!/usr/bin/env bash
# Restores an archive of backup.sh into an empty installation.
#
#   scripts/restore.sh backups/daily/lectureflow-2026-01-31.tar.gpg
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

archive=${1:?usage: scripts/restore.sh <archive>}
archive_path=$(cd "$OLDPWD" && realpath -- "$archive")
passphrase=${BACKUP_PASSPHRASE_FILE:-backup.key}
[ -s "$passphrase" ] || { echo "No passphrase in $passphrase." >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Decrypt first: with a wrong passphrase nothing is touched.
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$passphrase" --decrypt "$archive_path" |
  tar -C "$work" -xf - db.dump uploads.tar

sql() { docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -qtA -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sql "$1"; }

docker compose up -d --wait postgres redis
accounts=0
[ "$(sql "SELECT to_regclass('public.users') IS NOT NULL")" = t ] && accounts=$(sql 'SELECT count(*) FROM users')
files=$(docker compose run --rm --no-deps -T app sh -c 'ls -A /app/backend/uploads | wc -l')
if [ "$accounts" != 0 ] || [ "$files" != 0 ]; then
  echo "Refusing: this installation is not empty ($accounts accounts, $files uploaded files)." >&2
  exit 1
fi

docker compose stop caddy app
sql 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
docker compose exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error --single-transaction' < "$work/db.dump"
# Logins that were ended since the backup must not come back.
sql 'DELETE FROM sessions'
docker compose run --rm --no-deps -T app tar -C /app/backend/uploads -xf - < "$work/uploads.tar"
# Applies the migrations that are newer than the backup.
docker compose up -d --wait

echo "Restored. Everybody has to log in again."
