# Tasks 019: Hosted catalog seed

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-26

> Ordered, small, independently verifiable steps. Write tests for an acceptance criterion
> before the code that satisfies it. Check a box only when its verification passes.
> The owner approved the spec on 2026-12-19. Implementation still lands on its own branch
> from `origin/dev`, not on the public-site session branch.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Script tests: skip only after a recorded successful refresh whose seed inputs still match; retry when the previous refresh failed; refresh when no success is recorded, even when that commit changes no seed file; refuse missing credentials without printing them; set `APP_ENV=production`; leave `GUIDE_SEED` unset (no reader since 035/T-035); run only for `main` | 019/FR-002, FR-003, FR-004, FR-005, NFR-001, AC-003.1, AC-003.2, AC-003.3, AC-004.1, AC-005.1 | — | `tools/tooling/src/hosted-catalog-seed.test.ts`: missing credentials fail with `remote database credential is missing` and the log contains neither `postgres://` nor the fixture secrets; `019/AC-003.1` skips after a matching success; `019/AC-003.2` retries after a failed refresh; `019/FR-002` sets `APP_ENV=production` and leaves `GUIDE_SEED` unset |
| T-002 | Add `.circleci/hosted-catalog-seed.sh` and the `hosted-catalog-seed` job on `main` after the required checks | 019/FR-001, FR-004, NFR-001, NFR-003 | T-001 | T-001 passes; config review shows one job per provider with the same script (026/AC-001.1); migrate failure redacts owner and API credentials (`019/FR-005 records failure and redacts the credential when migrate fails`). NFR-001 measure: review of `.circleci/hosted-catalog-seed.sh` shows the URLs stay unexported, child output passes through `redact()`, and the job stores no credential artifact; the repository holds no hosted connection URL. Hosted job 1862 log scan found no `postgres://` URL, no hosted pooler host, and CircleCI-masked values for `DATABASE_URL`, `MIGRATION_DATABASE_URL`, and `SITE_REFRESH_SECRET` |
| T-003 | After a successful seed, the public food list of a real database lists the new food by catalog id; refresh the hosted `catalog` tag when the site secret is present | 019/FR-002, FR-006, AC-001.1, AC-002.1, AC-006.1 | T-002 | `tools/seed/src/hosted-catalog-public-list.test.ts` (`019/AC-001.1 019/AC-002.1 019/AC-006.1`) lists committed foods by id, finds no `@x-nurse.test` account, asserts `modules.skipped === 'production'`, and finds zero rows in the 006/FR-023 demo health tables, including `scheduled_doses`; the hosted list read is the release proof |
| T-004 | After the committed seed, the public food list of a real database matches the imported catalog by food id, including Truta and Limão. After the exact-twin collapse, the list length is the surviving public food row count after the 023 exclusion, not the 448 distinct Portuguese names. A leftover dual-import pharmacopoeia food row stays for diary history and does not count | 019/AC-001.1, AC-006.2 | T-002 | Automated public-list check against that database passes |
| T-005 | First `main` run after approval refreshes the hosted `x-coach.app` catalog even when that commit changes no seed file | 019/FR-001, FR-003, AC-003.3 | T-002 | The first green `main` pipeline records a successful remote refresh |
| T-006 | Refuse a loopback database URL; pin the hosted CA checksum; refuse a non-PEM CA; delete the temporary CA; stub `curl` in the script tests | 019/FR-007, NFR-004, AC-005.2, AC-007.1 | T-001 | Script tests fail before the script change |
| T-007 | Accept a pooler API login name with a tenant suffix and ensure the role without that suffix | 019/FR-008, AC-008.1 | T-002 | ApiLogin test fails before the parser change |
| T-008 | Preserve the existing session-pooler credential across repeated migrations and recheck grants (XNU-214, XNU-309) | 019/FR-005, FR-008, AC-005.1, AC-008.1 | T-007 | Repeat role setup in Postgres, verify unchanged credential and refusal to authorize an unrelated or unsafe role, check local provisioning and require a green hosted refresh on main |
| T-009 | Second seed run with the same inputs writes no new catalog rows (XNU-313) | 019/NFR-002 | T-003 | `tools/seed/src/seed-cli.test.ts` second-run report: fixture catalog `compounds.created` 0, `compounds.updated` 0, `compounds.unchanged` 2, food count still 1; committed catalog second run `compounds` `{ created: 0, updated: 0 }` with `unchanged` above 0, `sarms` and `stacks` `{ created: 0, updated: 0 }` with `unchanged` above 0, the food row count equal to the first run, and the `diet_pages` and `catalog_recipes` counts equal to the first run; SARM/stack fixture second run `sarms` `{ created: 0, unchanged: 1 }`, `stacks` `{ created: 0, unchanged: 1 }`. `packages/adapters/src/peptide-guide-seed.test.ts` imports the committed guides twice and keeps a non-zero peptide guide count. `packages/adapters/src/import-glossary-cli.test.ts` keeps glossary drafts on a second run. A skipped hosted job alone does not prove this. |
| T-010 | After the exact-twin collapse, the public food list shows one row per surviving food. An exact twin appears once, including twins already stored and twins from a later keto import. A same-name pair with different nutrients appears twice and is marked. The list length equals the surviving public food row count. The surviving food keeps a confirmed glycemic index and that index's source rank. If both twins have a confirmed index and those values agree, the surviving food keeps that shared number and its source rank, and if those agreeing confirmed indexes have different source ranks the higher source rank stays. If both twins have a confirmed index and those values disagree, the field stays empty until an operator confirms one value, and that hold is not filled by a later source or by a later exact twin with an unconfirmed index. If neither index is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank | 019/FR-006, AC-006.2, AC-006.3, 008/FR-011, 008/FR-014, 008/AC-011.8 | T-004 | Automated public-list check and Playwright on the real screen, API, and Postgres in CI |
| T-011 | Refuse a new migration that sorts before one on `origin/dev` | 019/FR-010, AC-010.1 | — | `bun run arch` |
| T-012 | Gate deployment on the refresh from the same provider and commit | 019/FR-009, AC-009.1 | T-002 | Test that runs the gate of the workflow file against recorded statuses |
| T-013 | Turn the refresh off unless the owner sets `HOSTED_DATABASE_REFRESH` to `on`, in the workflow and in the script | 019/FR-011, AC-011.1 | T-002, T-012 | Script test with the variable absent and with other values; parity test of the job condition; gate test of a skipped refresh |
| T-014 | Turn the deploy off unless the owner sets `VERCEL_DEPLOY` to `on` | 019/FR-012, AC-012.1 | T-012 | Test of the condition of the deploy workflow |
| T-015 | Compare both switches exactly in the deploy, and let each provider authorize it only with its own refresh | 019/FR-011, FR-012, AC-011.1, AC-012.1 | T-013, T-014 | `deploy-provider-gate.test.ts` runs the step with refused values; `cli.test.ts` pairs a skipped refresh with an earlier success of the other provider |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005 (CircleCI job 1862 on `main` `a6ae3934`: migrate and seed exited 0; public list returned 728 foods)
- [x] T-006
- [x] T-007
- [x] T-008 (`packages/adapters/src/api-login.test.ts` 019/T-008; hosted refresh job 1862 succeeded after the pooled-role preserve landed)
- [x] T-009 (`tools/seed/src/seed-cli.test.ts` second-run reports; XNU-313)
- [x] T-010 — `e2e/catalog-ac/catalog-exclusive-domains.spec.ts` runs the production seed twice and verifies the public census, same-name table and cards, source mappings, rank, labels and persistent disputes. The hosted refresh remains a release check on main.
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015 (XNU-403, XNU-404)

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [x] Owner approved the 2026-12-25 amendment. Track implementation and acceptance under XNU-358. Local Playwright used the real API and PostgreSQL. Keep the amendment open until integrated CI passes.
