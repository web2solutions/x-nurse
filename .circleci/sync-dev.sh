#!/usr/bin/env bash
set +x
set -euo pipefail
: "${CIRCLE_SHA1:?Tested commit is required}"
test "${CIRCLE_BRANCH:-}" = main
[[ "$CIRCLE_SHA1" =~ ^[a-f0-9]{40}$ ]]
fingerprint='SHA256:p9JOfZpuBsxDHI/yFLPOwc1jPTWxLHxAn1FETDGe/FQ'
sync_private_key=${XNU_DEV_SYNC_SSH_KEY:?The restricted dev-sync context credential is missing}
export -n sync_private_key
unset XNU_DEV_SYNC_SSH_KEY
umask 077
key_dir=$(mktemp -d "${TMPDIR:-/tmp}/xnu-dev-sync.XXXXXX")
trap 'rm -rf -- "$key_dir"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
chmod 0700 "$key_dir"
key_file="$key_dir/key"
printf '%s\n' "$sync_private_key" > "$key_file"
unset sync_private_key
chmod 0600 "$key_file"
test "$(ssh-keygen -lf "$key_file" -E sha256 | awk '{print $2}')" = "$fingerprint"
export GIT_SSH_COMMAND="ssh -i '$key_file' -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes"
git remote set-url origin git@github.com:web2solutions/x-nurse.git
git fetch origin main dev
if [ "$(git rev-parse origin/main)" != "$CIRCLE_SHA1" ]; then
  echo 'A newer main commit exists; skipping the stale tested pipeline.'
  exit 0
fi
# XNU-202: dev ahead of main is a legal state (AGENTS.md section 5) — a pull request can
# land on dev between the promotion merge and this job. When the tested commit already
# sits in dev's history there is nothing to sync; only a dev that lacks it gets the
# fast-forward, and a dev that forked away still fails the ancestor check below.
if git merge-base --is-ancestor "$CIRCLE_SHA1" origin/dev; then
  echo 'dev already contains the tested commit (dev is ahead); nothing to sync.'
  exit 0
fi
# XNU-210: dev synced through merge pull requests carries the tested tree under its
# own merge commits, so neither ancestor relation holds even though there is nothing
# to push. Compare the trees: equal trees mean dev already serves main's content and
# only a real content divergence should fail the fast-forward guard below.
if git diff --quiet "$CIRCLE_SHA1" origin/dev; then
  echo 'dev carries the tested tree under its own sync merges; nothing to push.'
  exit 0
fi
git merge-base --is-ancestor origin/dev "$CIRCLE_SHA1"
git push origin "$CIRCLE_SHA1:refs/heads/dev"
git fetch origin main dev
test "$(git rev-parse origin/main)" = "$(git rev-parse origin/dev)"
