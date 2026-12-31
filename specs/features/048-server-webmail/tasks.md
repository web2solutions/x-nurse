# Tasks 048

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-001 | Reader of the Maildir and builder of a reply, with tests | FR-001, FR-003, FR-004, NFR-001, NFR-002 | XNU-576 | `server-panel-webmail.test.ts` | [x] |
| T-002 | Asks, action, and screen | FR-001 to FR-004, FR-006 | XNU-576 | Local panel | [x] |
| T-003 | Laboratory that receives sample messages | FR-005 | XNU-576 | `panel-dev.sh` | [x] |
| T-004 | Panel drill of the screen | AC-001.1 to AC-006.1, NFR-003 | XNU-576 | `panel-mail-drill.sh`, run by `ci-panel.sh` | [x] |
| T-005 | Reception in production | FR-005, FR-021 to FR-023 | XNU-576 | `server-setup.test.ts`, `setup-drill.sh`; then a real message after the records | [ ] |
| T-006 | Folders, marks, compose, reply all, forward, with the screens of the reference template | FR-008 to FR-011 | XNU-576 | `server-panel-webmail.test.ts`; local panel | [x] |
| T-007 | Spam, rich text, and attachments | FR-012 to FR-014 | XNU-576 | `server-panel-webmail.test.ts`; local panel | [x] |
| T-008 | Accounts, mail program, suspects and indicators | FR-015 to FR-018 | XNU-576 | `server-panel-webmail.test.ts`; `panel-mail-drill.sh` | [x] |
| T-009 | The panel watches the mail service | FR-019 | XNU-576 | `server-panel-webmail.test.ts` and the lab | [x] |
| T-010 | The receiving process is watched | FR-020 | XNU-576 | `server-panel-webmail.test.ts`; `panel-mail-drill.sh`; the lab with the program frozen | [x] |
