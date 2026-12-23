#!/bin/bash
# up.sh: start our API and web server, record pids. down.sh stops them.
. /private/tmp/claude-501/s/268579897983/scratchpad/qa2b/env.sh
if ! curl -s -o /dev/null http://127.0.0.1:6121/; then
  (cd apps/api && nohup node --env-file=dev.env --env-file=../../.env dist/main.js >> $Q/api.log 2>&1 & echo $! > $Q/api.pid)
fi
if [ "$1" != api ] && ! curl -s -o /dev/null http://localhost:6221/login; then
  (cd apps/web && NODE_ENV=production nohup $S/bin/webdev node start.mjs >> $Q/web.log 2>&1 & echo $! > $Q/web.pid)
fi
for i in $(seq 90); do curl -s -o /dev/null http://127.0.0.1:6121/ && { [ "$1" = api ] || curl -s -o /dev/null http://localhost:6221/login; } && { echo up; exit 0; }; sleep 1; done
echo NOT UP; tail -20 $Q/api.log $Q/web.log
