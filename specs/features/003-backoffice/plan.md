# Plan 003: Backoffice

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-26

This plan describes how the approved backoffice spec is built. It adds no behavior the spec does not ask for. The UI stack is decision 0002: React, Vite, TypeScript, and shadcn, desktop only.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 003 is Approved. This plan does not implement code. |
| II. Spec is source of truth | Pass | Screens mirror §6.1. The backend remains the authority. |
| III. Testable requirements | Pass | Each requirement names a unit or end-to-end test. |
| IV. Traceability | Pass | The table cites FR and NFR ids. |
| V. Explicit uncertainty | Pass | Spec 003 has nothing left open. |
| VI. Health data is sensitive | Pass | Health fields render masked until a justified reveal. |
| VII. Simplicity | Pass | One desktop app, no store build, no second backend. |
| VIII. Decisions are recorded | Pass | Decision 0002. |
| IX. Public artifacts stay neutral | Pass | No reference product is named. |

## 2. Approach

`apps/backoffice` is a separate origin from the customer app. It has no service worker and no store target. It calls only `/v1/admin/*`. The route table hides links the role cannot use, and every mutation still depends on the backend rejecting a forged call.

Sign-in is e-mail and password. TOTP is mandatory for support and super admins and optional for the other roles. Thirty minutes without a request returns the operator to sign-in. Destructive actions ask the operator to type the target name or e-mail. Catalog, guides, and news move draft to published. One editor publishes alone. Each publication keeps a version that can be restored as a new draft.

The home dashboard shows only the aggregates in FR-021. Support search shows counts and masked health data. A reveal needs a justification and expires. Affiliate finance moves commissions and payouts through the states in FR-017.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Separate origin; customer sign-in rejected | End-to-end |
| FR-002 | Sign-in, role-based TOTP, 30-minute idle timeout | End-to-end |
| FR-003 | Route guards from §6.1 plus backend errors | Test a hidden action called directly |
| FR-004 | Operator invite, roles, deactivate; last super admin blocked | End-to-end |
| FR-005 | Catalog list with type, category, and state filters | End-to-end |
| FR-006 | Draft editor and solo publish with validation | End-to-end of a missing required field |
| FR-007 | Guide editor with English and Portuguese preview | End-to-end; one language cannot publish |
| FR-008 | Archive action | End-to-end; existing stock items remain |
| FR-009 | Version history and restore as a new draft | End-to-end of AC-009.1 |
| FR-010 | News draft, schedule, publish, withdraw, both languages; the entry keeps its last withdrawn version, and the public read ignores versions up to it (AC-010.2) | End-to-end |
| FR-011 | Account search; health fields masked | End-to-end |
| FR-012 | Reveal dialog with justification and a timer | End-to-end; audit row exists |
| FR-013 | Deletion request confirmed by typing the e-mail | End-to-end |
| FR-014 | Resend recovery or confirmation; no password field | End-to-end and a review that no password control exists |
| FR-015 | Feedback inbox: read, resolved, archived, notes | End-to-end |
| FR-016 | Affiliate list | End-to-end |
| FR-017 | Commission and payout actions with reason, date, and external reference | End-to-end of each state |
| FR-018 | Audit query and export | End-to-end |
| FR-019 | Job status and re-run | End-to-end |
| FR-020 | Rate history and manual rate with reason | End-to-end |
| FR-021 | Aggregate dashboard | End-to-end of AC-021.1 |
| FR-022 | Confirm dialog; type-to-confirm on destructive actions. In the recipe review, an undo in place of the dialog for approve and correct, and a dialog without typing for a refusal (037/FR-009, FR-010) | Unit test of the dialog, e2e of 037 |
| FR-023 | `packages/i18n` for the backoffice | End-to-end in English and Portuguese |
| FR-024 | Terms and privacy publish; customer app blocks until acceptance | End-to-end across both apps |
| FR-031 | Provenance list of every contributing value, confirmation, and the open conflict list. No member log | End-to-end of AC-031.1, AC-031.2, and AC-031.3 |
| NFR-001 | `noindex`, separate cookie site and domain | Header and domain check |
| NFR-002 | Success toast only after the audit response | Test that a failed audit does not show success |
| NFR-003 | Chrome, Firefox, Safari, Edge, two latest desktop releases | End-to-end per browser |
| NFR-004 | 99% line coverage of backoffice production code | Suite report |
| NFR-005 | WCAG 2.1 AA | Automated check and manual review |
| NFR-006 | No IP allowlist and no VPN gate | Configuration review |

## 4. Data model

The backoffice stores nothing of its own. Operators, roles, catalog versions, audit, rates, and job runs are tables owned by plan 002. The browser keeps only the operator session.

## 5. Interfaces and contracts

Screens use the admin schemas in `packages/contracts`. The dashboard endpoint returns counts only. Reveal returns plaintext for a limited time and writes an audit row first. Export of a large audit is requested, generated in the background, and announced when ready.

## 6. Security and privacy

Customer cookies are not sent to this origin. Catalog editors and affiliate finance have no reveal action. Support and super admin reveal only with a justification. The last super admin cannot be removed. Session idle time is 30 minutes. There is no IP allowlist and no VPN requirement.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A hidden button is not a security boundary | Backend role check is the test that must fail closed |
| Two editors save one draft | The second save is told the draft changed |
| Health data appears on the dashboard | AC-021.1 fails the build if a name, e-mail, or health field is present |
| Hosted migrate runs before the new API is serving | `group_exports_auth` stays `USING (true)` in this release so the published `consume` still finds a valid download. This branch's `consume` sets `app.export_token`. A later migration tightens the policy after that API is serving (002/FR-031). |

## 8. Decisions

[0002](../../decisions/0002-backend-backoffice.md).

## 9. Rollout

Deploy the backoffice origin only after `/v1/admin` from plan 002 is up. No feature flag. Rollback is the previous static deploy. Operator accounts are invited by the first super admin, seeded outside the customer sign-up path.

### Operator activity and route-check regression (XNU-143)

Restore 003/FR-002 and 003/AC-002.3 without changing the session policy. The session
provider's actions keep stable identities while countdown expiry changes; checking a
route must not schedule another check merely because its successful response refreshed
the countdown. Successful authenticated API activity still refreshes the displayed
deadline, each route transition still asks the server, and the server remains the source
of truth for expiry. Do not remove effect dependencies, add polling/throttling, or change
TOTP, in-memory storage, reload or sign-out behavior.

First prove the feedback loop with a real signed-in browser, API and isolated Postgres.
Observe a bounded idle interval with no repeated background session checks, then verify
that navigation still checks and actual catalog activity refreshes the server session and
countdown. Move only that test operator's persisted last-use time beyond 30 minutes and
prove that the next route check receives the real 401 and returns to sign-in. Re-run the
existing operator authentication and backoffice acceptance suites to preserve the other
session and second-factor rules.

### Reload keeps the operator session (XNU-320)

003/FR-033. After a successful sign-in, the API sets an HttpOnly renewal cookie on the
backoffice origin. The access token stays in memory. On load, the backoffice renews from
that cookie, receives a new access token, and the server replaces the renewal credential.
A reload then opens the same screen. Sign-out clears the cookie. Thirty idle minutes still
end the session, and a role that requires a second factor still enrolls or checks it before
the cookie is set. The professional area is XNU-321 and is not part of this change.

### Acceptance evidence after the catalog import (XNU-229, XNU-357)

Exercise the customer and operator boundaries with a confirmed customer account, an
editor session and first-time support enrollment (T-101 and T-102). Check the menu,
direct navigation and API separately (T-104). For T-129, reuse the provenance screen's
own session to read the product and reject access to personal records. Require the
expected authorization status so an unavailable route or server error fails the test.
Keep language coverage and remaining role checks open until every area has evidence.

For T-107, stage edits to a published half-life in an operator-only table.
An explicit deletion has a row with a null value. Operator reads and provenance
use the staged value. Confirming a changed half-life counts as an operator edit
so that a later import cannot activate it. The simulator and public and household
catalogs keep reading the active product. On publication compare the immutable candidate snapshot to
the active product under a row lock. A seeded product already has an active value
even if its publication history is empty. Reject superseded versions. Clear only
the matching draft, keeping any newer edit for the next publication.
When a guide has a half-life scalar, project the active value into that field,
including an explicit removal. Keep the key absent on guides without it. This
prevents an imported scalar from restoring an obsolete chart. Preserve the
original guide and contribution in the private catalog. Check the chart before removal in
a browser, including the repeat-view control and consistent server and client
rendering of the SVG path.
Write only the changed half-life to the audit log in the same transaction as the
published lifecycle change. Keep the original access audit separate. A rejected
publication, a draft edit or an unchanged value must not record a half-life change.
If audit insertion fails, roll back activation and discard the attempted version so
a retry compares against the last publication. Check the public page, the restored
version and the audit rows (AC-006.2 half-life).
The separate AC-006.2 for missing shelf-life days still has its own refusal test.

### Remaining operator routes and account search (XNU-229)

Test the four roles against each operator area using the published role matrix, the
actual menu, direct navigation and API reads. Verify Portuguese and English headings.
Keep the restrictions for the training, food and professional modules defined by
their own specs. Do not edit customer modules.

For FR-011, a name must select only the account linked to that member in the account's
group. Match literal text, including LIKE metacharacters, through the existing operator
role. Keep the summary free of names and health values. For FR-006 and FR-008, exercise
the six product types, reject a missing type before persisting a draft, and archive a
product already held in stock. The old item must remain readable and the new-item
picker must omit the archived product.

XNU-359 covers the internal harm-control editor. Its context list, context write
and stack mark require catalog editing permission, matching the guarded area.
Apply the operator gate before storage, including for direct calls. Record only the
operation and the authorization decision, never the submitted context. Public reads
continue to use their existing publication filters.

Use the complete product type list for filtering (FR-005), including blends. Match
the selected category by its identifier alongside the type, lifecycle and search text.
Count only matching rows. Keep product type required at input, in storage and at
publication. Destructive confirmations require exact input and clear it on completion.

### Confirming operator writes in both languages (XNU-229, XNU-360)

For FR-022, ask for the specific action and target after local validation and
before the first write. Use the shared confirmation dialogs. A destructive
operation, including retirement, suspension or removal, requires an exact
target. Cancel the pending decision on dismissal, navigation or unmount.
Never carry it across saves or retries. Keep authentication, session checks,
reads and WebRTC signaling separate from operator edits. Confirm attendance
creation and the explicit choice to record before any recording can be saved.

For FR-023, translate the invitation and remaining fixed labels and messages.
Do not translate user input. Exercise both languages and a rejected save,
cancel and retry through the browser. Check requests and persisted data.

### Optional operator factor (XNU-235, FR-002)

Only a signed-in operator with an enrolled optional factor gets the removal command
in the account bar. Show the consequences in the chosen language, require password,
one-time code and exact e-mail confirmation, and show an explicit success or refusal.
Apply the session, notice and transaction rules of 002/FR-028 through FR-030.

### XNU-229 integrated acceptance check

Exercise AC-023.1 on every operator area. Check a fixed label within the page as
well as the heading in Portuguese, English and Portuguese again. A heading alone
cannot detect a failed translation on Feedback. Keep the independent permission
matrix and verify AC-022.1 with the existing destructive workflows against
PostgreSQL. Record coverage separately from browser acceptance.
