#!/usr/bin/env bash
set -euo pipefail
: "${CIRCLE_SHA1:?Tested commit is required}"
test "${CIRCLE_BRANCH:-}" = main
[[ "$CIRCLE_SHA1" =~ ^[a-f0-9]{40}$ ]]
fingerprint='SHA256:p9JOfZpuBsxDHI/yFLPOwc1jPTWxLHxAn1FETDGe/FQ'
key_file="$HOME/.ssh/id_rsa_4733e6a7180d80a42b26e7ceff3ad804"
if [ ! -f "$key_file" ]; then
  echo 'The dedicated dev-sync write key is missing.' >&2
  exit 1
fi
test "$(ssh-keygen -lf "$key_file" -E sha256 | awk '{print $2}')" = "$fingerprint"
export GIT_SSH_COMMAND="ssh -i '$key_file' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes"
git remote set-url origin git@github.com:web2solutions/x-nurse.git
git fetch origin main dev
if [ "$(git rev-parse origin/main)" != "$CIRCLE_SHA1" ]; then
  echo 'A newer main commit exists; skipping the stale tested pipeline.'
  exit 0
fi
git merge-base --is-ancestor origin/dev "$CIRCLE_SHA1"
git push origin "$CIRCLE_SHA1:refs/heads/dev"
git fetch origin main dev
test "$(git rev-parse origin/main)" = "$(git rev-parse origin/dev)"
