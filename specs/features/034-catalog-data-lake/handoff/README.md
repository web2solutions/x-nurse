# PR 344 handoff — 2026-12-29

The owner requested that Codex save its work in GitHub and Linear and release PR 344 for another agent. This branch is work in progress, not a merge candidate. The published PR head is preserved separately.

## Saved code and integration

- Worktree: `/Users/eduardoalmeida/apps/XpertMinds/x-nurse-codex-finish344`; branch: `codex/finish-pr344`.
- Integration started from `origin/dev` `3122a2413b87cec9a1687b32fa9fdd1572143a44` and merges original PR 344 head `0a2632254e908861f93a51c6c555d7ab0c309774`. The sole README conflict kept the already-delivered 032/033 `Done` states. No other agent's files were edited.
- T-009 now selects public visibility regardless of group origin. Public group-created products and their formulas enter; group-only products remain excluded. `creator_group_id`, `reviewed_by` and `updated_by` do not enter product JSONL.
- Added `catalog_identity_pairs`, filtered to two public product slugs, and `supplement_source_ids`. The current exporter has 53 families; this is not the complete integrated-schema inventory.
- Added a real migrated-PGlite regression for both public-origin inclusion and private-origin exclusion, catalog children, ownership stripping and the two provenance families.
- Updated plan/tasks with explicit T-009/T-010, retaining historical landing without claiming complete erasure acceptance.

## Proof collected

- Before the boundary fix, the new T-009 test failed: expected `origin-public-a` and `origin-public-b`, received an empty product list.
- After the fix: `bun test --isolate --timeout=120000 tools/lake/src/export.test.ts tools/seed/src/lake-export.test.ts` passed **8 tests, 85 assertions, 2 files, 4.30s**, on Bun **1.4.5**.
- Frozen installation passed: 843 packages, 3.65s.
- The proposed custody test initially failed at module resolution because its implementation does not exist. It is saved as `local-customer-custody-tests.patch`, outside the executable test inventory. This is a design draft, not erasure proof.
- No fresh CI run or final independent review exists for this handoff. Historical PR CI applies only to the original head. Do not merge this branch or PR until the remaining work, full required gates and current review are complete.

The [independent review and family map](review-and-family-map.md) preserves exact review links and the remaining 59-family target. Decision 0080 is explicitly Proposed; its lease, binding and legacy/restore behavior still require implementation review.

## Blocking work

1. **Physical erasure:** original PR materializes `customer.sealed`; withdrawal/deletion currently remove only the SQL projection. Prior exporter envelopes and x-extract `customer-zone/<catalog-hash>.sealed` survive. Implement lifecycle integration and real screen/API/Postgres tests against previously materialized synthetic files. Never run a live member export or training before this proof.
2. **Custody design:** [proposed decision 0080](../../../decisions/0080-local-customer-lake-custody.md) is unimplemented. Review and finalize it before runtime changes. The approved spec reads health only from the local Mac database; hosted-production copying is outside scope. The local API can therefore share private filesystem custody with the exporter. Go must never receive database credentials.
3. **Concurrency and restore:** acquire the private lease before the consent snapshot, retain it through file/receipt publication or purge and commit. Block after uncertain commit/unlink/crash; never recreate a missing authority to recover. Prevent stale exports and supported restores from reintroducing revoked rows. Keep public collectors free of a common lock.
4. **Legacy paths:** new custody cannot erase unknown old copies by itself. Inventory and purge supported historical exporter/customer-zone paths before enabling private materialization; reject old inputs without a current receipt. Validate fixed roots, regular files and symlinks/path traversal. Do not erase catalog artifacts or recursively delete arbitrary directories.
5. **Complete catalog families:** the integrated schema also has `exercise_videos`, `ineligible_keto_sources`, `recipe_versions`, `recipe_reviews`, `recipe_decisions`, and `diet_menu_replacements`. Inspect and export catalog rows/state/provenance, stripping actor identifiers (`written_by`, `operator_id`) and validating nested `before` JSON. Keep member tables such as `home_foods`, `food_catalog_links`, meal plans and acceptances outside the catalog.
6. **Paired consumer:** x-extract PR 7 at `f5f52fd311b3857d964045e6720d2ae16e29cbae` still has review findings on identity canonical collisions, provenance/family ingestion, glycemic source/preparation and promotion. Reconcile only dependencies necessary to this PR; PR 8 / x-nurse 353 remain outside Codex's scope. No Go code was modified here.
7. **Delivery:** update the PR body, answer review comments, obtain independent latest-commit review, and pass `checks`, `e2e`, `zap-baseline` from one provider on the same final SHA. Rebase/integrate current dev without overwriting published history.

## Coordination and locations

- Linear: [XNU-443](https://linear.app/jumentix/issue/XNU-443), [XNU-438](https://linear.app/jumentix/issue/XNU-438); batch coordination [XNU-522](https://linear.app/jumentix/issue/XNU-522). Codex releases 344, 443 and its 438 slice for the successor.
- [PR 344](https://github.com/web2solutions/x-nurse/pull/344); [paired x-extract PR 7](https://github.com/web2solutions/x-extract/pull/7).
- x-extract object is available locally at `/Users/eduardoalmeida/apps/XpertMinds/x-extract`, but its checkout is `feat/guide-insights` with unrelated dirty Python files. Do not switch, edit or reset it. Use `git show <sha>:<path>` for inspection and a separate worktree for changes. No x-extract AGENTS.md was found during intake.
- FR-025 and AC-025.1–4 already have owner approval from 2026-12-27. Do not ask for that approval again. Spec 034 stays Implementing; global T-007/T-008/Done-when remain open.
- Codex continues PRs 350/351. PRs 347/349/355 are already merged. PR 352 remains with Claude Code. Do not take over those branches as part of this handoff.
