# Tasks 031: X-Coach rising X

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Exercise real pages and browser icons | AC-001.1–004.1 | — | Playwright against PostgreSQL |
| T-002 | Share the signature and preserve keyboard navigation | FR-001–003 | T-001 | Desktop and mobile assertions |
| T-003 | Ship the standalone favicon | FR-004 | T-001 | Link, geometry and color checks |
| T-004 | Check operator and professional signatures with enlarged text and adjacent controls | AC-002.1 | T-002 | Real sessions at 320 px and 200% text |

## Progress

- [ ] T-001–003 require real PostgreSQL CI.

## Done when

- [ ] All acceptance criteria pass in CI and review confirms the chosen silhouette.
