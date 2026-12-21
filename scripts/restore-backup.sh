#!/usr/bin/env bash
# Restores a nightly backup (ROADMAP B12) into an EMPTY database. RUNBOOK step 11.
#
#   scripts/restore-backup.sh BACKUP TARGET_DATABASE_URL
#
# BACKUP is a local .dump.age file, or s3://talented-backups-production/<name>
# (downloaded with your own R2 read key: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
# and R2_ACCOUNT_ID in the environment). AGE_IDENTITY is the private key file,
# default ~/.config/talented/backup-key.txt. Nothing decrypted is written to disk.
#
# Restore into a new Neon branch or a local Postgres, check it, then point the API
# at it if you need to. The script refuses a database that already has tables.
set -euo pipefail
umask 077
[ $# -eq 2 ] || { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
backup="$1" target="$2"
identity="${AGE_IDENTITY:-$HOME/.config/talented/backup-key.txt}"
[ -r "$identity" ] || { echo "Can't read the age private key at $identity (set AGE_IDENTITY)."; exit 1; }
for tool in age pg_restore psql; do command -v "$tool" >/dev/null || { echo "Install $tool first."; exit 1; }; done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
start=$(date +%s)

if [[ "$backup" == s3://* ]]; then
  : "${R2_ACCOUNT_ID:?Set R2_ACCOUNT_ID (and AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY) to download from R2.}"
  AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED AWS_RESPONSE_CHECKSUM_VALIDATION=WHEN_REQUIRED \
    aws s3 cp "$backup" "$work/backup.dump.age" --endpoint-url "${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}" --only-show-errors
  backup="$work/backup.dump.age"
fi
[ -r "$backup" ] || { echo "Can't read $backup."; exit 1; }

tables=$(psql "$target" -XtAc "select count(*) from pg_tables where schemaname in ('public', 'drizzle')")
[ "$tables" = 0 ] || { echo "The target database already has $tables tables. Restore into an empty database."; exit 1; }

# The dump names the public schema, which every new database already has: restore everything else.
# Listing reads only the start of the archive, so age may stop early with SIGPIPE (141); that's expected.
{ age --decrypt --identity "$identity" "$backup" || [ $? -eq 141 ]; } | pg_restore --list | grep -v ' SCHEMA - public ' > "$work/contents.list"
grep -q ' TABLE ' "$work/contents.list" || { echo "Couldn't read the backup's contents (wrong key, or a damaged file?)."; exit 1; }
age --decrypt --identity "$identity" "$backup" | pg_restore --use-list "$work/contents.list" --no-owner --no-privileges --exit-on-error --single-transaction --dbname "$target"

echo "Restored in $(( $(date +%s) - start ))s. Rows in the main tables:"
psql "$target" -XtA -F ' ' -c "
  select 'users', count(*) from users union all
  select 'orgs', count(*) from orgs union all
  select 'castings', count(*) from castings union all
  select 'applications', count(*) from applications union all
  select 'messages', count(*) from messages union all
  select 'audit_log', count(*) from audit_log union all
  select 'migrations', count(*) from drizzle.__drizzle_migrations"
