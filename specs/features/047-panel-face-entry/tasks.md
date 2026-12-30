# Tasks 047: Entry to the server panel by face

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-30

| ID | Task | Covers | Issue | Verification | Done |
| --- | --- | --- | --- | --- | --- |
| T-001 | Questions, keys, and the check of an answer | FR-001, FR-003, NFR-004 | XNU-553 | `server-panel-devices.test.ts` | [x] |
| T-002 | Attempts, sessions, and recovery | FR-005, FR-006, AC-001.1, AC-004.1 | XNU-553 | `server-panel-devices.test.ts` | [x] |
| T-003 | Registration, list, and removal | FR-002, FR-004 | XNU-553 | `server-panel-devices.test.ts`; panel drill | [x] |
| T-004 | Message to the owner | FR-007, AC-007.1 | XNU-553 | `server-panel-devices.test.ts`; panel drill | [x] |
| T-005 | The two pages, with the keyboard and on a phone | FR-001, AC-001.3, NFR-002, NFR-005 | XNU-553 | `face-entry-proof.ts` in the panel drill | [x] |
| T-006 | A real face on the phone of the owner, once after the installation | FR-001 | XNU-553 | The owner | [x] |

A task is done when the panel drill of the CI passes with the proof.
