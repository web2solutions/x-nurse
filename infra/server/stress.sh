#!/usr/bin/env bash
# 035/AC-017.16 (T-042, decision 0065): the job of .github/workflows/stress.yml. It orders a stress test and
# follows it. The load is born inside the server: this job sends one small request each ten seconds, so
# GitHub has no traffic to refuse. No secret is stored: GitHub signs the identity of the job.
# Usage: stress.sh VISITORS SECONDS
set -euo pipefail

visitors="${1:?visitors}" seconds="${2:?seconds}"
[[ "$visitors $seconds" =~ ^[0-9]{1,3}\ [0-9]{1,2}$ ]] || { echo "stress.sh: invalid size" >&2; exit 2; }
panel="${STRESS_PANEL:-https://painel.x-coach.app}"
every="${STRESS_EVERY:-10}"
token="" token_at=-1000
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The identity ends in minutes, so a long test asks for another one. No token is in an argument or a log.
identify() {
  [ $((SECONDS - token_at)) -ge 180 ] || return 0
  token="$(curl --fail --silent --show-error --retry 3 --max-time 20 \
    --header @<(echo "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN") \
    "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=https://painel.x-coach.app" | jq -er .value)"
  token_at=$SECONDS
}

# ask [OPTION...]: the status goes to the output, and the answer to a file.
ask() {
  identify
  curl --silent --show-error --max-time 20 --output "$work/answer" --write-out '%{http_code}' \
    --header @<(echo "Authorization: Bearer $token") "$@" "$panel/carga"
}

status="$(ask --request POST --data "{\"visitors\":$visitors,\"seconds\":$seconds}")" || status=000
if [ "$status" != 202 ]; then
  echo "stress.sh: the server refused the order ($status): $(jq -r .message "$work/answer" 2>/dev/null || true)" >&2
  exit 1
fi
echo "the test started: follow it at $panel/#carga"

missed=0
while true; do
  sleep "$every"
  status="$(ask)" || status=000
  if [ "$status" = 200 ]; then
    missed=0
    jq -r '.load.steps[-1] // empty | "\(.visitors) visitors: \(.requests) requests, \(.slowMs | round) ms, \(.failed) failed"' "$work/answer"
    [ "$(jq -r .load.end "$work/answer")" = null ] || break
  else
    # The panel may be slow under the load that it follows. One minute without an answer ends the job.
    missed=$((missed + 1))
    [ "$missed" -lt 6 ] || { echo "stress.sh: the panel does not answer ($status)" >&2; exit 1; }
  fi
done

jq -r '
  "## Stress test: \({done: "every step held", limit: "the limit was found", stopped: "stopped by the owner",
    busy: "a release or a copy was running", broken: "interrupted"}[.load.end])", "",
  "| Visitors | Requests/s | Half (ms) | 95% (ms) | Failed | CPU | Memory | Held |", "| --- | --- | --- | --- | --- | --- | --- | --- |",
  (.load.steps[] | "| \(.visitors) | \(.requests / .seconds | round) | \(.halfMs | round) | \(.slowMs | round) | \(.failed) | \(.cpuPercent | round)% | \(.memoryPercent | round)% | \(if .held then "yes" else "no" end) |")
' "$work/answer" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
# Finding the limit is the purpose of the test. It fails when the test did not happen, or nothing was held.
jq -e '(.load.end | IN("done", "limit", "stopped")) and any(.load.steps[]; .held)' "$work/answer" > /dev/null
