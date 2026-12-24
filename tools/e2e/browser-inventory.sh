#!/usr/bin/env bash
# 024/T-011: discover every project without CLI case filters or live database setup.
set -euo pipefail
. ./tools/toolchain/environment.sh
export XNU_BROWSER_DISCOVERY=1 E2E_SITE_PRODUCTION=0
for suite in main site-cache guide-seed empty-catalog catalog-ac development; do
  config="playwright.$suite.config.ts"
  if [ "$suite" = main ]; then config=playwright.config.ts; fi
  if [ "$suite" = development ]; then export E2E_APPLICATION_RUNTIME=bun; fi
  E2E_SUITE="$suite" bun --no-env-file --preload ./tools/toolchain/runtime.cjs \
    ./node_modules/@playwright/test/cli.js test --config "$config" --list \
    --reporter=./tools/e2e/src/browser-reporter.ts
done
