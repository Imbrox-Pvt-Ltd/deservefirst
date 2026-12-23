QA_DB=${QA_DB:-deservefirst_qa2_superadmin_up}; . /private/tmp/claude-501/s/268579897983/scratchpad/qa2sa/env.sh
STORAGE_ROOT=$Q/upfiles; DF_THEME_ROOT=$Q/upthemes; export STORAGE_ROOT DF_THEME_ROOT; mkdir -p $STORAGE_ROOT $DF_THEME_ROOT; echo "DB: ${DATABASE_URL##*/}"
