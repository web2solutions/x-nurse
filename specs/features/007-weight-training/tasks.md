# Tasks 007: Weight training

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-12

The owner approved spec 007 on 2026-12-06. Linear tracks the work (team XNU, label "007 Weight training"); Linear wins when it and this file disagree about the work. This file traces requirements to tests.

**Definition of done (AGENTS.md section 9).** A task in the first table proves a rule with a unit test. That is a step, not a delivery. A box in the first table is checked only when the Phase B end-to-end task that covers its acceptance criteria passes: a Playwright test drives the real screen, through the real API, against real Postgres. No task may read fixtures, keep member data in memory, or return hardcoded data at run time.

**Prerequisites.** Phase B needs the real-product slices: S1 (accounts, sessions, and the member identity in the token), S3 (members, the spec 001 weight record table, and the group time zone), S2 (the site rendering from the API and the seed), and the job runner of 002. A Phase B task does not start before its prerequisite is merged.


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
| T-025 | Test that a record is labeled as history and a suggestion as not accepted | FR-014, AC-014.1 | T-008 | Test fails without the notice |
| T-026 | Notice on the record and suggestion screens, English and Portuguese | FR-014, NFR-005 | T-025 | T-025 passes in both languages |
| T-027 | WCAG check of the new screens | NFR-004 | T-016, T-026 | Automated check and the review note |
| T-028 | Coverage of the training production code and the architecture import test | NFR-003, NFR-006 | T-020, T-024 | Suite report at 99%; domain imports no client |
| T-029 | Schema files for the training entities in spec 004, before any training row is persisted. The catalog test includes them and excludes the personal record, the muscle volume, and the Epley estimate | 004/FR-001, 004/FR-002 | T-001 | `apps/model/src/read-schemas.test.ts` lists the new entities and no training row exists before this task |
| T-030 | Failing tests for public catalog visibility, empty states, safe summary fields, and sitemap alignment before and after launch | FR-015, AC-015.1 to AC-015.4 | T-015 | Tests fail without the catalog projection |
| T-031 | Public catalog use case, Zod contracts, typed client methods, controller handlers, and API routes | FR-015 | T-030 | Application, contract, and real-router API tests pass on PGlite |
| T-032 | Server-rendered `/exercicios` and `/programas` pages, active footer links, metadata, empty states, and sitemap entries | FR-015 | T-031 | Typecheck and site tests pass; no fixture or hardcoded catalog data |

## Phase B: end to end

Each task ends with a Playwright test in `e2e/` that runs in the Postgres e2e job of CI. Two members use two browser contexts where a criterion needs them.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-101 | Migrations for the tables of plan §4, with row-level security by account on every member table, grants to `app_customer`, and catalog writes only for `app_operator` | FR-011, NFR-001 | T-029, S1, S3 | PGlite integration test: member B reads none of member A's rows under the policy; migration undo works |
| T-102 | Sequelize repositories for programs, routines, sessions and sets, preferences, follows, posts, comments, and reactions | FR-001 to FR-008, FR-011 | T-101 | Integration tests on PGlite through the repositories |
| T-103 | Routes of plan §5 under `/v1/app`, `/v1/admin`, `/v1/public`, and `/v1/jobs/training-drafts`, with Zod contracts in `packages/contracts` and typed `ApiClient` methods | FR-001 to FR-013 | T-102 | API tests through the real router on PGlite, including denials |
| T-104 | `apps/web` screens: programs, routine editor, open session with rest timer and plate calculator, history, records, suggestion, preferences, weight, follows, and feed. Data only through `ApiClient` and TanStack Query | FR-001 to FR-008, FR-011, FR-012, FR-014 | T-103 | Screens render API data; no fixtures import (architecture ratchet) |
| T-105 | `apps/backoffice-web` program and exercise editor, provenance, and the launch switch with password confirmation | FR-009, FR-013 | T-103, S1 | Operator flow renders API data |
| T-106 | `apps/site` exercise and program pages rendered from `/v1/public`, with `robots` and the sitemap rules | FR-009 | T-103, S2 | Pages render from the API |
| T-107 | `pnpm import:programs <file>` wired to `ProgramImporter` with the deny-list path from the environment | FR-010 | T-018, T-102 | Command writes to Postgres; a deny-list hit writes nothing |
| T-110 | e2e: programs and routines | AC-001.1, AC-001.2, AC-002.1, AC-002.2, AC-002.3, AC-013.1, AC-013.2, AC-013.3, NFR-007 | T-104, T-105, T-107 | Playwright passes on Postgres. Proof: `e2e/training-programs.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-111 | e2e: sessions, sets, preferences, rest, plates, and the local day | AC-003.1 to AC-003.5, AC-006.1 to AC-006.5, AC-012.1, NFR-007 | T-104 | Playwright passes on Postgres; the draft job is called through its route. Proof: `e2e/training-sessions.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-112 | e2e: history, volume, records, suggestion, and labels | AC-004.1 to AC-004.5, AC-005.1 to AC-005.5, AC-014.1, NFR-007 | T-104 | Playwright passes on Postgres. Proof: `e2e/training-history.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-113 | e2e: body weight from training | AC-007.1, AC-007.2, NFR-007 | T-104, S3 | Playwright passes on Postgres; the spec 001 weight row is read back. Proof: `e2e/training-body-weight.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-114 | e2e: follows, posts, comments, reactions, blocks, and rate limits | AC-008.1 to AC-008.13, NFR-007 | T-104 | Playwright passes on Postgres with two members. Proof: `e2e/training-social.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-115 | e2e: public pages and the launch switch | AC-009.1 to AC-009.6, NFR-007 | T-105, T-106 | Playwright passes on Postgres; response headers and sitemap checked. Proof: `e2e/training-public.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-116 | e2e: program import | AC-010.1 to AC-010.6, NFR-007 | T-107, T-104 | Playwright passes on Postgres after the command runs. Proof: `e2e/training-import.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-117 | e2e: privacy, sharing, export, deletion, and logs | AC-011.1 to AC-011.7, NFR-007 | T-104, T-103 | Playwright passes on Postgres; client storage and the API log are inspected. Proof: `e2e/training-privacy.spec.ts`, one test per criterion whose title starts with the AC id; the box stays unchecked until that file is on `main` and green. |
| T-118 | e2e: visitor opens real exercise and program catalogs from the footer, reaches details, sees honest empty states, and observes launch, sitemap, retirement, and forbidden-field rules | AC-015.1 to AC-015.4, NFR-007 | T-032 | Playwright passes through the real screens and API on Postgres. Proof: `e2e/training-catalogs.spec.ts` plus the isolated empty-state proof in `e2e/empty-catalog/empty-catalog.spec.ts`; every AC id is named. |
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
- [x] T-022
- [x] T-023
- [x] T-024
- [x] T-025
- [x] T-026
- [x] T-027
- [x] T-028
- [x] T-029
- [x] T-030
- [x] T-031
- [x] T-032

- [x] T-101
- [x] T-102
- [x] T-103
- [x] T-104
- [x] T-105
- [x] T-106
- [x] T-107
- [x] T-110
- [x] T-111
- [x] T-112
- [x] T-113
- [x] T-114
- [x] T-115
- [x] T-116
- [x] T-117
- [x] T-118

XNU-142 maintains T-116's existing 007/AC-010.3 proof: first reproduce the global-count race
with a real unrelated session, then isolate the rejected CLI import in a uniquely named,
migrated disposable test database. Keep rejection, no-program and no-session assertions;
check the empty import separately and verify cleanup. Run the focused acceptance test and
the training import/session suites with multiple workers against isolated Postgres. This
is a regression correction, not delivery of a new domain feature.

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing Playwright test in Phase B, through the real screen and API against Postgres
- [x] No runtime path of this feature reads fixtures, keeps member data in memory, or returns hardcoded data
- [x] Spec status set to `Done` and `specs/README.md` index updated

XNU-363 maintains T-118 (007/FR-015, NFR-004). Check visible seeded cards
and no horizontal overflow on mobile and desktop in `e2e/training-catalogs.spec.ts`.
Require both screenshots and the full browser gate.
