#!/usr/bin/env bash
# 026/FR-004, FR-007. Write "circleci" or "actions" to a file. Without the credential the
# switch is off and CircleCI verifies the commit. Any error fails the job: no provider is
# assumed and no gate is published.
set +x
set -euo pipefail
output=${1:?output file is required}
if [ -z "${XNU_CI_PROVIDER_TOKEN:-}" ]; then
  echo 'The provider switch is off; CircleCI verifies this commit.'
  echo circleci > "$output"
  exit 0
fi
bash .circleci/bootstrap.sh
# shellcheck disable=SC1090 # bootstrap.sh wrote the verified toolchain paths here.
. "$BASH_ENV"
bun --no-env-file --preload ./tools/toolchain/runtime.cjs tools/ci-provider/src/cli.ts decide > "$output"
echo "Active provider: $(cat "$output")"
