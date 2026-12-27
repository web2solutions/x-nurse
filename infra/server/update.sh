#!/usr/bin/env bash
# 035/FR-005, AC-005.2: brings the newest promotion of main to the server. xnurse-update.timer calls it
# every minute. It does nothing until GitHub has published the package of that commit, which happens only
# after every gate passed. xnurse-release then checks, migrates, and changes the instances one by one:
# each leaves when its open requests have ended, so no connection is cut.
#
#   sudo xnurse-update          what the timer does
#   sudo xnurse-update off|on   stops, or starts again, the automatic releases
#
# A version that failed, or that the administrator left with `xnurse-release return`, is not tried again.
# `xnurse-release COMMIT` still accepts it. After it, the next promotion is taken as usual.

set -euo pipefail
export LC_ALL=C

lib="$(cd "$(dirname "$(readlink -f "$0")")" && pwd -P)"
state=/var/lib/xnurse
refused="$state/refused"
repository=https://github.com/web2solutions/x-nurse
tries=3

[ "$(id -u)" -eq 0 ] || { echo "update.sh: run it with sudo" >&2; exit 2; }
case "${1:-}" in
  '') ;;
  off) touch "$state/update-off"; echo "automatic releases: off"; exit ;;
  on) rm -f "$state/update-off"; echo "automatic releases: on"; exit ;;
  *) echo "usage: xnurse-update [off | on]" >&2; exit 2 ;;
esac
[ ! -e "$state/update-off" ] || exit 0

commit="$(timeout 20 git ls-remote "$repository.git" refs/heads/main | cut -f 1)"
[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || { echo "update.sh: GitHub did not answer" >&2; exit 1; }
[ "$(basename "$(readlink -e /opt/xnurse/current || true)")" != "$commit" ] || exit 0
[ "$(grep -cx "$commit" "$refused" 2>/dev/null || true)" -lt "$tries" ] || exit 0
# The attestation is the last file that the workflow publishes, and the last one that is read here.
curl --fail --silent --location --head --max-time 20 --output /dev/null \
  "$repository/releases/download/package-$commit/xnurse-$commit.tar.zst.sigstore.json" || exit 0

# Another Bun stops the product for some seconds, so it waits for the quiet hour, 04:00 in Brasília.
arguments=("$commit")
if [ "$(date -u +%H)" = 07 ]; then arguments+=(--stop); fi
code=0
"$lib/release.sh" "${arguments[@]}" || code=$?
case "$code" in
  0 | 75 | 76) exit 0 ;; # done, another one is running, or it waits for the quiet hour
  1) echo "$commit" >> "$refused" ;; # nothing in use changed: a download may work the next time
  *) for ((i = 0; i < tries; i++)); do echo "$commit" >> "$refused"; done ;;
esac
exit "$code"
