#!/usr/bin/env bash
# 024/AC-012.1: publishing terms waits for the site's signed refresh confirmation.
# Capture the matching production server before any browser case can populate caches.
set -euo pipefail
[[ "$CIRCLE_WORKFLOW_ID" =~ ^[a-zA-Z0-9_-]+$ && "$CIRCLE_SHA1" =~ ^[a-f0-9]{40}$ ]] || exit 1
folder=tools/e2e/.legal-site
archive="$folder/$CIRCLE_WORKFLOW_ID-$CIRCLE_SHA1.tar"

require_build() {
  for file in BUILD_ID xnu-build-origins.json routes-manifest.json required-server-files.json; do
    test -s "apps/site/.next/$file"
  done
  test -d apps/site/.next/server
  test -d apps/site/.next/static
}

case "$CIRCLE_JOB" in
  e2e-main)
    [[ "$CIRCLE_NODE_TOTAL" = 4 && "$CIRCLE_NODE_INDEX" =~ ^[0-3]$ ]] || exit 1
    mkdir -p "$folder"
    if [ "$CIRCLE_NODE_INDEX" != 0 ]; then exit 0; fi
    require_build
    tar --exclude=.next/cache --exclude=.next/dev --exclude=.next/diagnostics --exclude=.next/trace \
      -cf "$archive" -C apps/site .next
    sha256sum "$archive" > "$archive.sha256"
    ;;
  e2e)
    test ! -e apps/site/.next
    test -s "$archive"
    test "$(sha256sum "$archive")" = "$(cat "$archive.sha256")"
    tar -xf "$archive" -C apps/site
    require_build
    test ! -e apps/site/.next/cache
    test ! -e apps/site/.next/dev
    # Playwright also verifies BUILD_ID and all four origins before starting the server.
    ;;
  *) exit 1 ;;
esac
