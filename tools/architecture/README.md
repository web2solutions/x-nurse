# Architecture test

Checks the layer rules of decision 0005 and constitution XI (XNU-37). Run it with `bun run arch`;
it also runs in `bun run test` and in the pre-commit hook.

- `.dependency-cruiser.cjs` holds the layer rules: `domain` imports nothing, `application`
  imports only `domain`, adapters never reach outer layers, `apps/api` reaches the core through
  use cases, frontends use `contracts` only, no fixtures in production code, apps are
  independent, and there are no cycles.
- `src/exported-function-scanner.ts` finds exported free functions in `domain`, `application`,
  and `adapters`, where business rules must live in classes.
- `known-violations.json` and `known-exported-functions.json` list what the code written before
  decision 0005 still breaks. The test fails on anything new and on any entry that is gone, so
  the lists only shrink. When a refactor removes an entry, inspect the failing comparison, update only the reviewed
  shorter JSON list and rerun `bun run arch`. Native tests compare the files exactly and do
  not rewrite them with a snapshot-update flag. A pull request that adds an entry needs the owner's approval.
- `src/migration-order.ts` refuses a new migration that sorts before one on `origin/dev`
  (019/FR-010). It reads the fetched ref, so fetch `origin/dev` first.
- `fixtures/planted/` holds deliberate violations; the test proves the rules catch them.
- The `no-fixtures-in-production` entries are the layout prototype screens. They leave the list
  with the slice that wires each screen to the API: `apps/site` and the backoffice catalog with
  S2 (XNU-80), the customer screens of `apps/web` with S3 (XNU-81), and the other backoffice
  screens with S5 (XNU-83). No new fixture import is accepted.
