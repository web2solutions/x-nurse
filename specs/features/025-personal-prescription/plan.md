# Plan 025: Personal prescription suggestions

- **Spec:** [spec.md](spec.md) (Implementing)
- **Status:** Implementing
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-24

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | This spec is Approved before code. |
| II. Spec is source of truth | Pass | Conflicting specs are amended in the same change. |
| III. Testable requirements | Pass | Each FR has an AC. |
| IV. Traceability | Pass | Tasks name the IDs. |
| V. Explicit uncertainty | Pass | Section 11 is closed. |
| VI. Health data is sensitive | Pass | Suggestion, acceptance, Coach consent, and operator limits are stated. |
| VII. Simplicity | Pass | One suggestion record and one Coach link. |
| VIII. Decisions are recorded | Pass | 0036 and 0037. |
| IX. Public artifacts stay neutral | Pass | No external product is named. |

## 2. Approach

The platform suggestion is computed on read from the member's target, diet, training plan, protocols, and catalog. Coach and professional suggestions are stored rows with author, member, body, and state. Acceptance is one use case, `AcceptPrescription`, over a unit-of-work port: the adapter takes an advisory lock per member, then locks the suggestion row, and runs the diet, plan, and protocol writes and the acceptance record in one transaction; a refusal rolls all of it back. The Coach link is a consent table, not a move of the client's household group. Professional accounts gain kind, country, and authority, and they start from an operator invitation.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 to FR-008 | Platform suggestion read and member acceptance | API test and e2e |
| FR-009 to FR-013 | Coach invite, consent, supervision | API test and e2e |
| FR-014 to FR-016 | Operator invitation and credential | API test and e2e |
| FR-023 to FR-025, NFR-004 | `AcceptPrescription`, `SuggestionBodyCodec`, `body_sealed` column, refusal notice | Use-case test, route test, store test, and e2e |
| FR-017 to FR-022 | Professional suggestion, history, isolation | API test and e2e |

## 4. Data model

- `coach_links`: coach account, client account, e-mail, state, consent time.
- `prescription_suggestions`: member, author kind, author id, sealed body, state. The body gains `substance` and `protocolId`; `protocolId` is set only by the platform. `body` stays nullable for rows written before decision 0040.
- `professional_accounts`: kind, country, authority, and the single-use invitation link.
- `nutrition_grants`: the accepted credential snapshot includes kind, country, and authority.

## 5. Interfaces

- `GET /v1/app/prescriptions` member reads open suggestions and the platform suggestion.
- `POST /v1/app/prescriptions/:id/accept` and `/dismiss`. Accept sends `parts` and the `version` that the board returned; a different stored version answers 409 `suggestion_changed`.
- `POST /v1/app/coach/clients` invite; `POST /v1/app/coach/clients/:id/consent` client consents; `POST /v1/app/coach/clients/:id/suggestions`.
- `POST /v1/professional/people/:id/suggestions`.
- `POST /v1/admin/professional-invitations`, with resend and revoke.
- Public `POST /v1/professional/sign-up` refuses.

## 6. Risks

| Risk | Mitigation |
| --- | --- |
| Suggestion writes records | Read path has no write; e2e compares records before and after. |
| Coach reads without consent | Consent check returns not found. |
| A dose reaches another member or substance | Match by member and substance; refuse when more than one matches. |
| The migration runs before the API that uses it | The migration only adds; older rows are sealed by the API, in batches, as boards are read. |
| The open platform suggestion is recomputed between the read and the acceptance | The version of the shown content must match the stored one. |
| Two board reads lock rows of each other while older rows are sealed | The batch runs in its own transaction, after the member's row is written. |
| Operator sees health data | Listing returns credential fields only. |
