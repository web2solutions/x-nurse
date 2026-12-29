#!/usr/bin/env bash
# 024/FR-013. Bun can dump an entire React tree on a failed DOM assertion.
# Print test locations and counts only. The caller uses pipefail for Bun's exit status.
set -euo pipefail
LC_ALL=C awk '
  {
    gsub(/\033\[[0-9;?]*[A-Za-z]/, "")
  }
  /^(apps|tools|packages)\/[a-zA-Z0-9_.\/-]+\.test\.tsx?:$/ {
    file=$0
    print file
    fflush()
    next
  }
  # Bun repeats failures after discovery. That summary has no current file.
  /^[[:space:]]*[0-9]+ tests? failed:$/ { summary=1; next }
  /^JUnit failure: (apps|tools|packages)\/[a-zA-Z0-9_.\/-]+\.test\.tsx? [a-f0-9]{64} (failed|error)( line=[1-9][0-9]{0,8})?( column=[1-9][0-9]{0,8})?$/ { print; fflush(); next }
  /^(error: )?(Expected current coverage workflow|Unexpected coverage partition|Invalid coverage order|Only verification runs a test shard|Missing shard timing measurements|Expected JUnit output path|No unit test atoms|Incomplete coverage shard identity|No test atoms for suite)/ { print; fflush(); next }
  /^\(fail\)/ {
    if (!summary) { print file, "failed"; fflush() }
    next
  }
  /^ *at / && match($0, /(apps|tools|packages)\/[a-zA-Z0-9_.\/-]+\.tsx?:[0-9]+:[0-9]+/) {
    where=substr($0,RSTART,RLENGTH)
    if (!seen[where]++) print where
    next
  }
  /^ *[0-9]+ (pass|fail|skip|todo|expect\(\) calls)$/ ||
  /^Ran [0-9]+ tests? across [0-9]+ files?\. \[[0-9.sm]+\]$/ ||
  /^Bun coverage (prioritizing [0-9]+ files within worker chunks|using normal full discovery and order)\.$/ { print }
'
