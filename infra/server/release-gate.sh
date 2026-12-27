#!/usr/bin/env bash
# 035/AC-005.1 (T-017): succeeds only for a commit of main that one provider verified with every gate
# (026/FR-006). It runs in a full checkout of main, with GH_TOKEN.
# Usage: release-gate.sh COMMIT
set -euo pipefail

commit="${1:-}"
fail() { echo "release-gate.sh: $1" >&2; exit 1; }

[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || fail "expected a full commit SHA"
git merge-base --is-ancestor "$commit" refs/remotes/origin/main 2>/dev/null || fail "$commit is not on main"
# A failure of the request ends the script here, so it never counts as a success.
provider="$(bun run --silent ci:gate "$commit")"
case "$provider" in
  actions | circleci) echo "$commit was verified by $provider" ;;
  *) fail "the gates of $commit did not all pass" ;;
esac
