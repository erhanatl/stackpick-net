#!/bin/bash
# Stackpick — install the scheduled jobs, or check the installed ones for drift.
#
# The three launchd agents are what actually run this site's automation, and
# they used to exist only in ~/Library/LaunchAgents: nothing in the repo, so a
# new Mac or a lost disk would have taken the whole schedule with it. The
# definitions now live in deploy/launchd/ and this script moves them into place.
#
#   ./scripts/install-launchd.sh          install (or reinstall) all three
#   ./scripts/install-launchd.sh --check  compare installed against the repo
#
# The plists carry absolute paths under /Users/erhan. On another machine or
# another checkout, edit them before installing.

set -uo pipefail
cd "$(dirname "$0")/.."

SRC="deploy/launchd"
DEST="$HOME/Library/LaunchAgents"
AGENTS=(net.stackpick.daily-update net.stackpick.weekly-discovery net.stackpick.biweekly-guide)

if [ "${1:-}" = "--check" ]; then
  drift=0
  for agent in "${AGENTS[@]}"; do
    if [ ! -f "$DEST/$agent.plist" ]; then
      echo "MISSING  $agent is not installed"
      drift=1
    elif ! diff -q "$SRC/$agent.plist" "$DEST/$agent.plist" >/dev/null; then
      echo "DRIFTED  $agent differs from deploy/launchd"
      diff -u "$SRC/$agent.plist" "$DEST/$agent.plist" | sed 's/^/         /'
      drift=1
    elif ! launchctl print "gui/$(id -u)/$agent" >/dev/null 2>&1; then
      echo "UNLOADED $agent is installed but not loaded"
      drift=1
    else
      echo "OK       $agent"
    fi
  done
  exit $drift
fi

mkdir -p "$DEST"
for agent in "${AGENTS[@]}"; do
  plutil -lint "$SRC/$agent.plist" >/dev/null || { echo "$agent: malformed plist, skipping"; continue; }
  cp "$SRC/$agent.plist" "$DEST/$agent.plist"
  # bootout first so a changed schedule takes effect; it fails harmlessly when
  # the agent was not loaded.
  launchctl bootout "gui/$(id -u)/$agent" 2>/dev/null
  if launchctl bootstrap "gui/$(id -u)" "$DEST/$agent.plist"; then
    echo "loaded   $agent"
  else
    echo "FAILED   $agent did not load"
  fi
done

echo
echo "Schedules:"
echo "  daily-update     every day 09:30"
echo "  weekly-discovery Wednesdays 10:30"
echo "  biweekly-guide   1st and 15th 11:30"
