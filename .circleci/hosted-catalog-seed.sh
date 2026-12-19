#!/usr/bin/env bash
# 019/FR-001–FR-006, decision 0031, XNU-214: after green main, migrate and seed the
# hosted x-coach.app catalog. Skip only after a recorded success whose seed inputs
# still match. A failed refresh is recorded and retried. Credentials never print.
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

if [ "${CIRCLE_BRANCH:-}" != main ]; then
  fail 'runs only on main.'
fi

: "${CIRCLE_SHA1:?Tested commit is required}"
[[ "$CIRCLE_SHA1" =~ ^[a-f0-9]{40}$ ]] || fail 'tested commit is not a full SHA.'

migration_url=${MIGRATION_DATABASE_URL:-}
database_url=${DATABASE_URL:-}
site_url=${SITE_URL:-}
site_secret=${SITE_REFRESH_SECRET:-}
export -n migration_url database_url site_secret
unset MIGRATION_DATABASE_URL DATABASE_URL SITE_REFRESH_SECRET

if [ -z "$migration_url" ] || [ -z "$database_url" ]; then
  fail 'remote database credential is missing.'
fi

state_file=${HOSTED_CATALOG_STATE_FILE:-"$ROOT/.circleci-cache/hosted-catalog-seed/state"}
mkdir -p "$(dirname "$state_file")"

if [ "${HOSTED_CATALOG_SKIP_FETCH:-}" != 1 ]; then
  git fetch origin main
  if [ "$(git rev-parse origin/main)" != "$CIRCLE_SHA1" ]; then
    printf 'hosted-catalog-seed: a newer main commit exists; skipping the stale tested pipeline.\n'
    exit 0
  fi
fi

seed_inputs=(
  tools/seed/data/compounds.json
  tools/seed/data/foods.json
  tools/seed/data/keto-foods.json
  seed/sarms-supplies.json
  seed/stacks.json
  seed/peptide-guide.json
  seed/peptide-guide-insights.json
  seed/offered-vial-mg.json
  seed/glossary-import.json
  tools/seed/src/peptide-cards.ts
  packages/adapters/migrations
  packages/adapters/data/food-corrections.json
  packages/adapters/data/keto-food-sources.json
  packages/adapters/data/exercises.json
)

digest() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

inputs_hash() {
  if git cat-file -e "${CIRCLE_SHA1}^{commit}" 2>/dev/null; then
    git ls-tree -r "$CIRCLE_SHA1" -- "${seed_inputs[@]}" | digest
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
  if [ "${HOSTED_CATALOG_INPUTS_MATCH:-}" = 1 ]; then
    return 0
  fi
  if [ "${HOSTED_CATALOG_INPUTS_MATCH:-}" = 0 ]; then
    return 1
  fi
  if [ -z "$last_commit" ]; then
    return 1
  fi
  if ! git cat-file -e "${last_commit}^{commit}" 2>/dev/null; then
    return 1
  fi
  local changed
  changed=$(git diff --name-only "$last_commit" "$CIRCLE_SHA1" -- "${seed_inputs[@]}")
  [ -z "$changed" ]
}

write_state() {
  local status_value=$1
  local hash_value=${2:-}
  umask 077
  {
    printf 'status=%s\n' "$status_value"
    printf 'commit=%s\n' "$CIRCLE_SHA1"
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
  output=$("$@" 2>&1)
  code=$?
  set -e
  printf '%s\n' "$output" | redact
  if [ "$code" -ne 0 ]; then
    fail "$label failed."
  fi
}

export MIGRATION_DATABASE_URL=$migration_url
export DATABASE_URL=$database_url
export APP_ENV=production
unset GUIDE_SEED
export -n MIGRATION_DATABASE_URL DATABASE_URL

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
  signature=$(printf '%s' "${timestamp}${body}" | openssl dgst -sha256 -hmac "$sign_secret" | awk '{print $NF}')
  unset sign_secret
  refresh_code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "${site_url%/}/internal/refresh" \
    -H 'content-type: application/json' \
    -H "x-timestamp: ${timestamp}" \
    -H "x-signature: ${signature}" \
    --data "$body" || true)
  if [ "$refresh_code" != 204 ]; then
    printf 'hosted-catalog-seed: signed catalog refresh did not confirm; the site bound still applies.\n'
  fi
fi
