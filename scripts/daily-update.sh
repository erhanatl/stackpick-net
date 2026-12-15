#!/bin/bash
# Stackpick — daily wrapper around update-check.sh
#
# Runs unattended from launchd, so it logs everything and refuses to start when
# the repo is in a state where an automated commit would be unsafe.
# Logs: logs/daily-update.log (kept to the last 2000 lines)

set -uo pipefail
cd "$(dirname "$0")/.."

LOG_DIR="logs"
LOG="$LOG_DIR/daily-update.log"
mkdir -p "$LOG_DIR"

say() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >>"$LOG"; }

say "=== run start ==="

# launchd starts with a bare environment and the CLI's interactive OAuth session
# is not available to it, so the long-lived token from `claude setup-token` is
# read from a 0600 file outside the repo — never from the working tree, so it
# cannot be committed by accident.
CRED_FILE="$HOME/.config/stackpick/credentials"
if [ -r "$CRED_FILE" ]; then
  # shellcheck source=/dev/null
  . "$CRED_FILE"
fi

# A token here is an override for unattended runs. When it is absent the CLI
# falls back to its own signed-in session, which works as long as launchd can
# reach the credential store — so an empty file is not a reason to refuse to
# run. Exporting an empty value would shadow that session, so only export a
# real one.
if [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then
  export CLAUDE_CODE_OAUTH_TOKEN
  say "using long-lived token from $CRED_FILE"
else
  unset CLAUDE_CODE_OAUTH_TOKEN 2>/dev/null || true
  say "no token file — relying on the CLI's own session"
fi

# The Mac may be asleep or off the network when launchd fires.
if ! curl -sf --max-time 10 -o /dev/null https://stackpick.net; then
  say "ABORT: no network (stackpick.net unreachable)"
  exit 0
fi

# update-check.sh only commits src/data/tools.json, but a mid-edit tools.json
# from a human session would get picked up. Leave it alone in that case.
if ! git diff --quiet -- src/data/tools.json; then
  say "ABORT: src/data/tools.json has uncommitted changes — skipping to avoid committing someone else's edit"
  exit 0
fi

BEFORE=$(git rev-parse HEAD)

say "running update-check.sh"
./scripts/update-check.sh >>"$LOG" 2>&1
STATUS=$?

AFTER=$(git rev-parse HEAD)

# A failure here is silent by nature — nobody is watching at 09:30. The first
# outage ran for 11 days before anyone noticed, so surface it instead.
STREAK_FILE="$LOG_DIR/.fail-streak"
notify() {
  osascript -e "display notification \"$1\" with title \"Stackpick daily update\"" >/dev/null 2>&1 || true
}

if [ $STATUS -ne 0 ] || [ "$BEFORE" = "$AFTER" ]; then
  STREAK=$(( $(cat "$STREAK_FILE" 2>/dev/null || echo 0) + 1 ))
  echo "$STREAK" >"$STREAK_FILE"
else
  STREAK=0
  rm -f "$STREAK_FILE"
fi

if [ $STATUS -ne 0 ]; then
  say "FAILED: update-check.sh exited $STATUS (consecutive: $STREAK)"
  notify "Failed $STREAK day(s) in a row — see logs/daily-update.log"
elif [ "$BEFORE" = "$AFTER" ]; then
  say "no commit created — nothing changed, or the run stopped early (consecutive: $STREAK)"
  # One quiet day is normal; several in a row means it is not really working.
  [ "$STREAK" -ge 3 ] && notify "No update committed for $STREAK days — see logs/daily-update.log"
else
  say "finished — committed $(git log --oneline -1 --format='%h %s')"
  # Committing is not publishing. Both past outages looked exactly like this
  # point in the script: commit made, push accepted, site unchanged for days.
  if ! ./scripts/check-deploy.sh "$(git rev-parse HEAD)" 900; then
    say "DEPLOY DID NOT LAND — see logs/deploy-check.log"
    notify "Commit pushed but the site did not update — check Cloudflare Pages"
  fi
fi

# Guide freshness. Tool data is re-verified on every run above; guides are
# written once and never revisited, which is how guides from March came to be
# quoting prices that had since moved. This only reports.
#
# The report is rewritten in full each run so it is always the current picture,
# and the notification fires only when the number of disagreeing price claims
# goes UP. Notifying on the stale count instead would mean a notification every
# single morning about the same 40 guides, which is the fastest way to teach
# someone to ignore it.
FRESH_LOG="$LOG_DIR/guide-freshness.log"
DRIFT_FILE="$LOG_DIR/.guide-drift-count"
if node scripts/check-guide-freshness.js >"$FRESH_LOG" 2>&1; then
  DRIFT_NOW=$(sed -n 's/^.*: \([0-9]*\) stale, \([0-9]*\) price.*$/\2/p' "$FRESH_LOG" | tail -1)
  DRIFT_NOW=${DRIFT_NOW:-0}
  DRIFT_WAS=$(cat "$DRIFT_FILE" 2>/dev/null || echo "$DRIFT_NOW")
  echo "$DRIFT_NOW" >"$DRIFT_FILE"
  say "guide freshness: $DRIFT_NOW price claim(s) disagree with tools.json (was $DRIFT_WAS)"
  if [ "$DRIFT_NOW" -gt "$DRIFT_WAS" ]; then
    notify "$((DRIFT_NOW - DRIFT_WAS)) new guide price claim(s) now wrong — see logs/guide-freshness.log"
  fi
else
  say "guide freshness check failed — see $FRESH_LOG"
fi

# Keep the log from growing without bound.
if [ "$(wc -l <"$LOG")" -gt 2000 ]; then
  tail -2000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

say "=== run end ==="
exit 0
