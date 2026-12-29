#!/usr/bin/env bash
# 040/T-028,T-025: required real panel/nginx laboratory; never a deployment.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
cd "$root"
mkdir -p panel-reports
rm -f panel-reports/result.json
unset DRILL_KEEP
unset PANEL_SHOTS
bun test ./infra/server/panel/client/components/UI/source-state.test.tsx 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/source-state.log
bash infra/server/test/request-path-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/request-path.log
bash infra/server/test/delegation-path-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/delegation-path.log
bash infra/server/test/panel-limits-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/panel-limits.log
bash infra/server/test/panel-drill.sh 2>&1 | bun infra/server/test/redact-drill.ts panel-reports/panel.log
bun -e 'const sha=Bun.spawnSync(["git","rev-parse","HEAD"]).stdout.toString().trim(); if(!/^[a-f0-9]{40}$/.test(sha)) throw Error("Missing tested SHA"); await Bun.write("panel-reports/result.json",JSON.stringify({sha,passed:["source-state","request-path","delegation-path","panel-limits","panel"],externalProviderProof:false,productRuntimeProof:false})+"\n")'
test -s panel-reports/result.json
