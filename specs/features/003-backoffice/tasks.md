# Tasks 003: Backoffice

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-11-29

Start after 002/T-024. Write the test before the screen. Check a box only when that verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Separate Vite origin, `noindex`, no shared cookie or domain, no IP allowlist, no VPN | FR-001, NFR-001, NFR-006 | 002/T-024 | Customer sign-in is denied; header and domain check |
| T-002 | Operator sign-in, optional TOTP, 30-minute idle timeout | FR-002 | T-001 | e2e; idle session must sign in again |
| T-003 | English and Portuguese for every screen | FR-023 | T-001 | e2e of one flow in each language |
| T-004 | Route guards from §6.1; forged call still fails on the backend | FR-003 | T-002 | Direct call as catalog editor to reveal is rejected |
| T-005 | Invite, grant, remove, deactivate; last super admin cannot be removed | FR-004 | T-004 | e2e |
| T-006 | Confirm dialog; destructive actions require typing the target | FR-022 | T-001 | Unit test of the dialog |
| T-007 | Catalog list, draft, solo publish, bilingual guide, archive, version restore | FR-005, FR-006, FR-007, FR-008, FR-009 | T-004 | e2e of AC-006.1, AC-007.1, and AC-009.1 |
| T-008 | News draft, schedule, publish, withdraw, both languages | FR-010 | T-007 | e2e |
| T-009 | Account search with masked health data | FR-011 | T-004 | e2e; health value is not in the first payload |
| T-010 | Justified, time-limited reveal, audited before success | FR-012, NFR-002 | T-009 | e2e; failed audit does not show success |
| T-011 | Deletion request confirmed by typing the e-mail | FR-013 | T-009 | e2e; group succession matches 001/NFR-002 |
| T-012 | Resend recovery and confirmation; no password field | FR-014 | T-009 | e2e; review finds no password control |
| T-013 | Feedback inbox: read, resolved, archived, notes | FR-015 | T-004 | e2e |
| T-014 | Affiliate list and commission and payout actions | FR-016, FR-017 | T-004 | e2e of each state |
| T-015 | Audit query and background export | FR-018 | T-010 | e2e |
| T-016 | Job status, re-run, rate history, manual rate with reason | FR-019, FR-020 | T-004 | e2e |
| T-017 | Aggregate dashboard with no name, e-mail, or health data | FR-021 | T-004 | e2e of AC-021.1 |
| T-018 | Publish terms and privacy; customer app blocks until acceptance | FR-024 | T-004, 001/T-003 | e2e across both apps |
| T-019 | Desktop e2e on the two latest Chrome releases | NFR-003 | T-007 | One run on each of the two latest desktop Chrome releases |
| T-020 | WCAG 2.1 AA | NFR-005 | T-007 | Automated check and the manual review note |
| T-021 | 99% line coverage of backoffice production code | NFR-004 | T-002 | Suite report |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012
- [x] T-013
- [x] T-014
- [x] T-015
- [x] T-016
- [x] T-017
- [x] T-018
- [x] T-019
- [x] T-020
- [x] T-021

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
