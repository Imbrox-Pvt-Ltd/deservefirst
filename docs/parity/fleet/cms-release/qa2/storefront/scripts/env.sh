export W=$(git rev-parse --show-toplevel)
export Q=${Q:?a scratch folder}
cd $W; set -a; . ./.env; set +a
export NODE_ENV=development DF_TEST_DB_CONNECTIONS=4 DF_RENDER_THREADS=2 DF_CSP_ENFORCE=true
P() { cd $W; node tools/platform-cli/bin/platform.mjs "$@"; }
sq() { mysql -h127.0.0.1 -uroot -proot deservefirst_qa2_storefront "$@"; }
api_up() { nohup node apps/api/dist/main.js > $Q/api.log 2>&1 & echo $! > $Q/api.pid; for i in {1..60}; do curl -s -o /dev/null 127.0.0.1:6122/health && break; sleep .5; done; curl -s 127.0.0.1:6122/health | head -c 300; echo; }
api_down() { kill $(cat $Q/api.pid); rm -f $Q/api.pid; }
export DF_THEME_ROOT=$Q/themes STORAGE_ROOT=$Q/files
export TMPDIR=$Q/tmp
export TRUSTED_PROXIES=127.0.0.1
