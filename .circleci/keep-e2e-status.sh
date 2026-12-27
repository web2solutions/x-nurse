#!/usr/bin/env bash
# 027/FR-010: keep the first browser failure. On CircleCI the job goes on, so that every suite
# writes the slice file that a rerun needs. Elsewhere the job stops here (026/FR-011).
set +e
"$@"
code=$?
file=${XNU_E2E_STATUS_FILE:-/tmp/xnu-e2e-status}
if [ ! -f "$file" ] || [ "$(cat "$file")" = "0" ]; then
  printf '%s\n' "$code" > "$file"
fi
[ "${CIRCLECI:-}" = true ] || exit "$code"
exit 0
