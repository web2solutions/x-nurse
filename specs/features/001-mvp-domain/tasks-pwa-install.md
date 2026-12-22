# Tasks 001: Installable customer PWA

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan-pwa-install.md](plan-pwa-install.md)
- **Last updated:** 2026-12-20

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | e2e: manifest, shell worker, cache without `/v1`, same inventory on phone and desktop | 001/FR-043, AC-043.1 | — | `e2e/pwa-install.spec.ts` fails before the manifest exists |
| T-002 | Manifest, icons, and shell worker on `apps/web`; push worker keeps its own scope | 001/FR-043 | T-001 | T-001 passes |
| T-003 | Training storage proof still holds with the shell cache present | 007/AC-006.5 | T-002 | `e2e/training-sessions.spec.ts` |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003

## Done when

- [x] Every FR/NFR in the plan is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Traceability records the install proof
