#!/usr/bin/env bash
# 010/AC-007.3. A push cannot restore a cache scoped to another non-default branch.
# Only scheduling metadata crosses runs. Timings.restore checks ancestry, lock,
# Bun revision and the exact measured inventory before Selection uses these data.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] && [ -n "${GH_TOKEN:-}" ] || exit 0
[ "${GITHUB_REF_NAME:-}" != dev ] || exit 0

cache="$HOME/.cache/xnu-bun-timings-v1"
umask 077
tmp=$(mktemp -d) || exit 0
trap 'rm -rf "$tmp"' EXIT
api() {
  if command -v timeout >/dev/null; then
    timeout 8 gh api "$1"
  else
    gh api "$1"
  fi
}
restore() {
  local base run sha artifact row
  base="repos/$GITHUB_REPOSITORY/actions"
  # After a promotion the newest run of dev measured nothing, because it reused a proof (026/FR-015).
  api "$base/workflows/ci.yml/runs?branch=dev&event=push&status=success&per_page=3" > "$tmp/runs" || return 1
  jq -c --arg repo "$GITHUB_REPOSITORY" '.workflow_runs[] | select(
    .head_repository.full_name == $repo and .event == "push" and .head_branch == "dev" and
    .conclusion == "success" and (.id | type == "number") and (.head_sha | test("^[0-9a-f]{40}$"))
  ) | {id, head_sha}' "$tmp/runs" > "$tmp/found" || return 1
  artifact=''
  while read -r row; do
    run=$(jq -r .id <<< "$row") || return 1
    sha=$(jq -r .head_sha <<< "$row") || return 1
    artifact=$(api "$base/runs/$run/artifacts?name=bun-timings-dev&per_page=100" |
      jq -er 'first(.artifacts[] | select(.name == "bun-timings-dev" and .expired == false
        and .size_in_bytes > 0 and .size_in_bytes <= 1100000) | .id | numbers)') && break
    artifact=''
  done < "$tmp/found"
  [ -n "$artifact" ] || return 1
  api "$base/artifacts/$artifact/zip" > "$tmp/history.zip" || return 1
  unzip -p "$tmp/history.zip" last.json | head -c 1048577 > "$tmp/data" || return 1
  [ "$(wc -c < "$tmp/data")" -le 1048576 ] || return 1
  jq -e --arg sha "$sha" '.revision == $sha' "$tmp/data" >/dev/null || return 1
  mkdir -p "$cache" && mv "$tmp/data" "$cache/last.json"
}
if restore 2>/dev/null; then
  echo 'Restored dev measurements for Bun scheduling.'
else
  echo 'No matching dev measurements. Keeping full discovery.'
fi
