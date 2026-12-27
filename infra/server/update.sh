#!/usr/bin/env bash
# 035/FR-005, AC-005.2: brings the newest promotion of main to the server. xnurse-update.timer calls it
# every minute. It does nothing until GitHub has published the package of that commit, which happens only
# after every gate passed. xnurse-release then checks, migrates, and changes the instances one by one:
# each leaves when its open requests have ended, so no connection is cut.
#
#   sudo xnurse-update          what the timer does
#   sudo xnurse-update now      the same at once, also when they are off or that version failed before
#   sudo xnurse-update off|on   stops, or starts again, the automatic releases
#
# A version that failed, or that the administrator left with `xnurse-release return`, is not tried again.
# `xnurse-release COMMIT` still accepts it. After it, the next promotion is taken as usual.
# What it found stays in update.json, which the panel shows, also while the releases are off.

set -euo pipefail
export LC_ALL=C

lib="$(cd "$(dirname "$(readlink -f "$0")")" && pwd -P)"
state=/var/lib/xnurse
refused="$state/refused"
repository=https://github.com/web2solutions/x-nurse
tries=3

[ "$(id -u)" -eq 0 ] || { echo "update.sh: run it with sudo" >&2; exit 2; }
now=""
case "${1:-}" in
  '') ;;
  now) now=yes ;;
  off) touch "$state/update-off"; echo "automatic releases: off"; exit ;;
  on) rm -f "$state/update-off"; echo "automatic releases: on"; exit ;;
  *) echo "usage: xnurse-update [now | off | on]" >&2; exit 2 ;;
esac
commit=""
# leave STATE CODE [TEXT]: keeps what was found, and ends. Only the administrator reads the text.
leave() {
  printf '{"at":%s,"commit":%s,"state":"%s"}\n' "$(date +%s%3N)" "${commit:+\"}${commit:-null}${commit:+\"}" "$1" > "$state/update.json.new"
  mv "$state/update.json.new" "$state/update.json"
  [ -z "$now" ] || [ -z "${3:-}" ] || { echo "update.sh: $3" >&2; logger -t xnurse-release -- "$3"; exit 1; }
  exit "$2"
}
waits_for_hour() { grep -q "\"$commit\",\"state\":\"hour\"" "$state/update.json" 2>/dev/null; }

commit="$(timeout 20 git ls-remote "$repository.git" refs/heads/main | cut -f 1 || true)"
[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || { commit=""; echo "update.sh: GitHub did not answer" >&2; leave unreachable 1; }
[ "$(basename "$(readlink -e /opt/xnurse/current || true)")" != "$commit" ] || leave current 0 "$commit is already in use"
# Before the first refusal there is no file, and then grep prints nothing.
failed="$(grep -cx "$commit" "$refused" 2>/dev/null || true)"
[ -n "$now" ] || [ "${failed:-0}" -lt "$tries" ] || leave refused 0
# The attestation is the last file that the workflow publishes, and the last one that is read here.
curl --fail --silent --location --head --max-time 20 --output /dev/null \
  "$repository/releases/download/package-$commit/xnurse-$commit.tar.zst.sigstore.json" || leave building 0 "GitHub has not published the package of $commit yet"
[ -n "$now" ] || [ ! -e "$state/update-off" ] || leave ready 0

# Another Bun stops the product for some seconds, so it waits for the quiet hour, 04:00 in Brasília.
arguments=("$commit")
if [ -n "$now" ] || [ "$(date -u +%H)" = 07 ]; then arguments+=(--stop); elif waits_for_hour; then leave hour 0; fi
code=0
"$lib/release.sh" "${arguments[@]}" || code=$?
case "$code" in
  0) leave current 0 ;;
  75) exit 0 ;; # another one is running
  76) leave hour 0 ;;
  1) echo "$commit" >> "$refused" ;; # nothing in use changed: a download may work the next time
  *) for ((i = 0; i < tries; i++)); do echo "$commit" >> "$refused"; done ;;
esac
leave failed "$code"
