# Tasks 030: X-Coach color and theme system

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write preference and browser tests | FR-001–005, NFR-001–002 | — | Fail before implementation |
| T-002 | Mount shared selector on four surfaces | FR-001, AC-001.1–2 | T-001 | Browser matrix and fallback |
| T-003 | Apply accessible palette and domain tokens | FR-002–005, AC-002.1–005.1, NFR-001–002 | T-002 | Contrast, labels, focus, narrow viewport, model appearance control clear of the detail panel, and persisted records |

## Progress

- [x] T-001 — The initial preference test failed on the missing controller.
- [x] T-002 — All six combinations run on the customer area, the public site, the backoffice and the model viewer.
- [x] T-003 — PostgreSQL Playwright verifies the preference controls with axe, 320 px and 200% text, the mobile meal action, the pending suggestion, the dashed trend key, readable model lane counts, and the model appearance control as a circle clear of the detail panel.

## Done when

- [x] All requirements and acceptance criteria pass in CI against PostgreSQL.
- [x] Update spec and index to Done.

PostgreSQL evidence on `dev` at `67d41017` — [Appearance and four surfaces](https://github.com/web2solutions/x-nurse/actions/runs/51755664201/job/159998718396), [Pending state and trend key](https://github.com/web2solutions/x-nurse/actions/runs/51755664201/job/159998718536).
