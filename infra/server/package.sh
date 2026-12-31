#!/usr/bin/env bash
# 035/FR-005 (T-017): builds the package of one release. The server builds nothing: it receives the
# source, the production dependencies, and the built site, app, and backoffice.
#
# Usage: package.sh SOURCE COMMIT OUTPUT
#   SOURCE   directory with the files of the commit, without changes
#   COMMIT   full SHA, written in the package and in its name
#   OUTPUT   directory of xnurse-COMMIT.tar.zst and xnurse-COMMIT.tar.zst.sha256
#
# Settings, all public, because they go to the browser: VITE_API_URL, VITE_SITE_URL, VITE_BASE,
# NEXT_PUBLIC_API_URL, NEXT_PUBLIC_APP_URL, and NEXT_PUBLIC_SITE_URL. VITE_GOOGLE_CLIENT_ID is optional:
# without it the app does not offer the Google sign-in.
#
# It runs on Linux, on the kind of machine of the server, because argon2 and Next bring native code.

set -euo pipefail
umask 022
export LC_ALL=C CI=1 NEXT_TELEMETRY_DISABLED=1

fail() { echo "package.sh: $1" >&2; exit "${2:-1}"; }

[ $# -eq 3 ] || fail "usage: package.sh SOURCE COMMIT OUTPUT" 2
source="$(cd "$1" && pwd -P)"
commit="$2"
mkdir -p "$3"
output="$(cd "$3" && pwd -P)"
[ "$(uname -s)" = Linux ] || fail "it runs on Linux only" 2
[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || fail "COMMIT must be a full SHA" 2
[ "$(bun --version)" = "$(cat "$source/.bun-version")" ] || fail "it needs the Bun of .bun-version" 2
for name in VITE_API_URL VITE_SITE_URL NEXT_PUBLIC_API_URL NEXT_PUBLIC_APP_URL NEXT_PUBLIC_SITE_URL; do
  [[ "${!name:-}" =~ ^https://[a-z0-9.-]+(/app)?$ ]] || fail "$name must be a public https address" 2
done
[ "${VITE_BASE:-}" = /app/ ] || fail "VITE_BASE must be /app/" 2

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
build="$work/build"
release="$work/$commit"
mkdir "$build" "$release"
# Tests, documents, and settings of the editors have no use on the server. `.circleci` stays: the
# catalog reads its list of inputs there (tools/lake).
tar -C "$source" --exclude=./.git --exclude=./.github --exclude=./.claude \
  --exclude=./.cursor --exclude=./.husky --exclude=./docs --exclude=./e2e --exclude=./specs \
  --exclude=node_modules --exclude='*.test.ts' --exclude='*.test.tsx' -cf "$work/source.tar" .
tar -C "$release" -xf "$work/source.tar"
tar -C "$build" -xf "$work/source.tar"
# Two packages with the same one make the same public pages, so the release keeps them (039, T-015). The
# build takes it as its id: pages that stay name scripts that the new package has too.
PAGES_FINGERPRINT="$(cd "$source" && bun tools/release/src/pages-fingerprint.ts "$release")" \
  || fail "the fingerprint of the pages was not made"
export PAGES_FINGERPRINT
echo "$PAGES_FINGERPRINT" > "$release/PAGES_FINGERPRINT"

# No script of a dependency runs. argon2 brings its native file, which is used below.
(cd "$build" && bun install --frozen-lockfile --ignore-scripts)
for app in site web backoffice-web; do (cd "$build" && bun run --filter "@x-nurse/$app" build); done
rm -rf "$build/apps/site/.next/cache"
mv "$build/apps/site/.next" "$release/apps/site/.next"
mv "$build/apps/web/dist" "$release/apps/web/dist"
mv "$build/apps/backoffice-web/dist" "$release/apps/backoffice-web/dist"
echo "$commit" > "$release/RELEASE"
# A build that ignored its settings would send the browsers to the machine of a developer.
grep -rqF "$VITE_API_URL" "$release/apps/web/dist" || fail "the app does not know its API"
grep -rqF "$NEXT_PUBLIC_API_URL" "$release/apps/site/.next/static" || fail "the site does not know its API"
grep -rqF "$NEXT_PUBLIC_APP_URL" "$release/apps/site/.next/static" || fail "the site does not know the app"

(cd "$source" && bun tools/release/src/package-scan.ts "$release") || fail "the package holds something that is not public"

(cd "$release" && bun install --frozen-lockfile --production --ignore-scripts)
(cd "$release/packages/adapters" \
  && bun -e 'const { default: argon2 } = await import("argon2"); if (!await argon2.verify(await argon2.hash("x"), "x")) process.exit(1);') \
  || fail "argon2 does not work"
# The gates run with the dependencies of development too, so only this finds one that production lacks.
(cd "$release/apps/api" && bun --no-env-file -e 'await import("./src/application.ts"); process.exit(0);') \
  || fail "the API does not load with the dependencies of production"

name="xnurse-$commit.tar.zst"
tar -C "$work" --sort=name --owner=0 --group=0 --numeric-owner --mtime="@${SOURCE_DATE_EPOCH:-0}" \
  -cf - "$commit" | zstd -q -T0 -10 -o "$output/$name"
(cd "$output" && sha256sum "$name" > "$name.sha256")
echo "package: $name, $(du -h "$output/$name" | cut -f 1)"
