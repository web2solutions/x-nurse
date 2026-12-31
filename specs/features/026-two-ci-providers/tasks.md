# Tasks 026: Two verification providers and a current README

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-31

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Record the refusals and the decision; amend 010, 019, 024 and 0022 | FR-001 to FR-007 | — | Documents reviewed with this change |
| T-002 | Neutral names and shared scripts | FR-001 | T-001 | `tools/tooling/src/provider-scripts.test.ts` |
| T-003 | GitHub Actions mirror and parity check | FR-001 / AC-001.1, AC-002.1, NFR-002, NFR-005 | T-002 | `tools/tooling/src/provider-parity.test.ts` |
| T-004 | Provider switch | FR-003, FR-005 / AC-003.1 to AC-003.3, AC-005.1 | T-001 | `tools/ci-provider/src/cli.test.ts` |
| T-005 | CircleCI decision job | FR-002, FR-004, FR-007 / AC-002.2, AC-004.1, AC-004.2, AC-007.1, NFR-003, NFR-004 | T-004 | `cli.test.ts`, `provider-scripts.test.ts` |
| T-006 | One definition of a verified commit | FR-006 / AC-006.1, AC-006.2 | T-004 | `cli.test.ts`, `tools/tooling/src/deploy-provider-gate.test.ts` |
| T-007 | Task board | FR-009, FR-010 / AC-009.1, AC-010.1, AC-010.2 | T-001 | `tools/readme/src/board.test.ts` |
| T-008 | README audit | FR-008 / AC-008.1 | T-003, T-007 | `tools/readme/src/readme.test.ts` |
| T-009 | Owner enables the mirror, then creates the variable `CI_PROVIDER` | FR-002, FR-003, FR-009 | T-010 | Manual run of `CI` is green and its cost is in the README; the variable is created last |
| T-010 | Owner configures the credentials; turn the CircleCI decision on | FR-004, NFR-004 | Merge to `main` | The context has the `main` restriction; `provider-switch` default is `true`; a push to `main` shows the decision while the variable does not exist |
| T-011 | Stop at the first failure: suites, slices, and the run (XNU-446) | FR-011 / AC-011.1, AC-011.2 | T-002 | `provider-parity.test.ts`, `circleci-parity.test.ts`, `smarter-browser.test.ts`, `selection.test.ts`; runs [52036196212](https://github.com/web2solutions/x-nurse/actions/runs/52036196212), [52041872530](https://github.com/web2solutions/x-nurse/actions/runs/52041872530) and [52041873220](https://github.com/web2solutions/x-nurse/actions/runs/52041873220), each with a failure made on purpose |
| T-012 | Choose the browser jobs of a branch by its files (XNU-548) | FR-012 / AC-012.1 to AC-012.3 | T-003, T-006 | `tools/affected/src/scope.test.ts`, `provider-parity.test.ts`, `cli.test.ts` |
| T-013 | Two modes of the panel laboratory (XNU-548) | FR-013 / AC-013.1 | T-003 | `server-panel-ci-gate.test.ts`; both modes of the laboratory |
| T-014 | Seed tests outside the verification, with their own commands (XNU-561) | FR-014 / AC-014.1, AC-014.2 | T-003 | `seed-tests.test.ts`; `bun run test:seed`; `bun run e2e:seed` |
| T-015 | The proof of `dev` stands for the same files on `main` (XNU-562) | FR-015 / AC-015.1, AC-015.2 | T-003 | `ci-provider/src/cli.test.ts`; `provider-parity.test.ts`; the next promotion |
| T-016 | CircleCI chooses the browser jobs of a branch (XNU-569) | FR-016 / AC-016.1 to AC-016.3 | T-012 | `provider-scripts.test.ts`, `provider-parity.test.ts`; the first branch run on CircleCI |
| T-017 | `only-dev` and `dev-verified` on CircleCI; the owner changes the ruleset of `main` (XNU-569) | FR-017 / AC-017.1 | T-016 | `provider-parity.test.ts`; the next promotion |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [ ] T-009 — after T-010; only the owner can enable the workflow and create the variable
- [ ] T-010 — before T-009, so that both providers never run the `main`-only jobs of one commit
- [x] T-011
- [x] T-012
- [x] T-013 — closed by the run of `dev` at `6f028505` in the complete mode, 2026-12-29 (run 52571537833)
- [ ] T-014 — closes with the first green run
- [ ] T-015 — the proof on GitHub is the next promotion that the owner orders
- [ ] T-016 — closes with the first branch run on CircleCI
- [ ] T-017 — closes when the ruleset requires the CircleCI checks and a promotion passes

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated

- [ ] T-355 · XNU-355 · FR-006 / AC-006.1. Test workflow scope and permissions, verify the protection readback and record proof at the next authorized promotion.
