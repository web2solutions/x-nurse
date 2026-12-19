# Tasks 019: Hosted catalog seed

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

> Ordered, small, independently verifiable steps. Write tests for an acceptance criterion
> before the code that satisfies it. Check a box only when its verification passes.
> Implementation waits for the owner to approve the spec.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Script tests: skip when no seed input changed; refuse missing credentials without printing them; set `APP_ENV=production`; run only for `main` | 019/FR-002, FR-003, FR-004, FR-005, AC-002.1, AC-003.1, AC-004.1, AC-005.1 | — | New tests fail before the script exists |
| T-002 | Add `.circleci/hosted-catalog-seed.sh` and the `hosted-catalog-seed` job on `main` after the required checks | 019/FR-001, FR-004, NFR-003 | T-001 | T-001 passes; config review shows no GitHub Actions file |
| T-003 | After a successful seed, refresh the hosted `catalog` tag when the site secret is present | 019/FR-006, AC-006.1 | T-002 | Hosted list shows a new food after the refresh bound |
| T-004 | First `main` run refreshes the remote catalog already on `main` | 019/AC-001.1 | T-002 | Hosted food list shows 451 foods, including Truta and Limão |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
