#!/bin/sh
# Stand-in for Vercel Cron when running with Docker Compose: calls the cron routes
# on every quarter hour, the same schedule as vercel.json.
set -u

BASE_URL="${CRON_BASE_URL:-http://app:3000}"

call() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) GET $1"
  wget -q -T 120 -O - --header "Authorization: Bearer ${CRON_SECRET:-}" "${BASE_URL}$1" || echo "request failed"
  echo
}

echo "Calling ${BASE_URL} cron routes every 15 minutes"
while true; do
  sleep $((900 - $(date +%s) % 900))
  call /api/cron/reminders
done
