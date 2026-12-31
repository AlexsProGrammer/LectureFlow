#!/usr/bin/env bash
# Data, backup, fresh installation, restore, log in and open the quiz.
# Runs in its own Compose project, so real data is never touched. Needs ports 80 and 443.
set -euo pipefail
cd "$(dirname "$0")/.."

work=$(mktemp -d)
export COMPOSE_PROJECT_NAME=lectureflow-restore-test
export COMPOSE_ENV_FILES="$work/env"
export BACKUP_DIR="$work/backups" BACKUP_PASSPHRASE_FILE="$work/key"
cleanup() {
  docker compose down -v --remove-orphans > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

openssl rand -hex 32 > "$work/key"
{
  echo "PUBLIC_URL=http://localhost"
  echo "DOCKER_SUBNET=172.31.250.0/24"
  echo "SETUP_TOKEN=restore-test-token"
  for name in APP_SECRET POSTGRES_PASSWORD REDIS_PASSWORD; do echo "$name=$(openssl rand -hex 32)"; done
} > "$work/env"

api() { curl -fsS -H 'Origin: http://localhost' -b "$work/cookies" -c "$work/cookies" "$@"; }
json() { api -H 'Content-Type: application/json' "$@"; }
field() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[process.argv[1]]))' "$1"; }
login() { json -d '{"username":"restore","password":"restore-password"}' http://localhost/api/auth/login > /dev/null; }

docker compose up -d --build --wait
json -d '{"username":"restore","password":"restore-password","token":"restore-test-token"}' http://localhost/api/setup/init > /dev/null
login
echo 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' | base64 -d > "$work/image.png"
image=$(api -F "file=@$work/image.png;type=image/png" http://localhost/api/media)
media_id=$(field id <<< "$image")
media_url=$(field url <<< "$image")
quiz=$(json -d "{\"title\":\"Restore test\",\"questions\":[{\"type\":\"open_text\",\"content\":\"Still there?\",\"options\":[],\"correctOptionIds\":[],\"mediaId\":\"$media_id\"}]}" http://localhost/api/quizzes | field id)
api "http://localhost$media_url" > "$work/before.webp"

scripts/backup.sh
archive=$(find "$BACKUP_DIR/daily" -name '*.tar.gpg')

docker compose down -v
docker compose up -d --wait
scripts/restore.sh "$archive"

rm "$work/cookies"
login
api "http://localhost/api/quizzes/$quiz" | grep -q 'Still there?'
api "http://localhost$media_url" | cmp - "$work/before.webp"
if scripts/restore.sh "$archive"; then
  echo "A second restore into a used installation was not refused." >&2
  exit 1
fi
echo "Backup and restore work."
