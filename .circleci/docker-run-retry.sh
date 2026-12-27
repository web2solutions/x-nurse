#!/usr/bin/env bash
# Retry detached docker run when the registry returns 5xx during image pull.
run_detached_with_pull_retry() {
  local attempt=1
  local max=4
  local wait=4
  while true; do
    if docker run "$@"; then
      return 0
    fi
    if [ "$attempt" -ge "$max" ]; then
      echo "docker run failed after ${max} attempts (image pull or daemon)" >&2
      return 1
    fi
    echo "docker run failed (attempt ${attempt}/${max}); retry in ${wait}s" >&2
    sleep "$wait"
    attempt=$((attempt + 1))
    wait=$((wait * 2))
  done
}