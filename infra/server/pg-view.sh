#!/usr/bin/env bash
# 040/FR-008 (T-003, decision 0068): brings pg-view, the tool of the Data screen, and prints its directory.
# Its author publishes only an image, so the layers are taken out of it and no container program is
# installed. The checksums below choose the version: nothing else can arrive under its name.
# Usage: pg-view.sh TARGET-DIRECTORY
set -euo pipefail
umask 022

image=lcurrol/pg-view
case "$(uname -m)" in
  x86_64) manifest=06e121a2c0a8c12fb4b77f9454a82cd31192f3c2e34f71dc072ee100f3f3d7c8 ;;
  aarch64 | arm64) manifest=57f9577f1d1c2810bcba09fc8770d5aada19443d808f6264f0d8f07c6d6fa0b4 ;;
  *) echo "pg-view.sh: no version for this machine" >&2; exit 1 ;;
esac
target="$1/${manifest:0:12}"
if [ -e "$target/complete" ]; then echo "$target"; exit; fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
get() { curl --fail --silent --show-error --location --retry 3 --proto '=https' --max-time 300 "$@"; }
sum() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1; }
token="$(get "https://auth.docker.io/token?service=registry.docker.io&scope=repository:$image:pull" | jq -er .token)"
ask() { # ask KIND CHECKSUM FILE
  get -H "Authorization: Bearer $token" -H 'Accept: application/vnd.oci.image.manifest.v1+json' \
    "https://registry-1.docker.io/v2/$image/$1/sha256:$2" -o "$3"
  [ "$(sum "$3")" = "$2" ] || { echo "pg-view.sh: the checksum of $2 does not match" >&2; exit 1; }
}
ask manifests "$manifest" "$work/manifest"
mkdir "$work/root"
while read -r layer; do
  ask blobs "$layer" "$work/layer"
  tar -C "$work/root" --no-same-owner --no-same-permissions -xzf "$work/layer"
  # A layer erases a file of the former ones by this name.
  while IFS= read -r gone; do
    name="${gone##*/.wh.}"
    rm -rf "${gone%/*}/${name:?}" "$gone"
  done < <(find "$work/root" -name '.wh.*')
done < <(jq -r '.layers[].digest | sub("sha256:"; "")' "$work/manifest")
ask blobs "$(jq -r '.config.digest | sub("sha256:"; "")' "$work/manifest")" "$work/config"
jq .config "$work/config" > "$work/root/image.json"
mkdir -p "$1"
rm -rf "$target"
cp -R "$work/root" "$target"
touch "$target/complete"
echo "$target"
