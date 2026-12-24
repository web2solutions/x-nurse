# Tasks 024: Faster complete verification

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-24

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Record owner wizard answers and approve spec 024 | FR-010 | Owner wizard | Spec status Approved |
| T-002 | Write failing inventory, stamp, hook, and CircleCI parity tests | FR-002–008; AC-004.2, AC-005.1, AC-006.1, AC-007.1, AC-008.1 | T-001 | New tests fail on the previous tree |
| T-003 | Widen coverage inventory to product front ends, keep prototypes, keep 99% | FR-006, FR-007; AC-006.1, AC-006.2, AC-007.1 | T-002 | Inventory tests pass; coverage gate |
| T-004 | Stamp production site builds and refuse origin mismatch | FR-005; AC-005.1 | T-002 | Stamp unit tests pass |
| T-005 | Split CircleCI into four main slices, one isolated job, fan-in `e2e` | FR-002–004; AC-002.1, AC-003.1, AC-004.1, AC-004.2 | T-002, T-004 | CircleCI parity tests pass |
| T-006 | Drop coverage from pre-push; keep CI coverage | FR-008; AC-008.1 | T-002 | Hook and parity tests pass |
| T-007 | Add unit tests until widened coverage is at least 99% | FR-006; AC-006.2 | T-003 | `bun run test:coverage` |
| T-008 | Keep every previous browser and visual case | FR-001, FR-009; AC-001.1, AC-009.1 | T-005 | Spec files unchanged except harness |
| T-009 | Open one pull request to `dev` and record wall clocks | FR-010; AC-010.1; NFR-003 | T-007, T-008 | PR body names baseline and new wall clock |
| T-010 | Validate and schedule affected tests | FR-011, AC-011.1, AC-011.2 | T-001 | Focused and full parity, cold/error fallback |
| T-011 | Reconcile browser receipts and isolate legal | FR-012, AC-012.1 | T-005 | Exact inventory and fail-closed aggregation |
| T-012 | Parallel checks, overlap the ZAP image pull with build and verify every report | FR-013, AC-013.1 | T-002 | Failure and report tests |
| T-013 | Measure 900-second target | FR-010, NFR-003 | T-009–012 | Exact SHA workflow and resource evidence |
| T-014 | Freeze one order per workflow, distribute one complete coverage run across two workers, verify evidence and gate the union | FR-001, FR-006, FR-010, FR-011, FR-013 | T-012 | Disjointness, identity, full inventory, LCOV and workflow tests |
| T-015 | Keep #294 reproducible across shards (XNU-302). Isolate CLI writes, preserve all eight published entries, reject tracked input changes and wait for refreshed backoffice actions | FR-001, FR-006, FR-013, 023/FR-008, AC-008.1 | T-014 | Full catalog comparison, real guide-seed browser proof, both worker receipts and delayed backoffice refresh |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [ ] T-007
- [x] T-008
- [ ] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [ ] T-013
- [ ] T-014
- [ ] T-015

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
