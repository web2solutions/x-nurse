# Tasks 001: MVP domain

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-11-29

The client starts only once the 002/T-003 contract exists. Each flow's test is written before its screen. Check a box only when its verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Ionic + Vite shell, PWA, and both store targets, with no checkout | FR-043, FR-033, NFR-006 | 002/T-003 | Web, PWA, and store builds; no payment route |
| T-002 | `packages/i18n` with the same flows in English and Portuguese | FR-041, NFR-007 | T-001 | e2e of the same flow in both languages |
| T-003 | Sign in with e-mail, confirm before use, Google, and sign out | FR-001 | 002/T-007 | e2e; an unconfirmed account does not get past the confirmation screen |
| T-004 | Profile with its fields and the 500 and 1000 limits | FR-002 | T-003 | e2e; text over the limit is refused |
| T-005 | Group, initial device time zone, manual and assume modes | FR-003, NFR-003 | T-003 | e2e of both modes and of a date that crosses UTC midnight |
| T-006 | Members, single-use invitation, linked member only on their own doses and their own progress | FR-004 | T-005 | e2e; a linked member cannot read the owner's inventory |
| T-007 | Published catalog and household compounded products | FR-005, FR-006 | 002/T-025 | e2e; another group's compounded product does not appear |
| T-008 | Inventory, reconstitution, item that arrived ready, edit, duplicate, finished, discard | FR-007, FR-008, FR-009, FR-046 | T-006 | e2e; a discarded item leaves the grid and the history stays; remaining is not an editable field |
| T-009 | Validation of weight, volume, dose, and decimal comma | NFR-005 | T-008 | unit: 1,5 saves 1.5; weight above 700 kg does not save |
| T-010 | Protocol, frequencies, required days, inventory link, one cycle per substance and member | FR-010, FR-011, FR-012, FR-013, FR-014 | T-008 | e2e; weekly with no day does not enter the schedule; a second cycle is refused |
| T-011 | Several members, copy configuration, phases, dose adjustment | FR-015, FR-016, FR-017 | T-010 | e2e of the adjustment with a reason |
| T-012 | Schedule in the group's time zone, confirm, edit, reject, undo, ad-hoc, and batch | FR-018, FR-019, FR-020 | T-011 | inventory e2e: confirming deducts, undoing restores, rejecting does not deduct |
| T-013 | Adherence, site suggestion, initial list and additions, map, and sequence | FR-021, FR-022, FR-044 | T-012 | e2e; the person can ignore the suggested site |
| T-014 | Routine windows and combined injection with site and note | FR-038, FR-039 | T-012 | e2e of confirming the window and of one shot with two products |
| T-015 | Day's weight and front, side, and back photos | FR-023 | T-006 | e2e; attaching a photo does not change the weight |
| T-016 | Simulator with no dose recommendation | FR-024, FR-031 | 002/T-021 | e2e; organization notice visible |
| T-017 | Feed and alert preference | FR-025, FR-047 | 002/T-019 | e2e; an alert outside the window does not fire |
| T-018 | Proposal from text and from a label photo, saved only on confirmation | FR-026, FR-027, NFR-004 | 002/T-021 | e2e; closing the proposal creates no protocol and no item |
| T-019 | Calculators and saved calculation in the account | FR-028, FR-031 | T-003 | syringe unit test; e2e of a calculation that reappears on another device of the same account |
| T-020 | Compare two products | FR-029 | T-007 | e2e; the inventory item comes marked |
| T-021 | Protocol link and calendar token, with revocation | FR-030, FR-045 | 002/T-022 | e2e without a session; revoked does not open |
| T-022 | Order in the four states and the period's spending | FR-034, FR-035, FR-042 | 002/T-020 | e2e; receiving creates arriving inventory; the screen shows dollars and reais |
| T-023 | News with the five fields, public and inside the account | FR-036 | 002/T-022 | e2e of both feeds |
| T-024 | Affiliate: code, link, commission at sign-up, payout | FR-037 | 002/T-026 | e2e; sign-up through the link creates a pending commission |
| T-025 | Lab result by photo, PDF, or typed; any confirmed analyte | FR-040, NFR-001 | 002/T-015 | e2e; reading does not save on its own and carries no course of action |
| T-026 | No refusal by plan and no checkout | FR-032, FR-033 | T-008 | e2e creates beyond any former cap quantity |
| T-027 | Delete account, succession, and delete member | NFR-002 | 002/T-023 | e2e; with two members the oldest account becomes owner |
| T-028 | 99% coverage of the production client | NFR-006 | T-002 | suite report |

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
- [ ] T-013
- [ ] T-014
- [ ] T-015
- [ ] T-016
- [ ] T-017
- [ ] T-018
- [ ] T-019
- [ ] T-020
- [ ] T-021
- [ ] T-022
- [ ] T-023
- [ ] T-024
- [ ] T-025
- [ ] T-026
- [ ] T-027
- [ ] T-028

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
