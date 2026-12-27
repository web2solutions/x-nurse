#!/usr/bin/env bash
# 035/T-037: builds the product of the working tree for the drill, in the Bun image, from the tar
# file /source.tar into /release. The addresses are examples: the drill opens no page of them.
set -euo pipefail
cd /release
tar xf /source.tar
export CI=1 NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL=https://api.example.test \
  NEXT_PUBLIC_APP_URL=https://example.test/app NEXT_PUBLIC_SITE_URL=https://example.test
bun install --frozen-lockfile --ignore-scripts >/dev/null
bun run --filter @x-nurse/site build >/dev/null
