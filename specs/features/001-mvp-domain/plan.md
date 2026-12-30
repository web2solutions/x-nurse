# Plan 001: MVP domain

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-22

The client is the TypeScript Ionic + Vite application described in decision 0001. Each slice in `apps/client` only renders and calls the contract. The spec 001 rules are enforced by the backend of spec 002. This plan creates no behavior the spec does not ask for.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 001 is Approved. This plan implements no code. |
| II. Spec is source of truth | Pass | Screens and copy follow the spec. The server refuses whatever the client lets through. |
| III. Testable requirements | Pass | Each FR points to a slice unit test or a flow end-to-end test. |
| IV. Traceability | Pass | The table below cites FR and NFR. |
| V. Explicit uncertainty | Pass | The spec has no open question. |
| VI. Health data is sensitive | Pass | The client keeps no health data outside the session. Files upload through a short-lived link issued by the backend. |
| VII. Simplicity | Pass | One client codebase for web, PWA, and stores. |
| VIII. Decisions are recorded | Pass | Decisions 0001 and 0002. |
| IX. Public artifacts stay neutral | Pass | No reference product is named. |

## 2. Approach

The client organizes code by slice: identity, profile, group, catalog, inventory, protocol, schedule, progress, simulator, calculator, comparison, order, news, affiliate, feedback, and sharing. Fixed texts live in `packages/i18n`, in English and Portuguese. The chosen language does not rewrite text the person typed.

Every write sends an `Idempotency-Key`. The session is a short-lived JWT access token, renewed until the person signs out. An e-mail account stops at the confirmation screen until the address is confirmed. Google sign-in skips that screen.

Google sign-in (001/FR-001, AC-001.2; decision 0038): the sign-in and sign-up screens obtain a Google ID token (AC-001.3). The sign-up screen also sends the affiliate code, which counts only when the account is created. The API verifies that token with Google, stores the Google subject on the account, and issues the same session as password sign-in. The client id is public. The client secret stays on the host and is not sent to the browser. Production verification calls Google. Local and CI end-to-end runs point that verification at a tokeninfo stub that lives only in the test process.

The group's initial time zone is the device's at sign-up. Schedule, weight, alert, and displayed expiry dates use the group's time zone.

Map, site sequence, news, and the three photo angles are not locked. There is no price, cap, or checkout.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Identity slice: e-mail and password, Google, sign out | e2e of sign-in and sign-out |
| FR-002 | Profile slice, 500 and 1000 limits | form unit test and e2e of saving |
| FR-003 | Group slice: name, time zone seeded from the device, manual or assume mode on the group; assume closes a pending dose at the end of its local day when the schedule is read (decision 0010) | e2e of both modes |
| FR-004 | Group slice: members, single-use invitation, linked member limited to their own doses and progress | e2e of invitation and of linked member |
| FR-005 | Catalog slice reading only what is published | e2e of search and product sheet |
| FR-006 | Household compounded-product form | e2e |
| FR-007 | Inventory slice, cost in dollars | e2e of recording |
| FR-008 | Reconstitution and item that arrived ready | e2e |
| FR-009 | Edit, duplicate, finished, discard | e2e; discarding keeps the history |
| FR-010 | Protocol slice: draft, active, paused, completed, reuse | e2e |
| FR-011 | Substance form with the frequencies and required days | form unit test and e2e |
| FR-012 | Linkable inventory picker | e2e |
| FR-013 | Client shows the second-cycle refusal | e2e directly against the API and through the screen |
| FR-014 | Item recording creates the ad-hoc cycle or not, depending on the link | e2e |
| FR-015 | Uses per member and copy configuration | e2e |
| FR-016 | Titration phases | e2e |
| FR-017 | Dose adjustment with reason | e2e |
| FR-018 | Schedule regenerated in the group's time zone | e2e that crosses UTC midnight |
| FR-019 | Confirm, edit, reject, undo | inventory e2e |
| FR-020 | Ad-hoc use, retroactive batch, 100-unit syringe | e2e |
| FR-021 | Adherence and inventory coverage | presentation unit test and e2e |
| FR-022 | Site suggestion, which the person can ignore | e2e |
| FR-023 | Day's weight and front, side, and back photos | e2e; a photo does not change the weight |
| FR-024 | Simulator per member, no dose recommendation | e2e |
| FR-025 | Group feed and alert preferences | e2e |
| FR-026 | Free text becomes a proposal; nothing saves without confirmation | e2e |
| FR-027 | Label photo becomes an item proposal through a server-side reader port; poor-image warning; confirm creates the item | e2e (§11, decision 0029) |
| FR-028 | Three calculators; saved calculation in the account | unit test of the local syringe arithmetic and e2e of saving |
| FR-029 | Comparison of two products and inventory mark | e2e |
| FR-030 | Public link with the allowed fields | e2e without a session |
| FR-031 | Fixed notice in catalog, simulator, and calculator | unit test of the notice's presence |
| FR-032 | No cap screen and no refusal by plan | e2e of creation beyond any quantity |
| FR-033 | No checkout | route review and sign-up e2e |
| FR-034 | Order: open, in transit, received, cancelled | e2e of receiving an item |
| FR-035 | Spending by month and by year | e2e |
| FR-036 | News with the five fields, outside and inside the account | e2e |
| FR-037 | Affiliate: code, link, commission at sign-up, payout | e2e |
| FR-038 | Morning, afternoon, and evening windows; member override; protocol points at a window; assume-taken closes at the window end | e2e of confirming and rejecting the window and of the dose closing at the window end |
| FR-039 | Combined injection with site and note | e2e |
| FR-040 | Lab result by photo, PDF, or typed; any confirmed analyte | e2e |
| FR-041 | `packages/i18n` and language switch | e2e of the same flow in both languages |
| FR-042 | Cost in dollars and conversion at the current rate | e2e with a fixed test rate |
| FR-043 | Same client: web, PWA, and store builds | build of the three targets |
| FR-044 | Initial list of eight sites, additions, map, and sequence | e2e |
| FR-045 | Calendar token screen and revocation | e2e of the feed without sign-in |
| FR-046 | Remaining and the low and expired states as read-only | unit test; the client never sends an edited remaining |
| FR-047 | Alert preference: on, window, and lead time | e2e |
| FR-050 | Member cycle estimate stored on the member, not on the compound | unit test of AC-050.1 and AC-050.2; e2e that no order is created |
| FR-051 | Member product record lists citations by class | e2e of AC-051.1, AC-051.2, AC-051.3, and AC-051.4 |
| NFR-001 | Short sessions and links; another group gets not found | isolation e2e |
| NFR-002 | Delete account or member, and succession to the oldest account | e2e |
| NFR-003 | Group clock | UTC-midnight e2e |
| NFR-004 | A proposal never saves on its own | e2e of FR-026 and FR-027 |
| NFR-005 | Validation of weight, volume, dose, and decimal comma | form unit test and contract |
| NFR-006 | 99% target on the production client | suite report |
| NFR-007 | English and Portuguese parity | e2e |

## 4. Data model

The client has no database. The stored model is the one in spec 001, section 8, implemented in plan 002. The device keeps only the language, the session, and form drafts not yet sent. Saved calculations, alert preferences, and everything else live in the account.

## 5. Interfaces and contracts

Screens talk to `/v1/app/*` and, without a session, to `/v1/public/*`, in the formats from `packages/contracts`. An error carries a stable code, a translated message, and, for validation, the fields. The calendar feed is iCalendar. Sharing a protocol or a comparison uses the system share sheet with the text the backend returns, without health data.

## 6. Security and privacy

A linked member requests only their own doses and their own progress. The owner requests the group. Link and calendar visitors receive only the fields in the spec. Photos and lab results upload through a short-lived signed URL. The client sends no health data to an outside model; the server sends only a label image to the extraction model, per §11 and decision 0029. Catalog, simulator, and calculator show that they are organization, not recommendation.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The screen accepts what the rule refuses | The backend refuses and the client shows the error without saving locally |
| Store and web diverge | One codebase; store-specific code stays at the build edge |
| Device time zone differs from the group's | Every domain date uses the group's time zone |

## 8. Decisions

[0001](../../decisions/0001-platform.md) and [0002](../../decisions/0002-backend-backoffice.md).

## 9. Rollout

No flag. The initial catalog enters through the path in decision 0002 before the first production account. Rollback is the client's previous deploy; the versioned contract does not break clients already installed on the same major version.

## 10. XNU-146: deterministic persisted-profile encryption proof

This test-only regression supports FR-002, AC-002.1 and NFR-001 without changing
the approved behavior or the cryptographic implementation. Random base64url
ciphertext can legitimately contain a short profile value such as a birth year;
substring absence therefore cannot establish encryption at rest.

Read the actual persisted envelope in `profile-flow.test.ts`, validate its version,
key identifier and base64url segments, authenticate and open it with
`HealthFieldVault`, and compare the decoded JSON with exactly the six protected
profile fields. Opening that same persisted value with a different master key
under the same identifier must fail. Preserve existing rotation, missing-key,
profile readback and account-isolation checks. Focused PGlite tests exercise fresh
unmodified randomness; normal CI retains the full real-Postgres and browser gates.

## 11. FR-027: the label-photo item proposal (XNU-196, decision 0029)

The photo half of the proposal flow mirrors the free-text half (XNU-192): the
proposal exists only in the response and nothing saves until the person confirms
(NFR-004, 002/T-021's "proposal is not stored" stays true).

- `POST /v1/app/inventory/proposals` takes the image (the same upload shape the lab
  proposal uses) and answers with a proposal contract: the item fields (`productName`,
  `quantityMode`, `totalMg`, `concentrationMgPerMl`, `volumeMl`, `needsReconstitution`),
  a `confidence` flag, an in-process `qualityWarning` when the image looks poor, and
  `saved: false` as a literal. The poor image still processes, per the spec.
- Extraction sits behind a `LabelReaderPort` in the application layer; the adapter is
  environment-configured (decision 0029) and the endpoint fails closed when no
  adapter is configured — never a fabricated proposal.
- The form on the client prefills the item form with the proposal, marks the
  low-confidence fields, and the confirm path is the existing inventory creation
  (`POST /v1/app/inventory`); a closed or discarded proposal writes nothing.
- Verification: unit tests of the field mapping, the quality warning, and the
  fail-closed path; the AC-027.1 e2e drives the real screen against the real API on
  real Postgres with a test adapter at the port, and asserts that no item exists
  until the person confirms.
