#!/bin/bash
# Loads each route in headless Chrome and reports JS errors or tool render failures.
# Usage: test/smoke.sh [tool-id ...]   (no args: home + every registered tool)
cd "$(dirname "$0")/.."
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT=$(mktemp -d)
dump() { "$C" --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=4000 --dump-dom "file://$PWD/index.html#$1" 2>/dev/null; }
ids="$*"
if [ -z "$ids" ]; then
  ids=$(dump "" | grep -o 'class="card-link" href="#[a-z0-9-]*"' | sed 's/.*#//; s/"//')
  echo "home: $(echo $ids | wc -w | tr -d ' ') tools registered"
fi
fail=0
for id in "" $ids; do
  html=$(dump "$id")
  err=$(echo "$html" | grep -o 'data-js-error="[^"]*"' | head -1)
  terr=$(echo "$html" | grep -o 'class="tool-error">[^<]*' | head -1)
  if [ -n "$err$terr" ]; then echo "FAIL ${id:-home}: $err $terr"; fail=1; else echo "ok   ${id:-home}"; fi
done
exit $fail
