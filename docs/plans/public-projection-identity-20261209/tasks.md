# Tasks: public catalog identity projection

- **Plan:** [plan.md](plan.md)
- **Linear:** XNU-52 follow-up

| ID | Task | Requirement | Verification |
| --- | --- | --- | --- |
| T-001 | Add projection tests for blocked text, JSON/HTML, references and missing guard | 005/FR-025, 009/FR-001 | Focused Vitest |
| T-002 | Inject guard-backed public projection into catalog list/detail routes | 005/FR-003, 005/FR-025 | API contract and typecheck |
| T-003 | Run real API/Postgres guide proof with configured guard and legacy no-guide path | 005/AC-003.1, 005/AC-025.1 | Playwright e2e |
| T-004 | Isolate public guard configuration from generic repository guard and fail closed on explicit gaps | 005/FR-025, constitution IX | Focused unit/typecheck |

## Progress

- [x] T-001
- [x] T-002
- [ ] T-003 (pending real-stack run by integration owner)
- [x] T-004
