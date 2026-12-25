# Tasks 031: X-Coach rising X

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Exercise real pages and browser icons | AC-001.1–004.1 | — | Playwright against PostgreSQL |
| T-002 | Share the signature and preserve keyboard navigation | FR-001–003 | T-001 | Desktop, mobile and rendered contrast assertions (NFR-002) |
| T-003 | Ship the standalone favicon | FR-004 | T-001 | Link, geometry and color checks |
| T-004 | Check operator and professional signatures with enlarged text and adjacent controls | AC-002.1 | T-002 | Real sessions at 320 px and 200% text |

## Progress

- [x] T-001–003 — Browser and icon checks passed against PostgreSQL. Visual review of the public, customer and operator marks in light and dark modes confirmed the diagonal cut and cyan tip.
- [x] T-004 — Verified adjacent controls in the authenticated operator and professional layouts at enlarged text size.

## Done when

- [x] All acceptance criteria pass in CI and review confirms the chosen silhouette.

PostgreSQL evidence on `dev` at `67d41017` — [Signatures, keyboard and icons](https://github.com/web2solutions/x-nurse/actions/runs/51755664201/job/159998718568), [Adjacent controls](https://github.com/web2solutions/x-nurse/actions/runs/51755664201/job/159998718396).
