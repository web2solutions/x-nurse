#!/usr/bin/env bash
# 039/AC-002.4 (T-015): `keep_pages` of release.sh, with the GNU tools and the jq of an Ubuntu. Needs
# Docker and an image of Ubuntu 24.04 that has jq. It removes what it creates.
# Usage: infra/server/test/kept-pages-drill.sh
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
docker run --rm -i --network none --user root --platform linux/amd64 \
  -v "$root/infra/server/release.sh:/source/release.sh:ro" cimg/base:2026.11-24.04 bash -s <<'SH'
set -euo pipefail
pages=/tmp/pages current=/tmp/current
as_site() { "$@"; }
eval "$(sed -n '/^keep_pages() {/,/^}/p' /source/release.sh)"
fail() { echo "FAILED: $1" >&2; exit 1; }

mkdir -p /tmp/former /tmp/new/apps/site/.next/static/chunks/app/'[slug]' "$pages/former/en" "$pages/new"
ln -s /tmp/former "$current"
echo same > /tmp/former/PAGES_FINGERPRINT
echo same > /tmp/new/PAGES_FINGERPRINT
echo script > '/tmp/new/apps/site/.next/static/chunks/app/[slug]/page-1.js'
echo '<script src="/_next/static/chunks/app/%5Bslug%5D/page-1.js"></script>' > "$pages/former/en/one.html"
echo '{"complete":true,"running":null,"lastFullAt":"2026-12-30","failures":[]}' > "$pages/former/.state.json"
echo '{}' > "$pages/former/.list.json"

keep_pages /tmp/new || fail "the pages of the same fingerprint are not kept"
[ "$pages/new/en/one.html" -ef "$pages/former/en/one.html" ] || fail "the page was copied, not linked"
[ "$(jq -c .lastFullAt "$pages/new/.state.json")" = null ] || fail "the kept pages do not wait for the catch-up"
grep -q 2026-12-30 "$pages/former/.state.json" || fail "the version in use lost its state"
echo "ok: the same fingerprint keeps the pages, by links, and they wait for the catch-up"

echo other > /tmp/new/PAGES_FINGERPRINT
if keep_pages /tmp/new; then fail "other pages are kept"; fi
echo same > /tmp/new/PAGES_FINGERPRINT
echo '{"complete":true,"running":{"reason":"all"},"failures":[]}' > "$pages/former/.state.json"
if keep_pages /tmp/new; then fail "pages of a run that did not end are kept"; fi
echo '{"complete":true,"running":null,"failures":[]}' > "$pages/former/.state.json"
rm '/tmp/new/apps/site/.next/static/chunks/app/[slug]/page-1.js'
if keep_pages /tmp/new; then fail "pages are kept without a script that they name"; fi
[ -z "$(ls -A "$pages/new")" ] || fail "pages that cannot be used stayed"
echo "ok: another fingerprint, a run in progress, or a missing script, makes every page again"
echo "kept pages drill: every check passed"
SH
