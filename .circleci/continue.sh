#!/usr/bin/env bash
# 026/FR-002, FR-004. Continue the setup pipeline into pipeline.yml, or stop here when
# GitHub Actions verifies this commit. Stopping publishes none of the three gates.
set +x
set -euo pipefail
case "$(cat "${1:?decision file is required}")" in
  circleci) ;;
  actions)
    echo 'GitHub Actions is the active provider; no CircleCI verification runs.'
    exit 0
    ;;
  *)
    echo 'Unknown provider decision.' >&2
    exit 1
    ;;
esac
: "${CIRCLE_CONTINUATION_KEY:?This job must run in a setup workflow}"
# 026/FR-016. A job is left out only by an exact line of choose-jobs.sh.
scope=${2:-}
chosen() {
  if [ -n "$scope" ] && grep -qx "$1=false" "$scope"; then echo false; else echo true; fi
}
# The key goes through standard input, never through an argument list.
jq --null-input --rawfile configuration .circleci/pipeline.yml \
  --argjson product "$(chosen product)" --argjson panel "$(chosen panel)" \
  '{"continuation-key": env.CIRCLE_CONTINUATION_KEY, configuration: $configuration,
    parameters: {product: $product, panel: $panel}}' \
  | curl --fail-with-body --silent --show-error --request POST \
    --header 'Content-Type: application/json' --data-binary @- \
    https://circleci.com/api/v2/pipeline/continue
