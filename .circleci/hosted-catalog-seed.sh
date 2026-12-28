#!/usr/bin/env bash
# 019/FR-001–FR-007, NFR-004, decision 0031, XNU-214, XNU-289: after green main,
# migrate and seed the hosted x-coach.app catalog. Skip only after a recorded success
# whose seed inputs still match. A failed refresh is recorded and retried.
# Credentials never print.
set +x
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

redact() {
  sed -E 's#postgres(ql)?://[^[:space:]]+#postgres://[redacted]#g'
}

fail() {
  printf 'hosted-catalog-seed: %s\n' "$1" >&2
  exit 1
}

if [ "${XNU_CI_BRANCH:-}" != main ]; then
  fail 'runs only on main.'
fi

# 019/FR-011, decision 0054: the pipeline does not write to the hosted database on its own.
# A failure, not a success: a success would let the deploy publish code that needs the new
# schema (019/FR-009).
if [ "${HOSTED_DATABASE_REFRESH:-}" != on ]; then
  fail 'the hosted database refresh is off. Only the owner turns it on.'
fi

: "${XNU_CI_SHA:?Tested commit is required}"
[[ "$XNU_CI_SHA" =~ ^[a-f0-9]{40}$ ]] || fail 'tested commit is not a full SHA.'

migration_url=${MIGRATION_DATABASE_URL:-}
database_url=${DATABASE_URL:-}
site_url=${SITE_URL:-}
site_secret=${SITE_REFRESH_SECRET:-}
export -n migration_url database_url site_secret
unset MIGRATION_DATABASE_URL DATABASE_URL SITE_REFRESH_SECRET

if [ -z "$migration_url" ] || [ -z "$database_url" ]; then
  fail 'remote database credential is missing.'
fi

# 010/AC-006.2. Keep the URL out of argv. Only a successful guarded Bun process
# can authorize the connection. Exit 1 also occurs when Bun fails during startup.
refuse_loopback() {
  local code=0
  LOOPBACK_DATABASE_URL="$1" bun --no-env-file --preload ./tools/toolchain/runtime.cjs -e '
    let host;
    try {
      host = new URL(process.env.LOOPBACK_DATABASE_URL).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    } catch {
      process.exit(2);
    }
    if (!host) process.exit(2);
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      process.exit(3);
    }
  ' || code=$?
  if [ "$code" -eq 0 ]; then
    return 0
  fi
  if [ "$code" -eq 3 ]; then
    fail 'remote database credential is not the hosted database.'
  fi
  fail 'remote database credential is not usable.'
}

refuse_loopback "$migration_url"
refuse_loopback "$database_url"

state_file=${HOSTED_CATALOG_STATE_FILE:-"$ROOT/.circleci-cache/hosted-catalog-seed/state"}
mkdir -p "$(dirname "$state_file")"

if [ "${HOSTED_CATALOG_SKIP_FETCH:-}" != 1 ]; then
  git fetch origin main
  if [ "$(git rev-parse origin/main)" != "$XNU_CI_SHA" ]; then
    printf 'hosted-catalog-seed: a newer main commit exists; skipping the stale tested pipeline.\n'
    exit 0
  fi
fi

seed_inputs=(
  tools/seed/data/compounds.json
  tools/seed/data/foods.json
  tools/seed/data/change-set.json
  tools/seed/data/demo-programs.json
  packages/adapters/data/sourced-nutrient-fills-3.json
  tools/seed/data/keto-foods.json
  tools/seed/data/pharmacopoeia-items.json
  tools/seed/data/scientific-names.json
  tools/seed/data/supplement-names.json
  tools/seed/data/glycemic-indices.json
  tools/seed/data/ingredient-names.json
  tools/seed/data/food-diets.json
  tools/seed/data/diets.json
  tools/seed/data/diet-recipes.json
  tools/seed/data/diet-menus.json
  seed/sarms-supplies.json
  seed/stacks.json
  seed/harm-control.json
  seed/collaterals.json
  seed/body-places.json
  seed/product-classes.json
  seed/product-facts.json
  seed/peptide-guide.json
  seed/peptide-guide-insights.json
  seed/offered-vial-mg.json
  seed/glossary-import.json
  tools/seed/src/peptide-cards.ts
  packages/adapters/migrations
  packages/adapters/data/food-corrections.json
  packages/adapters/data/keto-food-sources.json
  packages/adapters/data/sr-legacy-empty-fills.json
  packages/adapters/data/sourced-nutrient-fills.json
  packages/adapters/data/sourced-nutrient-fills-2.json
  packages/adapters/data/exercises.json
)

# 034/FR-018. The release descriptor triggers refresh but cannot hash itself.
seed_inputs+=(tools/lake/promotion.json)
bun --no-env-file --preload ./tools/toolchain/runtime.cjs tools/lake/src/export.ts --verify --strict

digest() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

inputs_hash() {
  if git cat-file -e "${XNU_CI_SHA}^{commit}" 2>/dev/null; then
    git ls-tree -r "$XNU_CI_SHA" -- "${seed_inputs[@]}" | digest
  else
    printf '%s\n' "${seed_inputs[@]}" | digest
  fi
}

read_state() {
  status=''
  last_commit=''
  last_inputs=''
  if [ -f "$state_file" ]; then
    status=$(awk -F= '$1=="status"{print $2}' "$state_file")
    last_commit=$(awk -F= '$1=="commit"{print $2}' "$state_file")
    last_inputs=$(awk -F= '$1=="inputs"{print $2}' "$state_file")
  fi
}

inputs_match() {
  if [ -z "$last_commit" ]; then
    return 1
  fi
  if ! git cat-file -e "${last_commit}^{commit}" 2>/dev/null; then
    return 1
  fi
  local changed
  changed=$(git diff --name-only "$last_commit" "$XNU_CI_SHA" -- "${seed_inputs[@]}")
  [ -z "$changed" ]
}

write_state() {
  local status_value=$1
  local hash_value=${2:-}
  umask 077
  {
    printf 'status=%s\n' "$status_value"
    printf 'commit=%s\n' "$XNU_CI_SHA"
    if [ -n "$hash_value" ]; then
      printf 'inputs=%s\n' "$hash_value"
    fi
  } > "$state_file"
}

read_state
current_hash=$(inputs_hash)

should_refresh=1
if [ "$status" = success ] && inputs_match; then
  should_refresh=0
fi

if [ "$should_refresh" = 0 ]; then
  printf 'hosted-catalog-seed: skipped.\n'
  exit 0
fi

write_state failed

run_child() {
  local label=$1
  shift
  local output
  local code=0
  set +e
  # Pass the private URLs only into this child. The parent keeps them unexported
  # so a later command cannot inherit them (019/FR-005, XNU-287).
  output=$(
    MIGRATION_DATABASE_URL="$migration_url" \
    DATABASE_URL="$database_url" \
    "$@" 2>&1
  )
  code=$?
  set -e
  printf '%s\n' "$output" | redact
  if [ "$code" -ne 0 ]; then
    fail "$label failed."
  fi
}

export APP_ENV=production
unset GUIDE_SEED

# The hosted database certificate is signed by the public Supabase CA, which the
# runner trust store does not carry. The API deploy already downloads this file.
# Pin the published bytes so a replaced download cannot become the trust root
# (019/NFR-004, AC-005.2).
ca_sha256=700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7
ca_file=$(mktemp)
trap 'rm -f "$ca_file"' EXIT
curl -fsSL https://supabase-downloads.s3.amazonaws.com/prod/ssl/prod-ca-2021.crt -o "$ca_file"
if ! grep -q 'BEGIN CERTIFICATE' "$ca_file"; then
  fail 'hosted database certificate is not PEM.'
fi
if [ "$(digest < "$ca_file")" != "$ca_sha256" ]; then
  fail 'hosted database certificate checksum mismatch.'
fi
export NODE_EXTRA_CA_CERTS=$ca_file

run_child migrate bun run db:migrate
run_child seed bun run seed

write_state success "$current_hash"
printf 'hosted-catalog-seed: seeded.\n'

if [ -n "$site_url" ] && [ -n "$site_secret" ]; then
  timestamp=$(date +%s)
  body='{"tags":["catalog"]}'
  # The site accepts a rotation list and signs with the first secret (002/FR-024).
  sign_secret=${site_secret%%,*}
  sign_secret=${sign_secret#"${sign_secret%%[![:space:]]*}"}
  sign_secret=${sign_secret%"${sign_secret##*[![:space:]]}"}
  # Bun reads the secret from the environment so it never appears on argv (NFR-001).
  signature=$(
    SITE_REFRESH_HMAC_SECRET="$sign_secret" \
    SITE_REFRESH_HMAC_PAYLOAD="${timestamp}${body}" \
    bun --no-env-file --preload ./tools/toolchain/runtime.cjs -e '
      const { createHmac } = require("node:crypto");
      const secret = process.env.SITE_REFRESH_HMAC_SECRET ?? "";
      const payload = process.env.SITE_REFRESH_HMAC_PAYLOAD ?? "";
      process.stdout.write(createHmac("sha256", secret).update(payload).digest("hex"));
    '
  )
  unset sign_secret SITE_REFRESH_HMAC_SECRET SITE_REFRESH_HMAC_PAYLOAD
  refresh_code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "${site_url%/}/internal/refresh" \
    -H 'content-type: application/json' \
    -H "x-timestamp: ${timestamp}" \
    -H "x-signature: ${signature}" \
    --data "$body" || true)
  if [ "$refresh_code" != 204 ]; then
    printf 'hosted-catalog-seed: signed catalog refresh did not confirm; the site bound still applies.\n'
  fi
fi
