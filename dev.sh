#!/bin/bash
# Restart Anser with remote control and wait until it answers. For development.
#   ./dev.sh         start it, or start it again, on port 2828 (a phone is on 2829)
#   ./dev.sh stop    end it
A="$HOME/anser"; PORT="${MARIONETTE_PORT:-2828}"; PID="$A/run/anser.pid"
# Stops only the instance that this script started.
BIN="$(readlink -f "$A/src/gecko-esr153/obj-anser/dist/bin/anser")"
OLD=$(cat "$PID" 2>/dev/null)
if [ -n "$OLD" ] && [ "$(readlink "/proc/$OLD/exe")" = "$BIN" ]; then
  kill "$OLD"
  for _ in $(seq 40); do [ -d "/proc/$OLD" ] || break; sleep 0.25; done
  [ -d "/proc/$OLD" ] && kill -9 "$OLD" && sleep 1
fi
rm -f "$PID"
if ss -ltn | grep -q "127.0.0.1:$PORT "; then
  echo "port $PORT is still taken by another instance:"; ss -ltnp | grep "$PORT"; exit 1
fi
[ "$1" = stop ] && exit
ANSER_DEV=1 MARIONETTE_PORT=$PORT ANSER_ARGS="--marionette -remote-allow-system-access" setsid "$A/run.sh" > /dev/null 2>&1 < /dev/null &
for _ in $(seq 60); do
  sleep 1
  if ss -ltn | grep -q "127.0.0.1:$PORT "; then
    # The instance that holds the port; helpers share its command line.
    ss -ltnp | sed -n 's/.*127.0.0.1:'$PORT' .*pid=\([0-9]*\).*/\1/p' > "$PID"
    sleep "${WAIT:-8}"; echo "running, pid $(cat "$PID")"; exit
  fi
done
echo "did not start"; exit 1
