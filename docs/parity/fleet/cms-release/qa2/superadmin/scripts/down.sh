#!/bin/bash
# QA2 superadmin: stops only what up.sh started.
Q=/private/tmp/claude-501/s/268579897983/scratchpad/qa2sa
for n in web api smtp; do [ -f $Q/$n.pid ] || continue; p=$(cat $Q/$n.pid); for c in $(pgrep -P $p); do for g in $(pgrep -P $c); do kill $g; done; kill $c; done 2>/dev/null; kill $p 2>/dev/null; rm -f $Q/$n.pid; done; sleep 1
lsof -nP -iTCP:6120 -iTCP:6220 -iTCP:6025 -sTCP:LISTEN
rm -rf $Q/prof-*; true
