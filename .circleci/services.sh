#!/usr/bin/env bash
set -euo pipefail
for entry in postgres:5432 postgres-empty:5433 postgres-guide:5434 postgres-cache:5435 postgres-ac:5436; do
  name=${entry%:*}
  port=${entry##*:}
  docker run --detach --name "xnu-$name" --publish "127.0.0.1:$port:5432" \
    --env POSTGRES_USER=xnurse --env POSTGRES_PASSWORD=xnurse-ci --env POSTGRES_DB=xnurse \
    --health-cmd 'pg_isready -U xnurse -d xnurse' --health-interval 2s --health-timeout 3s --health-retries 30 \
    postgres:16-alpine > /dev/null
done
docker run --detach --name xnu-mailpit --publish 127.0.0.1:8025:8025 \
  --health-cmd '/mailpit readyz' --health-interval 2s --health-timeout 3s --health-retries 30 \
  axllent/mailpit:v1.34.1 > /dev/null
for name in xnu-postgres xnu-postgres-empty xnu-postgres-guide xnu-postgres-cache xnu-postgres-ac xnu-mailpit; do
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
