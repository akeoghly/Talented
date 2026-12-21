#!/usr/bin/env bash
# One environment's roll-out (deploy.yml): migrate, then the API, the website and
# the scheduled jobs, then check they answer. If the migration fails nothing new is
# deployed; if a smoke test fails the job fails and you roll back (RUNBOOK "Rolling back").
set -euo pipefail
: "${API_IMAGE:?}" "${WEB_IMAGE:?}" "${PROJECT:?}" "${REGION:?}" "${API_URL:?}" "${WEB_URL:?}"
gc() { gcloud --quiet --project "$PROJECT" "$@"; }

echo "::group::Migrate the database"
gc run jobs update migrate --region "$REGION" --image "$API_IMAGE"
gc run jobs execute migrate --region "$REGION" --wait
echo "::endgroup::"

echo "::group::Deploy"
gc run deploy api --region "$REGION" --image "$API_IMAGE"
gc run deploy web --region "$REGION" --image "$WEB_IMAGE"
gc run jobs update scheduled-jobs --region "$REGION" --image "$API_IMAGE"
echo "::endgroup::"

echo "::group::Smoke test"
curl -fsS --retry 5 --retry-delay 5 --retry-all-errors "$API_URL/health"
echo
code=$(curl -s -o /dev/null -w '%{http_code}' --retry 5 --retry-delay 5 --retry-all-errors "$WEB_URL/")
[ "$code" = 200 ] || { echo "Website answered $code"; exit 1; }
# Signed-out calls must be refused, not answered.
code=$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/me")
[ "$code" = 401 ] || { echo "/me without a token answered $code, expected 401"; exit 1; }
echo "::endgroup::"
