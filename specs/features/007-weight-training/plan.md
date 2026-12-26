# Plan 007: Weight training

- **Spec:** [spec.md](spec.md) (Approved by the owner on 2026-12-06)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-12

This plan describes how spec 007 will be built after the owner approves it. It adds no behavior the spec does not ask for. It follows decision 0005 and decision 0007.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The spec is written. Implementation stays blocked until the owner sets it to Approved. |
| II. Spec is source of truth | Pass | Every design element cites a requirement. |
| III. Testable requirements | Pass | Each requirement has acceptance criteria. |
| IV. Traceability | Pass | Tasks cite FR, NFR, and AC ids. |
| V. Explicit uncertainty | Pass | Spec 007 has no open question. |
| VI. Health data is sensitive | Pass | §6. Sharing defaults off. Posts omit loads. |
| VII. Simplicity | Pass | One use-case set. No second training service. The pipeline stays outside the repository. |
| VIII. Decisions are recorded | Pass | Decision 0007. |
| IX. Public artifacts stay neutral | Pass | No benchmark and no reference app is named. The deny list stays outside the repository. |
| X. Linear is the task source | Pass | Issues are not opened until this spec is Approved, as decision 0007 requires. This file only traces the work. |
| XI. Code standard and security | Pass | Classes outside React. Ports are the only interfaces. ASVS Level 2 controls in §6. |

## 2. Approach

Training rules are classes in `packages/domain`. Use cases in `packages/application` take ports for the clock, the member records, the catalog, the deny list, and the job. Adapters in `packages/adapters` implement those ports. React screens call the use cases and own no rule.

`apps/web` is the member surface: program list, routine editor, open session, history, records, suggestion, feed. `apps/site` renders the exercise page and the program page on each request, the same way spec 005 renders a product page, and it reads only the public catalog. `apps/backoffice-web` edits and retires programs and exercises and shows 003/FR-031. `apps/api` exposes `/v1/app/*` to the member, `/v1/admin/*` to operators, `/v1/public/*` to visitors, and `/v1/jobs/training-drafts` to the existing job secret.

The launch switch is one row, default off. Spec 008 reads that same row. This plan does not add a second flag.

A program import is a command over a local file. It does not fetch a catalog host. A deny-list hit aborts before any write.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `Program` | AC-001.1, AC-001.2 |
| FR-002 | `StartProgram`, `Routine` | AC-002.1, AC-002.2, AC-002.3 |
| FR-003 | `TrainingSession`, `Set` | AC-003.1 through AC-003.5 |
| FR-004 | `PreviousSet`, `MuscleVolume`, `Epley`, `PersonalRecord` | AC-004.1 through AC-004.5 |
| FR-005 | `LoadSuggestion` | AC-005.1 through AC-005.5 |
| FR-006 | `TrainingPreferences`, `PlateBreakdown` | AC-006.1 through AC-006.5 |
| FR-007 | `LogTrainingWeight` writing the spec 001 weight record | AC-007.1, AC-007.2 |
| FR-008 | `SessionPost`, `Follow`, `Comment`, `Reaction` | AC-008.1 through AC-008.13 |
| FR-009 | `LaunchSwitch`, public exercise and program pages | AC-009.1 through AC-009.6 |
| FR-010 | `ProgramImporter`, `NameGuard` | AC-010.1 through AC-010.6 |
| FR-011 | Member scope, share flag, export, deletion | AC-011.1 through AC-011.7 |
| FR-012 | Group clock on the session day | AC-012.1 |
| FR-013 | Backoffice program and exercise editor | AC-013.1 through AC-013.3 |
| FR-014 | Notice copy on record and suggestion screens | AC-014.1 |
| FR-015 | `PublicTrainingPages.catalogs()` as the single visibility projection; two public list routes; server-rendered catalog screens and footer links | AC-015.1 through AC-015.4, T-030 through T-032, T-118 |
| NFR-001 | Row scope and encryption already required for doses | AC-011.1, AC-011.2, AC-013.3 |
| NFR-002 | Log redaction and a client-storage scan | AC-006.5, AC-011.6 |
| NFR-003 | Coverage gate | Suite report |
| NFR-004 | WCAG check on the new screens | Automated check |
| NFR-005 | `packages/i18n` keys for every fixed string | One flow in English and Portuguese |
| NFR-006 | Architecture test | Domain package imports no client |
| NFR-007 | Phase B Playwright suite on the Postgres e2e job of CI | Every AC through the real screen, API, and Postgres |

Decision rules that must not be dropped: detached copy, 24-hour draft, the previous set is history and does not fill the next inputs, Epley never writes a load, completion writes the history-backed target and the next set stays empty, bar 10 kg, rest and plates on the server, feed without loads, public pages `noindex` until launch, confirmed values only after launch, change set without media, name guard, no log for a member without an account, group time zone, operator cannot open a session.

## 4. Data model

New tables, all scoped by member except the shared catalog and the launch switch:

- `program`, `program_day`, `program_exercise`. Unique (`source_key`, `external_id`). `operator_edited_at` nullable.
- `routine`, `routine_day`, `routine_exercise`, with snapshotted name and optional `target_load_kg`.
- `training_session` (`draft` or `completed`, `local_day`, `updated_at`), `training_set` (order, name, muscle, load, reps, kind, rpe, superset, rest seconds, plate breakdown).
- `training_preferences` (bar kg, step kg), one per member.
- `follow` (`pending`, `accepted`, `rejected`). Unique pair. No self-pair.
- `session_post`, `session_comment`, `session_reaction`. The reaction unique on (post, member). The read model has no count column.
- `product_launch` one row, `launched` boolean default false.

The weight record stays the spec 001 table. Volume and records are queries, not tables. Provenance values for a program or exercise use the same store as 003/FR-031.

Deleting an account deletes these member rows in the same transaction as 002/FR-017. The draft job deletes drafts whose `updated_at` is older than 24 hours and writes a scheduled-run row.

## 5. Interfaces and contracts

Member routes under `/v1/app`: list and start programs; create and edit routines; open, update, complete, and read sessions; read history, volume, and records; accept or dismiss a suggestion; read and update preferences; log weight; request, accept, reject, revoke, and withdraw follows; publish and withdraw a post; comment; react; read and update the share flag.

Operator routes under `/v1/admin`: edit and retire a program or library exercise; read provenance; set the launch switch (super admin). No session route.

Public routes under `/v1/public`: one exercise, one program, and the exercise and program catalog summaries. Detail responses include `robots` and the labeled values the spec allows. Catalog responses include `robots` and only the identifier and display title or name needed for navigation. The sitemap builder of spec 005 omits all training paths while the switch is off; while it is on, it lists only eligible details and nonempty catalogs.

Job route: `POST /v1/jobs/training-drafts` with the job secret.

Import command: `pnpm import:programs <file>`. Exit non-zero on a deny-list failure, with no write.

Errors use the existing JSON shape. A refused RPE, load, or rep names the field. A denied member record uses the same denial as a record the caller cannot access.

## 6. Security and privacy

- Row-level security by account: every member-owned table carries `account_id` and a policy on `current_setting('app.account_id')`, set in the same transaction as `app.group_id` by the request scope. The API connects as the least-privileged `app_api` login, so the policy applies (PR #14). The owner share path is a separate policy that reads the share flag. Catalog tables are readable by `app_customer` and writable only by `app_operator`.
- Customer tokens do not call `/v1/admin`. Operator tokens do not call member session routes.
- Queries filter by member. The share path is a separate use case that checks the flag and returns sessions only.
- Post reads check an accepted follow. The query never selects load, rest, plates, or RPE for a post.
- Reaction responses select the caller's row only.
- Logs of these routes log the action and the record id, not the body.
- The deny list path comes from the environment, as in spec 006. A missing list fails the import before a write.
- Public pages set `noindex` while the switch is off. They never receive a member token's session body.
- Encryption at rest follows the health-field control already required for doses.

## 10. Prerequisites and delivery

The training feature runs on the real stack, not on a demo (AGENTS.md section 9):

- S1 gives the member identity and the operator session; S3 gives members, the group time zone, and the spec 001 weight record table that FR-007 writes; S2 gives the site rendering from the API and the seed; 002 gives the job runner for the draft clean-up.
- Tasks T-001 to T-029 build and unit-test the rules. Tasks T-101 to T-107 add the tables, repositories, routes, contracts, and screens. Tasks T-110 to T-117 prove every acceptance criterion with Playwright on Postgres. A rule task is checked only when its end-to-end task passes.
- The launch switch and the share flag are added by T-101 and reused by spec 008.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A suggestion is read as a prescribed load | FR-005 writes the target when the session is completed, from that session's history only. FR-014 labels it. The next set starts empty. |
| A post leaks a load | The post query does not select those columns. AC-008.1. |
| A public page indexes an unconfirmed nutrient or a benchmark name | `noindex` until launch. Name guard on the file. No source key in the public body. |
| An import rewrites a started routine | The copy has no foreign key to the program. AC-002.2. |
| The feature ships as domain rules without a real screen, API, or table | Phase B tasks and NFR-007: each acceptance criterion closes only with a Playwright test on Postgres. |
| A draft inflates a record | Drafts are filtered out of every derived query. The job deletes them. |
| A catalog links a hidden detail or leaks an import identifier | One application projection controls catalog and sitemap visibility; list contracts contain only public id and display text. T-030 and T-118 cover retirement, launch, empty catalogs, and forbidden fields. |

## 8. Decisions

Decision 0007. Decision 0005 for the three web apps and the hexagonal core.

## 9. Rollout

No feature flag beyond the launch switch, which ships off. Migrations add the tables and do not backfill sessions. Rollback drops the new tables and leaves the spec 001 weight record. The program file is not required for the member to build a routine by hand.

### Import rejection evidence isolation (XNU-142)

007/AC-010.3 remains unchanged. Its acceptance test must measure the rejected import itself,
not compare database-wide session counts around a later empty import while other workers
create sessions. Use a uniquely named, disposable test database for this CLI-only criterion,
with the existing migrations and the same database roles as the real harness. Refuse a
database that is not identified as test-only, and close connections and remove it in a
`finally` block. Verify the rejection report, no imported program, and no created session
immediately after the rejected import. Verify the empty import separately. An unrelated
member session created through the real API during the observation window must not affect
these assertions. Other acceptance tests remain parallel and production code is unchanged.

### XNU-363 · Stable catalog layout evidence

For T-118 and NFR-004, seed long names eligible before and after launch.
Measure the actual catalog card and viewport with normal motion, then use
the same page with reduced motion for a stable screenshot and a second
width check. Use distinct pages at their final widths so moving from mobile
to desktop does not resize a live 3D scene. Wait for the heading, card and fonts.
Retain both captures, the original test identifier and its 60-second budget.
