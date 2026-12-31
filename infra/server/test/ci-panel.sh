#!/usr/bin/env bash
# 040/T-028,T-025: required real panel/nginx laboratory; never a deployment.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
cd "$root"
mkdir -p panel-reports
rm -f panel-reports/result.json
unset DRILL_KEEP
unset PANEL_SHOTS
# 026/FR-013: a branch proves what the panel does. dev and main also prove load and performance, before
# production. A run that does not know its branch proves everything.
. .circleci/provider.sh
case "${XNU_CI_BRANCH:-dev}" in
  dev | main) export PANEL_MODE=complete ;;
  *) export PANEL_MODE=functional ;;
esac
bun test ./infra/server/panel/client/shell/sources.test.tsx 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/source-state.log
bash infra/server/test/request-path-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/request-path.log
bash infra/server/test/delegation-path-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/delegation-path.log
bash infra/server/test/panel-limits-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/panel-limits.log
bash infra/server/test/panel-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/panel.log
bash infra/server/test/panel-mail-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/panel-mail.log
# The complete mode counts only with the results that the functional one does not have.
if [ "$PANEL_MODE" = complete ]; then
  for proof in 'the job orders the load, follows it' 'one million requests in' 'five live pages; agent CPU' 'a page open for 1[0-9] minutes'; do
    grep -q "^ok: .*$proof" panel-reports/panel.log || { echo "FAILED: no proof of: $proof" >&2; exit 1; }
  done
fi
bun -e 'const sha=Bun.spawnSync(["git","rev-parse","HEAD"]).stdout.toString().trim(); if(!/^[a-f0-9]{40}$/.test(sha)) throw Error("Missing tested SHA"); await Bun.write("panel-reports/result.json",JSON.stringify({sha,mode:process.env.PANEL_MODE,passed:["source-state","request-path","delegation-path","panel-limits","panel","panel-mail"],externalProviderProof:false,productRuntimeProof:false})+"\n")'
test -s panel-reports/result.json
