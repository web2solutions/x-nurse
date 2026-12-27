#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=docker-run-retry.sh
. "$(dirname "$0")/docker-run-retry.sh"
run_detached_with_pull_retry --detach --name xnu-postgres --publish 127.0.0.1:5432:5432 \
  --env POSTGRES_USER=xnurse --env POSTGRES_PASSWORD=xnurse-ci --env POSTGRES_DB=xnurse \
  --health-cmd 'pg_isready -U xnurse -d xnurse' --health-interval 2s --health-timeout 3s --health-retries 30 \
  postgres:16-alpine > /dev/null
run_detached_with_pull_retry --detach --name xnu-mailpit --publish 127.0.0.1:8025:8025 \
  --health-cmd '/mailpit readyz' --health-interval 2s --health-timeout 3s --health-retries 30 \
  axllent/mailpit:v1.34.1 > /dev/null
for name in xnu-postgres xnu-mailpit; do
  deadline=$((SECONDS + 90))
  until [ "$(docker inspect --format '{{.State.Health.Status}}' "$name")" = healthy ]; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "Service did not become healthy: $name" >&2
      docker logs "$name" >&2
      exit 1
    fi
    sleep 1
  done
done
