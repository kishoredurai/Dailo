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

echo "Calling ${BASE_URL} cron routes: reminders every 15 minutes, backups at 02:00 UTC"
while true; do
  sleep $((900 - $(date +%s) % 900))
  tick=$(date -u +%H:%M)
  call /api/cron/reminders
  if [ "$tick" = "02:00" ]; then call /api/cron/backup; fi
done
