# Tasks 027: CircleCI Smarter Testing

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write failing CircleCI parity for test-suite runner, no legacy split, no credit-charged options, and single upload path. | FR-004, FR-007, FR-008 / AC-004.1, AC-007.1, AC-008.1 | — | Parity fails on current `origin/dev` config |
| T-002 | Add `.circleci/test-suites.yml` and suite run helpers for unit coverage and browser suites. | FR-002, FR-005, FR-006 | T-001 | Discover lists match current inventories |
| T-003 | Replace CI test steps with `circleci testsuite run`, keep 024 isolation, 99% fan-in, and required job names. | FR-002–FR-006, FR-009 | T-002 | Parity passes |
| T-004 | Keep mixed verification partition: node 2 skips coverage; workers still write shard receipts. | FR-003 / AC-003.1 | T-003 | Existing partition test plus new runner assertion |
| T-005 | Run `circleci testsuite doctor` for each suite until clean; validate config. | FR-001, FR-007 | T-003 | Doctor checks pass |
| T-006 | Open the pull request to `dev` and confirm CI case inventory, Tests tab, and 99% coverage. | AC-001.1, AC-009.1, NFR-001 | T-005 | Green CircleCI on the pull request head |
| T-007 | Keep development retries at 0; rerun the full saved browser slice; refuse a partial lane receipt. | FR-010 / AC-010.1, AC-010.2 | T-006 | Unit tests of argv, slice restore, and browser-gate |
| T-008 | Fail closed when a restored slice is missing; save the slice cache only after every required file exists; stop passing `--retries` from the runner. | FR-010 / AC-010.3, AC-010.4 | T-007 | Unit tests of restore miss, parity of cache save, and argv |
| T-009 | Fail closed on a CircleCI rerun with a missing slice; refuse a partial first inventory on a single-node suite; prove verification writes `test-results/bun-coverage.xml` with node total 3. | FR-010 / AC-010.3, AC-002.1 | T-008 | Unit tests of rerun miss, inventory match, and verification JUnit |
| T-010 | Keep coverage order and shard receipts on the CircleCI workspace id; replace a leftover shard on a verification rerun; keep the identity refusal visible in the coverage log. | FR-011 / AC-011.1 | T-009 | Unit tests of the provider mapping, workspace identity, leftover shard replace, and coverage-log |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

- [x] T-011 · XNU-362 · FR-010 / AC-010.1. Verify a complete retried slice in its original workspace and reject foreign, partial and duplicate results. Exercise a real browser lane.
