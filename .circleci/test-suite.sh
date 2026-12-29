#!/usr/bin/env bash
# 026/FR-001, 027/FR-002–006. Run one named suite of test-suites.yml.
# CircleCI always uses its test-suite runner, with no fallback (spec 027, section 10).
# Another provider has no such runner: it discovers the same files, deals them out to its
# workers in turn, and calls the same programs.
set -euo pipefail
suite=${1:?suite name is required}
if [ "$suite" = bun-coverage ]; then
  # A discovery or runner failure must never reuse another invocation's report.
  rm -f -- test-results/bun-coverage.xml
fi
program() { bun --no-env-file --preload ./tools/toolchain/runtime.cjs "$@"; }
failure_identity() {
  status=$?
  trap - EXIT
  if [ "$status" -ne 0 ] && [ "$suite" = bun-coverage ]; then
    program tools/tooling/src/junit-failures.ts test-results/bun-coverage.xml 2>/dev/null || true
  fi
  exit "$status"
}
if [ "${CIRCLECI:-}" = true ]; then
  if [ "$suite" = bun-coverage ]; then trap failure_identity EXIT; fi
  circleci testsuite run "$suite"
  exit
fi
index=${XNU_CI_NODE_INDEX:?worker index is required}
total=${XNU_CI_NODE_TOTAL:?worker count is required}
[[ "$index" =~ ^[0-9]+$ && "$total" =~ ^[1-9][0-9]*$ && "$index" -lt "$total" ]] || {
  echo 'Invalid test partition.' >&2
  exit 1
}
if [ "$suite" = bun-coverage ]; then trap failure_identity EXIT; fi
files=$(program tools/affected/src/smarter-discover.ts "$suite")
if [ "$suite" = bun-coverage ]; then
  # The coverage command splits the files itself, from the shared order (spec 024).
  # shellcheck disable=SC2086 # The discovered paths contain no spaces.
  program tools/affected/src/smarter-coverage.ts test-results/bun-coverage.xml $files
  exit
fi
# A repeated job gets the same share, so its receipt stays complete without a saved slice.
slice="tools/e2e/.e2e-slices/$suite-$index.txt"
mkdir -p "${slice%/*}"
printf '%s\n' "$files" | awk -v index_="$index" -v total="$total" '(NR - 1) % total == index_' > "$slice"
test -s "$slice"
# shellcheck disable=SC2046 # The discovered paths contain no spaces.
program tools/e2e/src/smarter-browser.ts "$suite" browser-junit $(cat "$slice")
