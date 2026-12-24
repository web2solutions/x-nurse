#!/usr/bin/env bash
# 024/FR-002, 026/FR-001. Write this worker's share of the main browser suite to a file.
# CircleCI balances files by recorded timings. Another provider deals them out in turn.
set -euo pipefail
output=${1:?output file is required}
index=${XNU_CI_NODE_INDEX:?worker index is required}
total=${XNU_CI_NODE_TOTAL:?worker count is required}
[[ "$index" =~ ^[0-9]+$ && "$total" =~ ^[1-9][0-9]*$ && "$index" -lt "$total" ]] || {
  echo 'Invalid browser partition.' >&2
  exit 1
}
split() {
  if [ "${CIRCLECI:-}" = true ]; then
    circleci tests split --split-by=timings --timings-type=filename
  else
    awk -v index_="$index" -v total="$total" '(NR - 1) % total == index_'
  fi
}
# JUnit uses repository paths. Playwright --test-list is relative to its testDir.
printf '%s\n' e2e/*.spec.ts | grep -vxF 'e2e/legal-acceptance.spec.ts' | LC_ALL=C sort \
  | split | sed -n 's|^e2e/||p' > "$output"
test -s "$output"
