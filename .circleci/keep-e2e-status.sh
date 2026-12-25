#!/usr/bin/env bash
# 027/FR-010: keep the first browser failure so later slice files can still be written.
set +e
"$@"
code=$?
file=${XNU_E2E_STATUS_FILE:-/tmp/xnu-e2e-status}
if [ ! -f "$file" ] || [ "$(cat "$file")" = "0" ]; then
  printf '%s\n' "$code" > "$file"
fi
exit 0
