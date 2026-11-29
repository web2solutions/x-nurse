# Tasks NNN: <Feature name>

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** YYYY-MM-DD

> Ordered, small, independently verifiable steps. Write tests for an acceptance criterion
> before the code that satisfies it. Check a box only when its verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | <test for AC-001.1> | FR-001 / AC-001.1 | — | <test name fails without impl> |
| T-002 | <implementation> | FR-001 | T-001 | <test name passes> |

## Progress

- [ ] T-001
- [ ] T-002

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
