#!/usr/bin/env bash
set -euo pipefail
test "$(uname -s)" = Linux && test "$(uname -m)" = x86_64
task_root=$(pwd -P)
bun_version=$(tr -d '\r\n' < .bun-version)
test "$bun_version" = 1.4.5
node_version=22.23.1
download_dir="$HOME/.cache/xnu-toolchain-downloads"
tool_dir="$HOME/.local/xnu-ci"
mkdir -p "$download_dir" "$tool_dir/bun"
bun_archive="$download_dir/bun-linux-x64-$bun_version.zip"
node_archive="$download_dir/node-v$node_version-linux-x64.tar.xz"
if [ ! -f "$bun_archive" ]; then
  curl --fail --silent --show-error --location --retry 3 "https://github.com/oven-sh/bun/releases/download/bun-v$bun_version/bun-linux-x64.zip" -o "$bun_archive"
fi
if [ ! -f "$node_archive" ]; then
  curl --fail --silent --show-error --location --retry 3 "https://nodejs.org/dist/v$node_version/node-v$node_version-linux-x64.tar.xz" -o "$node_archive"
fi
printf '%s  %s\n' 94559b3b528995a49452f9f2404cec74f2efd7d06e0a000a8cd214b02c3666eb "$bun_archive" | sha256sum --check --status
printf '%s  %s\n' 9749e988f437343b7fa832c69ded82a312e41a03116d766797ac14f6f9eee578 "$node_archive" | sha256sum --check --status
unzip -q -o "$bun_archive" -d "$tool_dir/bun"
tar -xJf "$node_archive" -C "$tool_dir"
bun_bin="$tool_dir/bun/bun-linux-x64"
node_bin="$tool_dir/node-v$node_version-linux-x64/bin"
test "$("$bun_bin/bun" --version)" = "$bun_version"
test "$("$node_bin/node" --version)" = "v$node_version"
# 027: the machine image must provide the test-suite runner. Install the extension when the
# baked CLI is present but too old; fail closed when the CLI itself is missing.
# Only CircleCI has this runner; .circleci/test-suite.sh covers the other provider (026/FR-001).
if [ "${CIRCLECI:-}" = true ]; then
  command -v circleci >/dev/null
  if ! circleci testsuite --help >/dev/null 2>&1; then
    circleci extension install testsuite
  fi
  circleci testsuite --help >/dev/null
fi
: "${BASH_ENV:?BASH_ENV is required to share the environment with later steps}"
{
  # Prepend to the incoming PATH instead of replacing it: every non-interactive bash
  # sources BASH_ENV, including dependency lifecycle children, and a baked PATH would
  # clobber the package .bin prefixes the package manager injected for those children.
  printf 'case ":$PATH:" in *":%s:"*) ;; *) export PATH="%s" ;; esac\n' \
    "$bun_bin" "$bun_bin:$node_bin:\$PATH"
  printf 'export XNU_NODE_EXECUTABLE=%q\n' "$node_bin/node"
  printf 'export API_LOG_FILE=%q\n' "$task_root/api-requests.log"
  printf '. %q\n' "$task_root/.circleci/provider.sh"
  printf '. %q\n' "$task_root/tools/toolchain/environment.sh"
} >> "$BASH_ENV"
