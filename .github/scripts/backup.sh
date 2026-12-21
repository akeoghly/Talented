#!/usr/bin/env bash
# Nightly database backup (ROADMAP B12), run by .github/workflows/backup.yml.
#
# 1. Reads backup-env from Secret Manager: a read-only database URL and a
#    write-only key for the backup bucket (infra/modules/environment/backup.tf).
# 2. pg_dump streams straight into age, so no unencrypted copy touches the disk.
# 3. Uploads the encrypted file to R2. A bucket lock keeps it for 14 days;
#    a lifecycle rule deletes it after 30.
#
# Inputs: PROJECT, AGE_RECIPIENT (your age public key). For local tests,
# BACKUP_ENV_FILE replaces the Secret Manager read and R2_ENDPOINT the R2 address.
set -euo pipefail
umask 077
: "${AGE_RECIPIENT:?Set AGE_RECIPIENT to the age public key (age1...).}"
[[ "$AGE_RECIPIENT" =~ ^age1[0-9a-z]{58}$ ]] || { echo "AGE_RECIPIENT isn't an age public key."; exit 1; }

work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/backup.XXXXXX")
trap 'rm -rf "$work"' EXIT

envfile="${BACKUP_ENV_FILE:-}"
if [ -z "$envfile" ]; then
  : "${PROJECT:?}"
  envfile="$work/backup.env"
  gcloud secrets versions access latest --secret backup-env --project "$PROJECT" > "$envfile"
fi

# Read KEY="value" lines without running them as shell code.
while IFS= read -r line || [ -n "$line" ]; do
  [[ "$line" =~ ^([A-Z0-9_]+)=\"(.*)\"$ ]] || continue
  key="${BASH_REMATCH[1]}" val="${BASH_REMATCH[2]}"
  case "$key" in
    BACKUP_DATABASE_URL|R2_ACCOUNT_ID|R2_BUCKET|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY) ;;
    *) continue ;;
  esac
  [ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$val"
  printf -v "$key" '%s' "$val"
done < "$envfile"
: "${BACKUP_DATABASE_URL:?}" "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}" "${R2_ACCESS_KEY_ID:?}" "${R2_SECRET_ACCESS_KEY:?}"

name="talented-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
out="$work/$name"
start=$(date +%s)
pg_dump --format=custom --compress=6 --no-owner --no-privileges --schema=public --schema=drizzle \
  --dbname "$BACKUP_DATABASE_URL" | age --encrypt --recipient "$AGE_RECIPIENT" --output "$out"
size=$(stat -c %s "$out")
[ "$size" -gt 1024 ] || { echo "The backup is only $size bytes; something went wrong."; exit 1; }

AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" AWS_DEFAULT_REGION=auto \
AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED AWS_RESPONSE_CHECKSUM_VALIDATION=WHEN_REQUIRED \
  aws s3 cp "$out" "s3://$R2_BUCKET/$name" --endpoint-url "${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}" --only-show-errors

echo "Uploaded $name ($((size / 1024)) KiB, $(( $(date +%s) - start ))s)."
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "Backup \`$name\`: $((size / 1024)) KiB, encrypted to your age key." >> "$GITHUB_STEP_SUMMARY"
exit 0
