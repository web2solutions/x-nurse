#!/usr/bin/env bash
# 026/FR-009, FR-010. Put one image on the branch readme-status and nothing anywhere else.
# The commit is built without a checkout, so the working tree and its branch never change.
set -euo pipefail
image=${1:?image file is required}
branch=readme-status
grep -q '^<svg ' "$image" || { echo 'readme:publish: not an SVG image.' >&2; exit 1; }
blob=$(git hash-object -w --no-filters "$image")
tree=$(printf '100644 blob %s\tlinear-status.svg\n' "$blob" | git mktree)
parent=$(git ls-remote origin "refs/heads/$branch" | cut -f1)
parents=()
if [ -n "$parent" ]; then
  git fetch --quiet --depth=1 origin "$parent"
  parents=(-p "$parent")
fi
export GIT_AUTHOR_NAME=x-nurse-readme GIT_AUTHOR_EMAIL=readme@x-nurse.local
export GIT_COMMITTER_NAME=x-nurse-readme GIT_COMMITTER_EMAIL=readme@x-nurse.local
# The marker keeps both providers from verifying a branch that holds no code.
commit=$(git commit-tree "$tree" ${parents[@]+"${parents[@]}"} \
  -m "docs(readme): refresh the task board [skip ci]")
# No force: a concurrent refresh wins, and this job reports it.
git push origin "$commit:refs/heads/$branch"
