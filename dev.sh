#!/bin/bash
# Restart Anser with remote control and wait until it answers. For development.
A="$HOME/anser"
# Stops only the instance that this script started.
BIN="$(readlink -f "$A/src/gecko-b2g/obj-anser/dist/bin/b2g")"
OLD=$(cat "$A/run/b2g.pid" 2>/dev/null)
if [ -n "$OLD" ] && [ "$(readlink "/proc/$OLD/exe")" = "$BIN" ]; then
  kill "$OLD"
  for _ in $(seq 40); do [ -d "/proc/$OLD" ] || break; sleep 0.25; done
  [ -d "/proc/$OLD" ] && kill -9 "$OLD" && sleep 1
fi
rm -f "$A/run/b2g.pid"
if ss -ltn | grep -q 127.0.0.1:2828; then
  echo "port 2828 is still taken by another instance:"; ss -ltnp | grep 2828; exit 1
fi
[ "$1" = stop ] && exit
ANSER_DEV=1 ANSER_ARGS=--marionette setsid "$A/run.sh" > /dev/null 2>&1 < /dev/null &
for _ in $(seq 60); do
  sleep 1
  if ss -ltn | grep -q 127.0.0.1:2828; then
    # The instance that holds the port; helpers share its command line.
    ss -ltnp | sed -n 's/.*127.0.0.1:2828 .*pid=\([0-9]*\).*/\1/p' > "$A/run/b2g.pid"
    sleep "${WAIT:-8}"; echo "running, pid $(cat "$A/run/b2g.pid")"; exit
  fi
done
echo "did not start"; exit 1
