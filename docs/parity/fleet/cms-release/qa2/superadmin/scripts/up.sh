#!/bin/bash
# QA2 superadmin: starts the mail sink, the API and the web (queue slot held by webdev). PIDs in $Q/*.pid
. /private/tmp/claude-501/s/268579897983/scratchpad/qa2sa/env.sh
node $Q/smtp.mjs & echo $! > $Q/smtp.pid
node apps/api/dist/main.js > $Q/api.log 2>&1 & echo $! > $Q/api.pid
if [ "$1" != api ]; then $S/bin/webdev node apps/web/start.mjs > $Q/web.log 2>&1 & echo $! > $Q/web.pid; fi
for i in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:6120/health && break; sleep 1; done
[ "$1" = api ] || for i in $(seq 240); do curl -s -o /dev/null http://localhost:6220/login && break; sleep 1; done
curl -s http://127.0.0.1:6120/health; echo; curl -s -o /dev/null -w 'web %{http_code}\n' http://localhost:6220/login
