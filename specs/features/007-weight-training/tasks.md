# Tasks 007: Weight training

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-06

Do not start these tasks until the owner sets spec 007 to Approved. Decision 0007 forbids Linear issues before that approval. This file only traces requirements to tests.

Write each test before the code that makes it pass. Check a box only when its verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Tests for program fields, retirement, detached copy, catalog rename, and a hand-built routine | FR-001, FR-002, AC-001.1, AC-001.2, AC-002.1, AC-002.2, AC-002.3 | — | Tests fail without the use cases |
| T-002 | `Program`, `StartProgram`, and `Routine` | FR-001, FR-002 | T-001, T-029 | T-001 passes and the training schemas exist |
| T-003 | Tests for set fields, refused RPE and bounds, empty completion, draft exclusion, and the 24-hour job | FR-003, AC-003.1, AC-003.2, AC-003.3, AC-003.4, AC-003.5 | T-002 | Tests fail without the session |
| T-004 | `TrainingSession`, `Set`, and the draft job | FR-003 | T-003, T-029 | T-003 passes and the training schemas exist |
| T-005 | Tests for previous set, volume, muscleless exclusion, Epley 120.0, and warm-up excluded from best load | FR-004, AC-004.1, AC-004.2, AC-004.3, AC-004.4, AC-004.5 | T-004 | Tests fail without the queries |
| T-006 | `PreviousSet`, `MuscleVolume`, `Epley`, `PersonalRecord` | FR-004 | T-005 | T-005 passes |
| T-007 | Tests for the suggestion, accept, dismiss, and no write on complete | FR-005, AC-005.1, AC-005.2, AC-005.3, AC-005.4, AC-005.5 | T-006 | Tests fail without `LoadSuggestion` |
| T-008 | `LoadSuggestion` | FR-005 | T-007 | T-007 passes |
| T-009 | Tests for defaults, preference edits, rest, plates, and empty client storage | FR-006, NFR-002, AC-006.1, AC-006.2, AC-006.3, AC-006.4, AC-006.5 | T-004 | Tests fail without the preferences |
| T-010 | `TrainingPreferences` and `PlateBreakdown` | FR-006 | T-009 | T-009 passes |
| T-011 | Tests that training weight writes and updates the spec 001 record | FR-007, AC-007.1, AC-007.2 | T-004 | Tests fail without `LogTrainingWeight` |
| T-012 | `LogTrainingWeight` | FR-007 | T-011 | T-011 passes |
| T-013 | Tests for the post, follow, comment, reaction, absent leaderboard, revoke, comment deletion, a block that survives a new code, lifting that block, the comment and follow rate limits, escaped text, and no member search | FR-008, AC-008.1, AC-008.2, AC-008.3, AC-008.4, AC-008.5, AC-008.6, AC-008.7, AC-008.8, AC-008.9, AC-008.10, AC-008.11, AC-008.12, AC-008.13 | T-004 | Tests fail without the feed |
| T-014 | `SessionPost`, `Follow`, `Comment`, `Reaction` | FR-008 | T-013 | T-013 passes |
| T-015 | Tests for `noindex`, sitemap omission, labeled conflict, launch switch, title-only program page, password and audit on the switch, and a visitor without an account | FR-009, AC-009.1, AC-009.2, AC-009.3, AC-009.4, AC-009.5, AC-009.6 | T-002 | Tests fail without the public read |
| T-016 | `LaunchSwitch` and the public exercise and program pages | FR-009 | T-015, T-029 | T-015 passes and the training schemas exist |
| T-017 | Tests for upsert, operator skip, session-row rejection, deny list, muscleless exercise, and refused member publish | FR-010, AC-010.1, AC-010.2, AC-010.3, AC-010.4, AC-010.5, AC-010.6 | T-002 | Tests fail without the importer |
| T-018 | `ProgramImporter` | FR-010 | T-017, T-029 | T-017 passes and the training schemas exist |
| T-019 | Tests for member denial, share default, share toggle, member without an account, export, deletion of the last account, deletion of one member while the group remains, and log redaction | FR-011, NFR-001, NFR-002, AC-011.1, AC-011.2, AC-011.3, AC-011.4, AC-011.5, AC-011.6, AC-011.7 | T-004, T-014 | Tests fail without the guards |
| T-020 | Share flag, export contents, deletion, and log redaction | FR-011 | T-019 | T-019 passes |
| T-021 | Test that 02:30 UTC in a +3 group stays on the ending local day | FR-012, AC-012.1 | T-004 | Test fails without the group clock |
| T-022 | Session day from the group time zone | FR-012 | T-021 | T-021 passes |
| T-023 | Tests for operator edit, retire, and denied member session | FR-013, AC-013.1, AC-013.2, AC-013.3 | T-018 | Tests fail without the editor |
| T-024 | Backoffice program and exercise use cases | FR-013 | T-023 | T-023 passes |
| T-025 | Test that record and suggestion copy is not a prescription | FR-014, AC-014.1 | T-008 | Test fails without the notice |
| T-026 | Notice on the record and suggestion screens, English and Portuguese | FR-014, NFR-005 | T-025 | T-025 passes in both languages |
| T-027 | WCAG check of the new screens | NFR-004 | T-016, T-026 | Automated check and the review note |
| T-028 | Coverage of the training production code and the architecture import test | NFR-003, NFR-006 | T-020, T-024 | Suite report at 99%; domain imports no client |
| T-029 | Schema files for the training entities in spec 004, before any training row is persisted. The catalog test includes them and excludes the personal record, the muscle volume, and the Epley estimate | 004/FR-001, 004/FR-002 | T-001 | `apps/model/src/read-schemas.test.ts` lists the new entities and no training row exists before this task |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009
- [ ] T-010
- [ ] T-011
- [ ] T-012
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
- [ ] T-029

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
