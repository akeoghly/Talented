#!/usr/bin/env bash
# Scans a built app (APK, AAB, IPA or a zipped native project) with MobSF, on this machine only.
#   scripts/mobsf-scan.sh path/to/app.apk [folder for the reports]
# Needs Docker, curl and jq. Prints the score and findings; on GitHub also as annotations.
# It reports and never blocks: findings are judged in docs/SECURITY.md §2.
set -euo pipefail

file=${1:?Usage: scripts/mobsf-scan.sh path/to/app.apk [report folder]}
out=${2:-mobsf-report}
image=opensecurity/mobile-security-framework-mobsf@sha256:03343c048aa9991b264ecb6ebe702ef3fece00f17a080001e4371639947cc1c0
port=${MOBSF_PORT:-8008}
key=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
name=mobsf-$key

[ -f "$file" ] || { echo "No such file: $file" >&2; exit 1; }
mkdir -p "$out"
docker run -d --rm --name "$name" -p "127.0.0.1:$port:8000" -e MOBSF_API_KEY="$key" "$image" > /dev/null
trap 'docker stop "$name" > /dev/null 2>&1 || true' EXIT

api() { curl -sS --fail --noproxy '*' -H "Authorization: $key" "$@"; }
base=http://127.0.0.1:$port/api/v1
for _ in $(seq 60); do
  # Any HTTP answer means it's up; an unknown scan is a 4xx.
  if [ "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' -H "Authorization: $key" "$base/scans" || true)" = 200 ]; then break; fi
  sleep 2
done

hash=$(api -F "file=@$file" "$base/upload" | jq -er .hash)
api --data-urlencode "hash=$hash" "$base/scan" > /dev/null
api --data-urlencode "hash=$hash" "$base/report_json" > "$out/report.json"
api --data-urlencode "hash=$hash" "$base/scorecard" > "$out/scorecard.json"
api --data-urlencode "hash=$hash" "$base/download_pdf" > "$out/report.pdf" || rm -f "$out/report.pdf"

{
  echo "### MobSF: $(basename "$file")"
  echo
  jq -r '"Score \(.security_score)/100, \(.high | length) high, \(.warning | length) warnings"' "$out/scorecard.json"
  echo
  jq -r '(.high[] | "- **High** \(.title)"), (.warning[] | "- Warning \(.title)")' "$out/scorecard.json"
} | tee "$out/summary.md"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  cat "$out/summary.md" >> "$GITHUB_STEP_SUMMARY"
  jq -r '"::notice title=MobSF score::\(.security_score)/100", (.high[] | "::warning title=MobSF high::\(.title | gsub("[\r\n]+"; " "))")' "$out/scorecard.json"
fi
