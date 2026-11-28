#!/bin/bash
# Stackpick — wrapper around guide-writer.sh
#
# Runs unattended from launchd on the 1st and 15th, so roughly every 15 days.
# Twice a month rather than weekly: a guide that has nothing to say is worse
# than no guide on a site recovering from a thin-content deindexing, and the
# subjects worth writing about do not appear faster than this.
#
# Logs: logs/biweekly-guide.log (kept to the last 2000 lines)

set -uo pipefail
cd "$(dirname "$0")/.."

LOG_DIR="logs"
LOG="$LOG_DIR/biweekly-guide.log"
STREAK_FILE="$LOG_DIR/.guide-fail-streak"
mkdir -p "$LOG_DIR"

say() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >>"$LOG"; }
notify() {
  osascript -e "display notification \"$1\" with title \"Stackpick guide\"" >/dev/null 2>&1 || true
}

say "=== run start ==="

CRED_FILE="$HOME/.config/stackpick/credentials"
if [ -r "$CRED_FILE" ]; then
  # shellcheck source=/dev/null
  . "$CRED_FILE"
fi
if [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then
  export CLAUDE_CODE_OAUTH_TOKEN
else
  unset CLAUDE_CODE_OAUTH_TOKEN 2>/dev/null || true
fi

if ! curl -sf --max-time 10 -o /dev/null https://stackpick.net; then
  say "ABORT: no network (stackpick.net unreachable)"
  exit 0
fi

# guide-writer.sh refuses a dirty guides.json itself, but catching it here keeps
# the reason in this log rather than only in the subprocess output.
if ! git diff --quiet -- src/data/guides.json; then
  say "ABORT: src/data/guides.json has uncommitted changes — skipping"
  exit 0
fi

BEFORE=$(git rev-parse HEAD)

say "running guide-writer.sh"
./scripts/guide-writer.sh >>"$LOG" 2>&1
STATUS=$?

AFTER=$(git rev-parse HEAD)

if [ $STATUS -ne 0 ] || [ "$BEFORE" = "$AFTER" ]; then
  STREAK=$(( $(cat "$STREAK_FILE" 2>/dev/null || echo 0) + 1 ))
  echo "$STREAK" >"$STREAK_FILE"
else
  STREAK=0
  rm -f "$STREAK_FILE"
fi

if [ $STATUS -ne 0 ]; then
  # guide-writer.sh reverts its own changes on a gate failure, so a non-zero
  # exit means nothing shipped.
  say "FAILED: guide-writer.sh exited $STATUS (consecutive: $STREAK)"
  notify "Guide run failed $STREAK time(s) running — see logs/biweekly-guide.log"
elif [ "$BEFORE" = "$AFTER" ]; then
  say "no commit created — no guide written (consecutive: $STREAK)"
  [ "$STREAK" -ge 2 ] && notify "No guide written for $STREAK runs — check the quality gate"
else
  say "finished — committed $(git log --oneline -1 --format='%h %s')"
  if ! ./scripts/check-deploy.sh "$(git rev-parse HEAD)" 900; then
    say "DEPLOY DID NOT LAND — see logs/deploy-check.log"
    notify "Guide pushed but the site did not update — check Cloudflare Pages"
  fi
fi

if [ "$(wc -l <"$LOG")" -gt 2000 ]; then
  tail -2000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

say "=== run end ==="
exit 0
