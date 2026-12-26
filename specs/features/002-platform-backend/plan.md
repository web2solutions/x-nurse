# Plan 002: Platform backend

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-25

This plan describes how the approved backend spec is built. It adds no behavior the spec does not ask for. Technology choices are decision 0002.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 002 is Approved. This plan does not implement code. |
| II. Spec is source of truth | Pass | Every spec 001 rule is a use case. Clients cannot bypass it. |
| III. Testable requirements | Pass | Each requirement names a unit, contract, or end-to-end test. |
| IV. Traceability | Pass | The table cites FR and NFR ids. |
| V. Explicit uncertainty | Pass | Spec 002 has nothing left open. |
| VI. Health data is sensitive | Pass | Envelope encryption, group isolation, audited reveal, deletion. |
| VII. Simplicity | Pass | One hexagonal core, thin Vercel functions, Postgres, pg_cron. |
| VIII. Decisions are recorded | Pass | Decisions 0001 and 0002. |
| IX. Public artifacts stay neutral | Pass | The catalog source is named only in decision 0002. |

## 2. Approach

`packages/domain` holds entities, rules, and use cases. It imports nothing from Vercel, Supabase, Ionic, or HTTP. `packages/adapters` implements ports: Sequelize on Supabase Postgres, object storage, SMTP, Web Push, FCM, APNs, the in-house interpreter, and the PTAX client. `apps/api` is a thin `/v1` function layer with three audiences: `app`, `admin`, and `public`.

Every customer query is filtered by the session group and runs inside a transaction that sets the group for row-level security. A foreign group id answers not found. Writes that touch more than one entity are one transaction. Clients send `Idempotency-Key`; a repeat returns the stored result.

Jobs are scheduled by Supabase `pg_cron`, call `/v1/jobs/*` with a shared secret, and record a run row. Password recovery and invitations go through the local SMTP queue (decision 0057). Health content is interpreted on our backend and is not sent to an outside model.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `packages/contracts` and the generated OpenAPI document | Contract suite |
| FR-002 | One use case per spec 001 rule | Unit test per rule, including a direct call the client would have blocked |
| FR-003 | Unit of work around confirm, reconstitute, receive order, ad-hoc cycle, delete account | Integration test that a failure rolls back |
| FR-004 | Customer JWT, rotating refresh hash, e-mail confirmation gate, account mail, Google sign-in (GIS ID token, `accounts.google_subject`, tokeninfo; decision 0038) | End-to-end auth, including AC-001.2 of spec 001 |
| FR-005 | Separate operator audience; mandatory TOTP for super admin and support, optional for other operators | Test that an app token is rejected on `/v1/admin` and the reverse |
| FR-006 | Group filter plus row-level security | Cross-group test expects not found |
| FR-007 | Role check against spec 003 §6.1 before the use case | Test each denied role |
| FR-008 | Schedule generator, idempotent, group time zone | Generate twice; no duplicate dose |
| FR-009 | Assume-mode job | Job test plus undo through the app use case |
| FR-010 | Expiry and low-stock job, one alert per fact | Replay the job; no second alert |
| FR-011 | Device registration port; drop invalid tokens | Adapter test per platform |
| FR-012 | Hourly PTAX job and dated rate rows | Job test with a stubbed source |
| FR-013 | Signed upload and download URLs, private per group | Test that a foreign group cannot read the URL |
| FR-014 | In-process interpreter port; proposal is not persisted | Test that no outbound model call is made and nothing is stored before confirm |
| FR-015 | Public protocol, iCalendar, news, affiliate click | Unauthenticated tests; revoked token returns nothing |
| FR-016 | Append-only audit port | Test that a row cannot be updated |
| FR-017 | Delete account or member; succession to the oldest member account; delete files | Integration test |
| FR-018 | `/v1/admin/*` use cases for spec 003 | Contract tests |
| FR-019 | Published catalog query; compounded products scoped to the group | Query test |
| FR-020 | Commission on sign-up through the link; payout states | State-machine unit test |
| FR-021 | Rate limit port on sign-in, public routes, and interpretation | Test the dedicated error and that nothing is saved |
| FR-022 | Job run row; re-run uses the same idempotent use case | Re-run test |
| FR-023 | One error mapper: code, translated message, field list | Contract test |
| FR-026 | Rotation, CSRF and host-only cookies (decision 0030) | Reject a missing marker with a live cookie. Replay an old credential and require a new sign-in on the real screen. |
| FR-028, FR-029 | Credential change notices and re-authentication | Exercise account changes, Google confirmation and export, and check the resulting notices. |
| FR-030 | Idle and absolute limits (decision 0006), per-family revocation | Age only the test account's PostgreSQL session timestamps, then reload the screen. Exercise device revocation and password changes with multiple browser contexts. |
| FR-032 | The API records a fixed event name, correlation code, server-resolved address and keyed account pseudonym. The operational owner receives a reference and event type through the existing mail adapter, without client input. | Test redaction and failed delivery, then check Mailpit on a real renewal replay and at the sign-in failure limit. |
| NFR-001 | TLS in transit; envelope encryption for spec 001 health fields | Test that the stored ciphertext is not the plaintext |
| NFR-002 | Argon2id password hashes; secrets only in the host | Secret scan in CI |
| NFR-003 | Supabase and file bucket in US East | Configuration review |
| NFR-004 | Load test: reads 300 ms p95, confirm dose 500 ms | Load test on the fixture set |
| NFR-005 | Daily backup retained 30 days | Recorded restore drill |
| NFR-006 | Log redaction and correlation id | Test that logs lack health fields, passwords, and tokens, including on an unregistered credential route |
| NFR-007 | 99% line coverage plus contract and isolation tests | Suite report |
| NFR-008 | Sequelize migrations applied by the pipeline | Pipeline review |
| NFR-009 | Idempotency key table | Resend the same confirmation |

The existing 15-minute per-account failure limits define a burst (10 customer failures, 5 operator or professional failures). A separate, atomic key on the same PostgreSQL attempt store reserves one notice per account and window. Every reuse verdict alerts independently after revocation. The production recipient is the operator-controlled Gmail login, independent of the public sender alias. Mailpit uses a dedicated local mailbox. Preview keeps its no-delivery policy. A transport failure records a sanitized delivery failure and never changes the authentication result.

## 4. Data model

Tables follow spec 001 section 8 and spec 002 section 8. Health columns listed in spec 001 NFR-001 are ciphertext. Remaining stock, low, and expired are derived, not writable columns. Audit rows are append-only and omit health content. Idempotency keys store the response for a bounded time. Job runs store start, end, items, and failures. Exchange rates store value, effective time, and source (`ptax` or `manual`).

Row-level security is on for every group-owned table. The API role is not `service_role`.

## 5. Interfaces and contracts

`/v1/app/*` requires a customer access token. `/v1/admin/*` requires an operator access token. `/v1/public/*` requires none. `/v1/jobs/*` requires the job secret. Zod schemas are the source of the OpenAPI document. Calendar output is iCalendar with only time, substance, dose, and member. Errors use one JSON shape.

## 6. Security and privacy

Passwords are Argon2id. Refresh tokens are stored hashed. Operator second factor is optional TOTP. Health fields use envelope encryption; the master key lives in Vercel secrets, outside the database. Support reads plaintext only through the audited, time-limited reveal. Deletion removes files and follows spec 001 NFR-002. Logs carry a correlation id and no health data, password, or token.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A forgotten group filter | Row-level security still returns nothing; a test queries as another group |
| PTAX unavailable | Keep the last rate and its time; a super admin may record a manual rate |
| Job and person act on the same dose | The person's write wins if it commits first; the job sees the new state |
| Interpreter treated as an outside model | The port is in-process; a test fails if an outbound model client is called |

## 8. Decisions

[0001](../../decisions/0001-platform.md), [0002](../../decisions/0002-backend-backoffice.md), and [0038](../../decisions/0038-google-id-token-sign-in.md).

## 9. Rollout

Migrations run in the pipeline before the function deploy. Local and production each have their own database project. There is no preview database. Rollback is the previous function deploy plus a reversible migration when one exists. The initial catalog import runs once, from the source named in decision 0002, and is reviewed before publish.

### Removing an optional operator factor (XNU-235)

For FR-005 and FR-028 through FR-030, an operator with an enrolled factor and no
mandatory role may remove it from their own signed-in session. Ask for their exact
e-mail, current password and a fresh authenticator code. Resolve the operator from
the session. Recheck role, credential, active session and step under the database
write, clear enrollment state, audit and end every other session atomically. Reject
stale requests and keep the change committed if the subsequent notice fails.
Never make the operator action available to a professional or a mandatory role.

For AC-005.2, offer an unchecked enrollment choice when an operator signs in with a
password. A valid password starts setup only if the factor is absent and enrollment
was requested or is required by policy. An existing factor still demands a code.
Use the same single-use ticket, notice and session revocation for first enrollment
and reactivation. Before granting a session its current roles, end it if the policy
now requires a factor and none is enrolled (AC-005.3).

### XNU-43 · 002/NFR-002 · T-106

Check the salt independently of the hash prefix. Register two accounts with the
same password and verify distinct salts of at least 16 bytes in PostgreSQL.
Return only the aggregate pass conditions to the browser test, never the hashes.

Serialize second-factor enrollment with session creation and revocation. Bind acceptance to the pending ticket, sealed secret and expiry. Reject stale sign-ins, including a login that started without a factor. Derive successful login identifiers from verified responses only.

### XNU-235 · Fresh proof for sensitive changes

FR-029 and decision 0038 require a fresh Google ID token. Use the issue time
returned by the configured verifier ([Google ID token claims](https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload)).
Allow at most five minutes for the confirmation, using the API clock. Reject
absent, malformed or future issue times on this path. Ordinary sign-in retains
its existing verification. Do not trust timestamps from request bodies.

### Authentication evidence follow-up • XNU-43 and XNU-228

Reconcile the test matrix with the current browser suite. Exercise 006/AC-023.3
independently of hosted credentials. Separate local build results, redacted hosting
metadata and controls that still require operational verification.

### Review of the browser evidence • XNU-228

Exercise the first keyed dose confirmation from the real screen. Replay its
actual payload and verify one deduction in inventory and PostgreSQL. Repeat
today's read before confirming or undoing. Verify attachment access and audit
across a support deletion and check that a partial job rerun leaves prior
effects intact. Keep the existing Playwright identities and the real services.
