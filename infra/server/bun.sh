#!/usr/bin/env bash
# 035/FR-006 (T-004, T-018): installs the Bun that a copy of the repository needs, beside the ones that are
# there, and changes nothing in use. setup.sh calls it for the first one, and a release for its own.
# Usage: bun.sh SOURCE   directory with .bun-version and infra/server/bun.sha256
set -euo pipefail
umask 022
export LC_ALL=C

fail() { echo "bun.sh: $1" >&2; exit "${2:-1}"; }

[ $# -eq 1 ] || fail "usage: bun.sh SOURCE" 2
version="$(tr -d '\r\n' < "$1/.bun-version")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "invalid .bun-version"
target="/opt/xnurse/bun/$version/bun"
if [ "$("$target" --version 2>/dev/null)" = "$version" ]; then exit 0; fi
case "$(uname -m)" in
  x86_64) name=bun-linux-x64 ;;
  aarch64) name=bun-linux-aarch64 ;;
  *) fail "no Bun for this machine" ;;
esac
sum="$(awk -v name="bun-v$version/$name.zip" '$2 == name { print $1 }' "$1/infra/server/bun.sha256")"
[ -n "$sum" ] || fail "infra/server/bun.sha256 has no checksum of Bun $version"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl --fail --silent --show-error --location --retry 3 --proto '=https' --max-time 300 \
  "https://github.com/oven-sh/bun/releases/download/bun-v$version/$name.zip" -o "$work/bun.zip"
echo "$sum  $work/bun.zip" | sha256sum --check --status || fail "the checksum of Bun does not match"
unzip -q "$work/bun.zip" -d "$work"
# It starts from its own directory, because /tmp may refuse programs.
install -D -m 755 -o root -g root "$work/$name/bun" "$target.new"
if [ "$("$target.new" --version)" != "$version" ]; then rm -f "$target.new"; fail "Bun does not start"; fi
mv "$target.new" "$target"
echo "$target"
