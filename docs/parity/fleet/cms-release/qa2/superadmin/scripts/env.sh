# QA2 superadmin: production settings on this machine, mail to our own SMTP sink. DB name may be overridden with QA_DB.
W=/Users/isk/ISK/www/PROJECTS/AI/WORK/WILLIAM/DESERVEFIRST/.claude/worktrees/qa-superadmin
S=/private/tmp/claude-501/s/268579897983/scratchpad; Q=$S/qa2sa
cd $W; set -a; . ./.env
DATABASE_URL=mysql://root:root@127.0.0.1:3306/${QA_DB:-deservefirst_qa2_superadmin}
NODE_ENV=production; SESSION_SECRET=${QA_SESSION_SECRET:?set a long random value}
unset MAIL_TRANSPORT; SMTP_HOST=127.0.0.1; SMTP_PORT=6025; SMTP_TLS=none
MAIL_FROM_EMAIL=no-reply@example.com; TRUSTED_PROXIES=127.0.0.1; DF_CSP_ENFORCE=true
DF_TEST_DB_CONNECTIONS=4; DF_RENDER_THREADS=2
STORAGE_ROOT=$Q/files; DF_THEME_ROOT=$Q/themes; STORAGE_SPOOL_DIR=$Q/spool
set +a; mkdir -p $Q/files $Q/themes $Q/spool
P="node tools/platform-cli/bin/platform.mjs"; p(){ node tools/platform-cli/bin/platform.mjs "$@"; }
