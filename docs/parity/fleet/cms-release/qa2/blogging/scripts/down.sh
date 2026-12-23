#!/bin/bash
# down.sh [web|api]: stop only the listeners on our two ports that run from our own worktree.
W=/Users/isk/ISK/www/PROJECTS/AI/WORK/WILLIAM/DESERVEFIRST/.claude/worktrees/qa-blogging
for pair in web:6221 api:6121; do n=${pair%:*}; port=${pair#*:}; [ "$1" ] && [ "$1" != $n ] && continue
  for p in $(lsof -tnP -iTCP:$port -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -q "$W" && kill $p; done; rm -f /private/tmp/claude-501/s/268579897983/scratchpad/qa2b/$n.pid
done; sleep 2; exit 0
