#!/usr/bin/env bash
# Database and uploaded images in one encrypted archive. `.env` is not part of it.
#
#   BACKUP_PASSPHRASE_FILE  file with the passphrase (default: backup.key)
#   BACKUP_DIR              where the archives go (default: backups)
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

passphrase=${BACKUP_PASSPHRASE_FILE:-backup.key}
target=${BACKUP_DIR:-backups}
[ -s "$passphrase" ] || { echo "No passphrase in $passphrase. Create one: openssl rand -hex 32 > backup.key" >&2; exit 1; }
mkdir -p "$target/daily" "$target/weekly"

work=$(mktemp -d "$target/.work.XXXXXX")
trap 'rm -rf "$work"' EXIT

# The database first: an image that arrives in between is extra, never missing.
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$work/db.dump"
docker compose run --rm --no-deps -T app tar -C /app/backend/uploads -cf - . > "$work/uploads.tar"
retention=$(docker compose run --rm --no-deps -T app sh -c 'echo "${RESULT_RETENTION_DAYS:-365}"')

daily="$target/daily/lectureflow-$(date +%F).tar.gpg"
tar -C "$work" -cf - db.dump uploads.tar |
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$passphrase" \
    --symmetric --cipher-algo AES256 --output "$work/archive"
mv "$work/archive" "$daily"

# The first backup of a week is also its weekly copy.
weekly="$target/weekly/lectureflow-$(date +%G-W%V).tar.gpg"
[ -e "$weekly" ] || cp "$daily" "$weekly"

# The names sort by date: keep the newest 7 and 4.
prune() { find "$1" -name 'lectureflow-*.tar.gpg' | sort -r | tail -n +"$(($2 + 1))" | xargs -r rm --; }
prune "$target/daily" 7
prune "$target/weekly" 4
# Saved results can hold personal data: no archive outlives their storage time.
find "$target/daily" "$target/weekly" -name 'lectureflow-*.tar.gpg' -mtime +"$retention" -delete

echo "Backup written to $daily"
