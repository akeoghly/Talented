#!/usr/bin/env bash
# Load test (ROADMAP C4): the real API image against a throwaway database, both limited
# to the sizes we pay nothing for (Cloud Run 1 CPU and 512 MB; Neon 0.25 CPU and 1 GB),
# through PgBouncer like Neon's pooler. Everything runs on this machine and is removed.
#   docker build -f apps/api/Dockerfile -t talented-api . && scripts/load/run.sh [people, default 500]
set -euo pipefail
cd "$(dirname "$0")/../.."
people="${1:-500}" image="${IMAGE:-talented-api}" tmp=scripts/load/.tmp
cleanup() { docker rm -f load-api load-bouncer load-pg >/dev/null 2>&1 || true; rm -rf "$tmp"; }
cleanup; trap cleanup EXIT
mkdir -p "$tmp"
docker run -d --name load-pg --network host --memory 1g -e POSTGRES_PASSWORD=load -e POSTGRES_DB=load \
  postgres:17-alpine -p 54331 -c listen_addresses=127.0.0.1 >/dev/null
until docker exec load-pg pg_isready -q -h 127.0.0.1 -p 54331; do sleep 1; done
echo "Filling the database"
DATABASE_URL=postgres://postgres:load@127.0.0.1:54331/load pnpm --silent --filter @talented/api exec \
  node --import tsx src/test/loadPrep.ts "$PWD/scripts/load/seed.sql" "$PWD/$tmp/tokens.json"
docker update --cpus 0.25 load-pg >/dev/null # Limited only once it's full: filling isn't what we measure.
docker run -d --name load-bouncer --network host -e DATABASE_URL=postgres://postgres:load@127.0.0.1:54331/load \
  -e LISTEN_ADDR=127.0.0.1 -e LISTEN_PORT=6432 -e AUTH_TYPE=scram-sha-256 -e POOL_MODE=transaction -e MAX_PREPARED_STATEMENTS=1000 \
  edoburu/pgbouncer:latest >/dev/null
docker run -d --name load-api --network host --cpus 1 --memory 512m -e APP_ENV=local -e DEV_LOGIN=0 -e PORT=4200 -e TRUST_PROXY=1 \
  -e DATABASE_URL=postgres://postgres:load@127.0.0.1:6432/load "$image" >/dev/null
until curl -sf http://127.0.0.1:4200/health >/dev/null; do sleep 1; done
docker run --rm --network host --user "$(id -u)" -v "$PWD/scripts/load:/load:ro" -e USERS="$people" grafana/k6:latest run -q /load/load.js
