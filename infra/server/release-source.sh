#!/usr/bin/env bash
# 035/FR-018, AC-018.2, AC-018.6 (T-045, T-046, decision 0088): where a package comes from, and the proof
# that it is ours. release.sh, update.sh, and settings.sh read this file; it runs nothing by itself.
#
# The administrator puts both values, once each, from a file or the clipboard:
#   sudo xnurse-settings release-key    < KEY.pub     the public half of the key that signs the packages
#   sudo xnurse-settings github-token   < TOKEN       a token that only reads the contents of the repository
# Without the first, a package needs the attestation of GitHub. Without the second, the repository is read
# as a public one. The token reaches curl by a file, never by an argument, which every user can read.

token_file="${token_file:-/etc/xnurse/github.curl}"
signers_file="${signers_file:-/etc/xnurse/release.signers}"
github_api=https://api.github.com

# github ACCEPT ARGUMENT...: a request with the token. curl sends it to no other host that it is led to.
github() {
  local accept="$1"
  shift
  curl --fail --silent --show-error --location --retry 3 --proto '=https' --config "$token_file" \
    --header "accept: $accept" "$@"
}

release_of() { github application/vnd.github+json --max-time 20 "$github_api/repos/$1/releases/tags/package-$2"; }
public_asset() { echo "https://github.com/$1/releases/download/package-$2/$3"; }

# main_commit REPOSITORY: the newest promotion.
main_commit() {
  local answer
  if [ ! -s "$token_file" ]; then
    timeout 20 git ls-remote "https://github.com/$1.git" refs/heads/main | cut -f 1
    return
  fi
  answer="$(github application/vnd.github+json --max-time 20 "$github_api/repos/$1/git/ref/heads/main")" || return 1
  jq -er .object.sha <<< "$answer"
}

# published REPOSITORY COMMIT NAME: whether the release of that commit has the file.
published() {
  local answer
  if [ ! -s "$token_file" ]; then
    curl --fail --silent --location --head --max-time 20 --output /dev/null "$(public_asset "$@")"
    return
  fi
  answer="$(release_of "$1" "$2" 2>/dev/null)" || return 1
  jq -e --arg name "$3" 'any(.assets[]; .name == $name)' <<< "$answer" > /dev/null
}

# fetch_asset REPOSITORY COMMIT NAME OUTPUT
fetch_asset() {
  local answer url
  if [ ! -s "$token_file" ]; then
    curl --fail --silent --show-error --location --retry 3 --proto '=https' --max-time 900 \
      "$(public_asset "$1" "$2" "$3")" --output "$4"
    return
  fi
  answer="$(release_of "$1" "$2")" || return 1
  url="$(jq -er --arg name "$3" '.assets[] | select(.name == $name) | .url' <<< "$answer")" || return 1
  # The token goes only to GitHub, whatever the answer names.
  [[ "$url" == "$github_api/"* ]] || return 1
  github application/octet-stream --max-time 900 "$url" --output "$4"
}

# The file beside a package that proves who made it. The workflow publishes it last.
package_proof() { if [ -s "$signers_file" ]; then echo sig; else echo sigstore.json; fi; }

# signed_package FILE: whether FILE.sig is a signature of the release key over FILE, made for a package.
signed_package() {
  ssh-keygen -Y verify -f "$signers_file" -I xnurse-release -n xnurse-package -s "$1.sig" < "$1" > /dev/null 2>&1
}

# one_line: the only line of the input, or a failure.
one_line() {
  local line="" more
  IFS= read -r line || true
  more="$(cat)"
  [ -z "$more" ] && printf '%s' "$line"
}

keep_token() {
  local token
  token="$(one_line)" && [[ "$token" =~ ^[A-Za-z0-9_]{20,255}$ ]] \
    || { echo "expected one token of GitHub on the input" >&2; return 2; }
  (umask 077 && printf 'header = "authorization: Bearer %s"\n' "$token" > "$token_file.new") \
    && mv "$token_file.new" "$token_file" && echo "set: the token of the repository"
}

keep_signers() {
  local key
  if ! { key="$(one_line)" && [[ "$key" =~ ^(ssh-ed25519\ [A-Za-z0-9+/]+=*)(\ .*)?$ ]] \
    && ssh-keygen -l -f /dev/stdin <<< "$key" > /dev/null 2>&1; }; then
    echo "expected one public key of the type ed25519 on the input" >&2
    return 2
  fi
  key="${key#ssh-ed25519 }"
  printf 'xnurse-release namespaces="xnurse-package" ssh-ed25519 %s\n' "${key%% *}" > "$signers_file.new" \
    && mv "$signers_file.new" "$signers_file" && echo "set: the key of the releases"
}
