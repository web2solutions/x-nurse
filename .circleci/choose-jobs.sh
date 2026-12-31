#!/usr/bin/env bash
# 026/FR-016, decision 0087. Write which browser jobs the branch needs. Any doubt, and any
# error, leaves every job in.
set +x
set -euo pipefail
decision=${1:?decision file is required}
output=${2:?output file is required}
printf 'product=true\npanel=true\n' > "$output"
[ "$(cat "$decision")" = circleci ] || exit 0

# The branches are chained with && because set -e does not apply inside a condition.
choose() {
  bash .circleci/bootstrap.sh \
    && . "$BASH_ENV" \
    && git fetch --quiet origin dev \
    && bun --no-env-file tools/affected/src/scope.ts > "$output.chosen"
}
if choose; then
  mv "$output.chosen" "$output"
  cat "$output"
else
  echo 'The browser jobs could not be chosen; every job runs.' >&2
fi
