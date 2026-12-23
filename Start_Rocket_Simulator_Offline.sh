#!/bin/sh
set -eu
cd "$(dirname "$0")"

PY=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then
    if "$cand" -c 'import sys; raise SystemExit(0 if sys.version_info[0] >= 3 else 1)' >/dev/null 2>&1; then
      PY="$cand"
      break
    fi
  fi
done

if [ -z "$PY" ]; then
  echo "Python 3 was not found." >&2
  echo "Install Python 3 and run this script again." >&2
  exit 1
fi

if [ ! -f "offline_server.py" ]; then
  echo "offline_server.py is missing from this folder." >&2
  exit 1
fi

echo "Starting Rocket Simulator on 127.0.0.1."
echo "Keep this terminal open. Press Ctrl+C to stop the server."
exec "$PY" offline_server.py --port 0 --bind 127.0.0.1 --open
