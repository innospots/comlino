#!/usr/bin/env sh
#
# Cross-environment service wrapper for a release package.
#
# Works with POSIX sh on macOS, Linux, WSL and Git Bash. Native Windows users
# can call `node scripts/service.mjs` directly.
#
# Usage:
#   ./scripts/service.sh start
#   ./scripts/service.sh status [--json]
#   ./scripts/service.sh restart
#   ./scripts/service.sh stop
#   ./scripts/service.sh logs [-f] [lines]
#   ./scripts/service.sh help

set -eu

SCRIPT_DIR=$(CDPATH= cd "$(dirname "$0")" && pwd -P)
ROOT=$(CDPATH= cd "$SCRIPT_DIR/.." && pwd -P)

cmd=${1:-status}
[ "$#" -gt 0 ] && shift

show_help() {
  cat <<'HELP'
Usage: ./scripts/service.sh <command>

Commands:
  start               start the service in the background
  stop                stop the service (SIGTERM, then SIGKILL)
  restart             stop and start
  status [--json]     process + /health/ready status; exit 1 when not healthy
  logs [-f] [lines]   print the last lines (default 100), optionally follow
  help                show this message

Environment:
  COMLINO_PROFILE     prod (default) or dev for a local SQLite run
  DB_*                production database connection
  .env                optional; loaded by the Node process
HELP
}

case "$cmd" in
  help|-h|--help)
    show_help
    exit 0
    ;;
esac

if ! command -v node >/dev/null 2>&1; then
  echo "node is required (>=22.11.0), but was not found in PATH" >&2
  exit 127
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "node >=22.11.0 is required; found $(node -v)" >&2
  exit 1
fi

if [ ! -f "$ROOT/release.json" ]; then
  echo "release.json not found in $ROOT; run this script from an unpacked release package" >&2
  exit 1
fi

realm() {
  node -e "process.stdout.write(require(process.argv[1]).realm)" "$ROOT/release.json"
}

case "$cmd" in
  start|stop|restart|status)
    exec node "$ROOT/scripts/service.mjs" "$cmd" "$@"
    ;;
  health)
    exec node "$ROOT/scripts/service.mjs" status "$@"
    ;;
  logs)
    follow=0
    lines=100
    for arg in "$@"; do
      case "$arg" in
        -f|--follow) follow=1 ;;
        *[!0-9]*) echo "invalid log line count: $arg" >&2; exit 2 ;;
        *) lines=$arg ;;
      esac
    done
    log_file="$ROOT/logs/$(realm).log"
    if [ ! -f "$log_file" ]; then
      echo "log file not found: $log_file" >&2
      exit 1
    fi
    if [ "$follow" -eq 1 ]; then
      exec tail -n "$lines" -f "$log_file"
    else
      exec tail -n "$lines" "$log_file"
    fi
    ;;
  *)
    echo "unknown command: $cmd" >&2
    show_help >&2
    exit 2
    ;;
esac
