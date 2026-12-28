# Plan 033: Professional clinic

- **Spec:** [spec.md](spec.md) (must be `Approved`)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-28

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec is Approved; code follows the owner approval of 2026-12-25 |
| II. Spec is source of truth | Pass | Plan covers only spec 033 |
| III. Testable requirements | Pass | Each AC is Given/When/Then |
| IV. Traceability | Pass | Tasks name 033/FR and 033/AC |
| V. Explicit uncertainty | Pass | Section 11 is empty |
| VI. Health data is sensitive | Pass | Writes stay inside the grant; suggestion is not acceptance |
| VII. Simplicity | Pass | Reuse member nutrition instruments; no second chart model |
| VIII. Decisions are recorded | Pass | 0061; grant write is stated in the spec |
| IX. Public artifacts stay neutral | Pass | No external product is named |

## 2. Approach

The clinic screens stay on the customer session. Dashboard, list, chart, and attendance share the professional frame and the shell language.

The chart stops dumping granted JSON into lists. Each section mounts the member instrument in a professional mode: read the patient's stored view, and when FR-009 allows, write through professional routes that reuse the member nutrition use cases under the grant.

`professional_may_read` stays the read gate. A matching write gate requires an approved professional, a grant in force, and the section. The write inserts a history row with the section, as reads already do. RLS stays forced.

The suggestion form gains a unit and the existing non-acceptance sentence. Attendance keeps WebRTC rules and takes clinic chrome plus locale copy.

The live frontend proof keeps its three-section grant to verify that ungranted sections stay
absent. A separate, member-confirmed five-section grant drives the complete write flow;
the shared fixture does not silently broaden every professional's access.

Illustrations come from the existing customer SVG art and the body figure. No new palette.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Dashboard cards and empty art | Playwright AC-001.1, AC-001.2 |
| FR-002 | Patient list and name filter | Playwright AC-002.1 |
| FR-003 | Chart header and granted tabs | Playwright AC-003.1 |
| FR-004 to FR-008 | Section instruments | Playwright AC-004.1 to AC-008.1 |
| FR-009 | Professional write routes and grant gate | API + Playwright AC-009.1 to AC-009.4 |
| FR-010 | History insert on write | Playwright AC-010.1 |
| FR-011 | Suggestion form | Playwright AC-011.1, AC-011.2 |
| FR-012 | Attendance chrome and locale | Playwright AC-012.1 |
| FR-013 | Failure and empty states | Playwright AC-013.1 |
| FR-014 | Figure hidden; text remains | Playwright AC-014.1 |
| FR-015 | Locale copy | Playwright AC-015.1 |

## 4. Data model

- No new health table. Writes land on the member's existing nutrition rows.
- `nutrition_grant_reads` records writes as well as reads, with the section and time.
- Sealing of health fields stays on the member row.

## 5. Interfaces and contracts

- Existing `GET /v1/professional/people/:id/:section` remains the read.
- New writes under `/v1/professional/people/:id/...` for each granted section, refused as not found when the grant does not allow them.
- Suggestion stays `POST /v1/professional/people/:id/suggestions`.

## 6. Security and privacy

Authorization is the customer access credential plus approved registration plus grant in force plus section. The database enforces the grant. History write failure fails the mutation. Operators still do not read the chart.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Member instruments assume the signed-in member is the subject | Professional mode takes the granted view and never calls the member's own write routes |
| Concurrent member and professional edits | Last successful write wins; history names the actor |
| 021/AC-024.2 currently expects a refused diary write | Spec 033 reverses that criterion; the old test is rewritten to the new grant rules |

## 8. Decisions

- [0061](../../decisions/0061-bilingual-site-and-customer-area.md)

## 9. Rollout

No feature flag. Existing grants keep their sections. Writes open only after this spec is implemented.
