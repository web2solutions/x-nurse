# Tasks 033: Professional clinic

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-25

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Write-gate tests: granted section succeeds; missing section, waiting, ended, expired, and other professional refuse | FR-009, FR-010, NFR-001, NFR-004 | — | API and store tests fail before the routes exist |
| T-002 | Professional write routes, grant gate, sealed rows, history | FR-009, FR-010, NFR-001, NFR-004 | T-001 | `professional-routes.test.ts` |
| T-003 | Dashboard, list, chart instruments, suggestion form, attendance chrome | FR-001 to FR-008, FR-011 to FR-015 | T-002 | Screen tests and browser review |
| T-004 | Playwright: clinic views, writes, history, suggestion, attendance, locale | AC-001.1 to AC-015.1, NFR-002, NFR-003 | T-003 | `e2e/professional-clinic.spec.ts` |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
