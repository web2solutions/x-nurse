#!/usr/bin/env bash
# 035/FR-018, decision 0088 (T-048): signs the package of a commit of main and publishes it as a
# release. It runs in the only job that has the key and the token, and it installs no dependency.
#
# Usage: release-publish.sh DIRECTORY   the package and its checksum, from package.sh
# Settings: CIRCLE_SHA1 and CIRCLE_BRANCH, which CircleCI sets (the XNU_CI_ names give way to a
# variable of the project settings, which needs no access to the context), and from the context XNU_RELEASE_SIGNING_KEY (private
# ed25519 key) and XNU_RELEASE_TOKEN (contents: write; commit statuses and actions: read).
set +x
set -euo pipefail

fail() { echo "release-publish.sh: $1" >&2; exit 1; }

directory=${1:?directory of the package is required}
commit=${CIRCLE_SHA1:?Tested commit is required}
[ "${CIRCLE_BRANCH:-}" = main ] || fail "only main publishes a package"
[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || fail "expected a full commit SHA"
signing_key=${XNU_RELEASE_SIGNING_KEY:?The signing key of the context is missing}
token=${XNU_RELEASE_TOKEN:?The token of the context is missing}
export -n signing_key token
unset XNU_RELEASE_SIGNING_KEY XNU_RELEASE_TOKEN
# One line of these characters, so that it cannot add another setting to the curl config.
[[ "$token" =~ ^[A-Za-z0-9_]{20,255}$ ]] || fail "XNU_RELEASE_TOKEN is not a token"

package="xnurse-$commit.tar.zst"
[ "$(cd "$directory" && echo *)" = "$package $package.sha256" ] \
  || fail "$directory must hold only the package and its checksum"
(cd "$directory" && sha256sum --check --strict "$package.sha256" > /dev/null) || fail "the package changed"

GH_TOKEN="$token" bash infra/server/release-gate.sh "$commit"

umask 077
work=$(mktemp -d "${TMPDIR:-/tmp}/xnu-release.XXXXXX")
draft=
cleanup() {
  # A draft that did not get its three files is removed; a published release has no draft left.
  [ -z "$draft" ] || api DELETE "$releases/$draft" > /dev/null || true
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf 'header = "authorization: Bearer %s"\n' "$token" > "$work/github.curl"
releases=https://api.github.com/repos/web2solutions/x-nurse/releases
uploads=https://uploads.github.com/repos/web2solutions/x-nurse/releases

# api METHOD URL [curl arguments]: prints the status, and leaves the answer in $work/answer.
api() {
  local method=$1 url=$2
  shift 2
  curl --silent --show-error --proto '=https' --config "$work/github.curl" \
    --header 'Accept: application/vnd.github+json' --request "$method" \
    --output "$work/answer" --write-out '%{http_code}' "$@" "$url"
}

status=$(api GET "$releases/tags/package-$commit")
case "$status" in
  404) ;;
  200)
    jq --exit-status --arg package "$package" \
      '[.assets[].name] as $names | [$package, $package + ".sha256", $package + ".sig"] - $names == []' \
      "$work/answer" > /dev/null || fail "package-$commit exists without its three files; a person must look"
    echo "package-$commit is already published"
    exit 0
    ;;
  *) fail "GitHub answered $status for package-$commit" ;;
esac

# The tag does not find a draft. One that a stopped run left would stay beside the new release.
status=$(api GET "$releases?per_page=100")
[ "$status" = 200 ] || fail "GitHub answered $status for the list of releases"
stale=$(jq --raw-output --arg tag "package-$commit" '.[] | select(.draft and .tag_name == $tag) | .id' "$work/answer")
for id in $stale; do
  status=$(api DELETE "$releases/$id")
  [ "$status" = 204 ] || fail "GitHub answered $status when it removed the old draft $id"
done

printf '%s\n' "$signing_key" > "$work/signing-key"
unset signing_key
ssh-keygen -q -Y sign -f "$work/signing-key" -n xnurse-package < "$directory/$package" > "$work/$package.sig"
rm -f -- "$work/signing-key"

sum=$(cut -d ' ' -f 1 "$directory/$package.sha256")
body=$(jq --null-input --arg commit "$commit" --arg short "${commit:0:12}" --arg sum "$sum" \
  '{tag_name: "package-\($commit)", target_commitish: $commit, name: "Package \($short)",
    body: "Package of commit \($commit) for the server of the owner (035/FR-005). SHA-256: \($sum)",
    draft: true, prerelease: true, make_latest: "false"}')
status=$(api POST "$releases" --data "$body")
[ "$status" = 201 ] || fail "GitHub answered $status when it created the release"
draft=$(jq --exit-status --raw-output .id "$work/answer")

# The server looks every minute: it must not see a release before its last file.
for file in "$directory/$package" "$directory/$package.sha256" "$work/$package.sig"; do
  status=$(api POST "$uploads/$draft/assets?name=$(basename "$file")" \
    --header 'Content-Type: application/octet-stream' --upload-file "$file")
  [ "$status" = 201 ] || fail "GitHub answered $status for $(basename "$file")"
done
status=$(api PATCH "$releases/$draft" --data '{"draft": false}')
[ "$status" = 200 ] || fail "GitHub answered $status when it published the release"
draft=
cp -- "$work/$package.sig" "$directory/$package.sig"
echo "published package-$commit"
