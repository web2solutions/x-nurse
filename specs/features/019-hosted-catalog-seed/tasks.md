# Tasks 019: Hosted catalog seed

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-19

> Ordered, small, independently verifiable steps. Write tests for an acceptance criterion
> before the code that satisfies it. Check a box only when its verification passes.
> Implementation waits for the owner to approve the spec.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Script tests: skip only after a recorded successful refresh whose seed inputs still match; retry when the previous refresh failed; do not refresh when no success is recorded and the owner has not answered the first-run question; refuse missing credentials without printing them; set `APP_ENV=production`; leave `GUIDE_SEED` unset; run only for `main` | 019/FR-002, FR-003, FR-004, FR-005, AC-002.1, AC-003.1, AC-003.2, AC-004.1, AC-005.1 | — | New tests fail before the script exists |
| T-002 | Add `.circleci/hosted-catalog-seed.sh` and the `hosted-catalog-seed` job on `main` after the required checks | 019/FR-001, FR-004, NFR-003 | T-001 | T-001 passes; config review shows no GitHub Actions file |
| T-003 | After a successful seed, the public food list of a real database lists the new food by catalog id; refresh the hosted `catalog` tag when the site secret is present | 019/FR-006, AC-001.1, AC-006.1 | T-002 | Automated public-list check against that database passes; the hosted list read is the release proof |
| T-004 | After the committed seed, the public food list of a real database matches the imported catalog by food id, including Truta and Limão. The list length is the public row count, not the 448 distinct Portuguese names | 019/AC-001.1 | T-002 | Automated public-list check against that database passes |
| T-005 | First `main` run after approval. Blocked until the owner answers the section 11 first-run question | 019/FR-001 | T-002 | Blocked. No hosted refresh is claimed for this task until the owner answers |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
