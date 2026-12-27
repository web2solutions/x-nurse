# Tasks 027: CircleCI Smarter Testing

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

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
| T-012 | End a browser job at its first failed suite on GitHub Actions; keep the later suites on CircleCI (XNU-446). | FR-010 / AC-010.5 | T-008 | `circleci-parity.test.ts` runs `keep-e2e-status.sh` for both providers |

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
- [x] T-012

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated

- [x] T-011 · XNU-362 · FR-010 / AC-010.1. Verify a complete retried slice in its original workspace and reject foreign, partial and duplicate results. Exercise a real browser lane.

### XNU-362 • AC-010.1 evidence, 2026-12-26

- Revision `17bfcb85c3322792ab0bfcff7634fbdbe8120052` on pipeline 809.
  [Job 3271](https://app.circleci.com/pipelines/github/web2solutions/x-nurse/809/workflows/0b3ac411-8d38-4242-8b01-19b3134edf4e/jobs/3271)
  contains six inventories, four main lanes and five isolated lanes. The isolated
  lanes carry workflow `202d70ce-f95a-4f59-a29d-0d8ceb2f81e5`. Retaining the two
  workflow directories reproduced the receipt-count failure.
- The coordinated [full rerun, job 3290](https://app.circleci.com/pipelines/github/web2solutions/x-nurse/809/workflows/6d5eb9c4-3992-4a42-9f88-43fa2d97232a/jobs/3290)
  succeeded. The original gate on that revision verified all 16 unmodified
  receipts from that job alone, including legal. It counted 579 cases, one retry
  and one local-only skip.
- A separate local replay of the 15 receipts from 3271 through the current writer
  used a test workspace key derived from that one artifact set. The old artifacts
  predate workspace IDs. Before legal, 578 cases matched, with two retries and
  one local-only skip. Removing a lane, changing its workspace or changing its
  revision each failed verification. This tests the reconciliation locally.
  The live operational proof is the full rerun. Never stitch jobs together.
