# OWASP ASVS 4.0.3 Level 2 checklist

- **Standard:** OWASP Application Security Verification Standard 4.0.3, Level 2 (decision 0005, constitution X)
- **Scope:** `apps/api`, `apps/site`, `apps/web`, `apps/backoffice-web`, `tools/seed`, and the shared packages
- **Owner:** Eduardo Almeida
- **Last updated:** 2026-12-25 (XNU-43, XNU-228 and XNU-235, authentication and session evidence)

This file maps each applicable Level 2 requirement to the control that meets it and to the task
or test that proves it. Requirement text is paraphrased. Task references use `spec/T-id`
(for example `002/T-106` is task T-106 of spec 002).

Status values:

- **Planned:** a task in an approved task list builds and tests the control.
- **In place:** code exists and is unit tested, but is not yet proven end to end.
- **Verified:** the cited CI run or recorded review demonstrates the control within its stated scope.
- **Gap:** approved behavior or its scope leaves a control unresolved. Sections 15 and 16 record the mitigation or decision still needed.
- **N/A:** the requirement does not apply, with the reason.

A requirement is closed only when its proof passes in CI or a review note is recorded. Spec 002
closes only when every row here is closed or N/A (see G-11).

## V1 Architecture, design and threat modeling

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 1.1.1 | Secure development lifecycle | Planned | Spec, plan, tasks, tests, code (AGENTS.md, constitution) | Spec index and review |
| 1.1.2 | Threat modeling for design changes | Planned | Each plan has a risk section with a mitigation per risk; this checklist | Plan review |
| 1.1.3 | Security constraints in user stories | Planned | Spec sections 9 (health data) and NFRs | Spec review |
| 1.1.4 | Trust boundaries documented | Planned | Decision 0005 topology: three origins, API behind `/v1`, database roles | Decision 0005 |
| 1.1.5 | Components defined by function and security | Planned | Hexagonal layers; architecture test | XNU-37 |
| 1.1.6 | Centralized, vetted security controls | Planned | One middleware pipeline, one `PasswordHasher`, one `FieldCipher` | 002/T-101, XNU-37 |
| 1.2.1 | Unique low-privilege accounts for components | Planned | Roles `app_customer`, `app_operator`, `app_jobs`; read-only x-synth key | 002/T-105, 006/T-001 |
| 1.2.2 | Component-to-component calls authenticated | Planned | Jobs call with a secret; site refresh signed with HMAC and timestamp | 002/T-128, 002/T-133 |
| 1.2.3 | One vetted authentication mechanism | Planned | Same token service for customer and operator audiences | 002/T-107, 002/T-108 |
| 1.2.4 | All authentication paths equally strong | Planned | Google sign-in and password lead to the same session issuer | 002/T-107 |
| 1.4.1 | Access control enforced at a trusted point | Planned | API authorization plus row-level security | 002/T-105, 002/T-112 |
| 1.4.4 | Single access control mechanism | Planned | `RoleMatrix` for operators; group scope for customers | 002/T-112 |
| 1.4.5 | Feature or data based access control | Planned | Roles per backoffice area; group per customer record | 003/T-104 |
| 1.5.1 | Input and output requirements defined | Planned | Zod contracts per route | 002/T-102, 002/T-103 |
| 1.5.2 | No untrusted serialization | Planned | JSON only, parsed by Zod | 002/T-102 |
| 1.5.3 | Validation on the trusted layer | Planned | Server validates; clients only mirror | 002/T-102 |
| 1.5.4 | Output encoding near the interpreter | Planned | React escaping; `SafeRichText` allowlist | 005/T-011 |
| 1.6.1 | Key management policy | Planned | Master key in the host secret store, data keys per field | 002/T-114 |
| 1.6.2 | Key consumers protect keys | Planned | Keys never logged or returned | 002/T-114, NFR-006 test |
| 1.6.3 | No hard-coded keys | In place | Secret scan in tests and CI | `secret-scan.test.ts`, 002/T-106 |
| 1.6.4 | Low-entropy secrets not used as keys | Planned | Keys from the host's random source | 002/T-114 |
| 1.7.1 | Common logging format | Planned | Structured JSON logs with correlation code | 002 NFR-006 |
| 1.7.2 | Logs sent to a remote store | Planned | Host log drain | 002/T-129 |
| 1.8.1 | Sensitive data identified and classified | Planned | Spec 001 section 9 and 001/NFR-001 field list | Spec review |
| 1.8.2 | Protection levels defined | Planned | Health fields encrypted; masked in backoffice | 002/T-114, 003/T-109 |
| 1.9.1 | Encrypted component communication | Planned | HTTPS between all parties; TLS to the database | 002/T-129 |
| 1.9.2 | Certificates verified | Planned | Node default verification, never disabled | Code review |
| 1.10.1 | Source control with check-in reasons | In place | Git with commitlint and Linear IDs | Husky hooks |
| 1.11.1 | Business flows documented | Planned | Spec scenarios | Spec review |
| 1.11.2 | High-value flows safe under concurrency | Planned | Unit of work and idempotency keys | 002/T-109, 002/T-110 |
| 1.12.2 | Uploaded files served safely | Planned | Private bucket, signed download with `Content-Disposition: attachment` | 002/T-115 |
| 1.14.1 | Segregated components | Planned | Separate origins for site, web, and backoffice | 003/T-101 |
| 1.14.2 | Signed builds and deployments | Planned | CI builds from the locked tree; host deploys only from `main` | XNU-1 |
| 1.14.3 | Dependency vulnerabilities checked | In place | `pnpm audit` clean; overrides for fixed versions | XNU-16 |
| 1.14.4 | Repeatable build and deploy | Planned | Frozen lockfile in CI | XNU-1 |
| 1.14.5 | Sandboxed high-risk actions | Planned | Image decoding with pixel limit; interpreter in-process with no network | 006/T-018, 002/T-121 |
| 1.14.6 | No unsupported client technology | N/A | No plugins, applets, or Flash | — |

## V2 Authentication

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 2.1.1 | Passwords of at least 12 characters | Verified | 002/FR-027 (G-01) | `PasswordPolicy` and 002/T-136 |
| 2.1.2 | Passwords of 64 characters and more allowed | Verified | 002/FR-027 (G-01) | `PasswordPolicy.max` (128 code points) |
| 2.1.3 | No truncation | Verified | 002/FR-027 (G-01) | `PasswordPolicy.accepts` rejects overlong passwords |
| 2.1.4 | Any printable Unicode allowed | Verified | 002/FR-027 (G-01) | `PasswordPolicy.accepts` counts Unicode code points |
| 2.1.5 | Users can change their password | Verified | 002 FR-004 password change | `e2e/change-password.spec.ts` |
| 2.1.6 | Change requires current password | Verified | 002/FR-029 (G-06) | `e2e/change-password.spec.ts` |
| 2.1.7 | Breached passwords refused | Verified | 002/FR-027 (G-02) | `e2e/customer-auth.spec.ts` AC-027.1 |
| 2.1.8 | Password strength meter | Verified | 002/FR-027 (G-01) | `e2e/change-password.spec.ts` |
| 2.1.9 | No composition rules | Verified | 002/FR-027 (G-01) | `packages/domain/src/password-policy.ts` |
| 2.1.10 | No periodic rotation or history rules | Verified | Not required by any spec | `PasswordPolicy` and `CustomerSessions` review |
| 2.1.11 | Paste and password managers allowed | Verified | Plain `type="password"` fields, `autocomplete` set | `apps/web/src/password.tsx` and `pages/auth.tsx` review |
| 2.1.12 | Masked entry can be revealed | Verified | Show-password toggle in the shared form field | `apps/web/src/password.tsx` review |
| 2.2.1 | Anti-automation on sign-in | Verified | Rate limits per account, address, and token | `e2e/sign-in-limits.spec.ts` and 002/T-142 |
| 2.2.2 | No weak authenticators by default | Verified | No SMS or e-mail one-time codes as factor | `OperatorSignIn` and `e2e/operator-auth.spec.ts` |
| 2.2.3 | Notice after authentication detail changes | Verified | 002/FR-028 (G-03) | `e2e/change-password.spec.ts`, `password-recovery.spec.ts`, `account-security.spec.ts`, `operator-auth.spec.ts` |
| 2.3.1 | Initial passwords random and short-lived | Gap | Operator invitations let the recipient choose the password. Non-production demos have a documented fixed password. | 006/FR-013, FR-023. See §16 and 002 traceability for the seed exception. |
| 2.4.1 | Passwords hashed with a vetted slow function | Verified | Argon2id | `passwords.test.ts` and 002/T-106 (PostgreSQL hash prefix) |
| 2.4.2 | Salt of at least 32 bits | Verified | Argon2 random 16-byte salt | `passwords.test.ts`, `e2e/account-sessions.spec.ts` compares two stored salt lengths and distinct values in PostgreSQL |
| 2.4.4 | Work factor as strong as performance allows | In place | Argon2id, 19 MiB, two iterations, one lane | `packages/adapters/src/passwords.ts`. 002/T-130 times reads and dose confirmation. Local [password measurements](../features/002-platform-backend/load-report.md#password-cost) cover one and four concurrent calls. Repeat at production limits. |
| 2.5.1 | Recovery secret not sent in clear | Verified | Single-use recovery link, no password sent | `CustomerRecovery`, `e2e/password-recovery.spec.ts` |
| 2.5.2 | No password hints or knowledge questions | Verified | None in any spec | `CustomerRecovery` and `apps/web/src/pages/auth.tsx` review |
| 2.5.3 | Recovery does not reveal the password | Verified | Recovery sets a new password | `e2e/password-recovery.spec.ts` |
| 2.5.4 | No shared or default accounts | Verified | Production seed excludes demo accounts. Development and opt-in preview have separate demo credentials. | 006/FR-014, AC-023.2. See §16 for the production code scope and deployment check. |
| 2.5.5 | Notice when a factor changes | Verified | 002/FR-028 (G-03) | `e2e/operator-auth.spec.ts` enrollment and optional removal |
| 2.5.6 | Recovery uses a secure mechanism | Verified | Random token, hashed at rest, single use, short expiry | `customer-auth-flow.test.ts` and `e2e/password-recovery.spec.ts` |
| 2.5.7 | Lost second factor proves identity again | Gap | Optional removal requires the current factor. No approved recovery path for an operator who lost it. | 003/FR-004, T-105 cover role and account management. See 002 traceability for the separate professional recovery path. |
| 2.7.2 | Out-of-band code expires in 10 minutes | Gap | Recovery links expire in one hour and confirmation links in 24 hours. Ten minutes applies to operator enrollment tickets. | 002/FR-004 and T-107. Classify these flows against the ten-minute requirement before changing expiry. |
| 2.7.3 | Out-of-band code used once | Verified | Token marked used in the same transaction | `apps/api/src/api-routes.test.ts` recovery single-use case |
| 2.7.6 | Out-of-band code from a secure random source | Verified | `crypto.randomBytes` | `packages/adapters/src/random-tokens.ts` review |
| 2.8.1 | Time-based codes have a defined lifetime | Verified | 30-second TOTP step with one adjacent step accepted on either side | `packages/domain/src/totp.ts`, `totp.test.ts` and `e2e/operator-auth.spec.ts` |
| 2.8.3 | Approved TOTP algorithms | Verified | Six-digit TOTP with HMAC-SHA-1 from the runtime crypto library | `packages/adapters/src/node-hmac-sha1.test.ts` checks the RFC 2202 vector and the six-digit result at 59 seconds. See §16. |
| 2.8.4 | Time-based code used only once | Verified | 002/FR-005, 003/FR-002 (G-10) | `e2e/operator-auth.spec.ts` and 002/T-108 |
| 2.8.5 | Reuse of a code is logged and notified | Gap | Replays are refused and audited. A single replay has no dedicated notification. | 002/FR-005, FR-032, 003/AC-002.4 and G-10. See 002 traceability. |
| 2.8.6 | Factor can be revoked | Verified | An operator can revoke an optional factor. Support can clear a professional factor for re-enrollment. Mandatory operator recovery stays open at 2.5.7. | `e2e/operator-auth.spec.ts` (XNU-235), `apps/api/src/professional-routes.test.ts` (021 §10) |
| 2.9.x | Cryptographic devices | N/A | Not used | — |
| 2.10.1 | Service secrets not static passwords | In place | The jobs API requires its own server credential. Account mail goes to a queue on the same host without a password (decision 0057). | `api-config.ts`, `operations-controller.ts`. Verify deployed service identities and secret separation under XNU-228. |
| 2.10.2 | No default service credentials | Verified | No runtime credential defaults. Database login credentials come from the deployment and internal PostgreSQL roles cannot log in. | `apps/api/src/api-config.test.ts`, `packages/adapters/src/api-login.test.ts`, 019/AC-008.1 and §16 |
| 2.10.3 | Service secrets protected | In place | CI references environment secrets. Runtime configuration expects host-provided values. | Decision 0042 and 026/NFR-004. Verify host and provider access settings separately. See 002 traceability. |
| 2.10.4 | No secrets in source | Verified | Repository secret scan for recognized credential patterns | `packages/adapters/src/secret-scan.ts` and the Secret scan step in verification (2) of the §16 integration run |

## V3 Session management

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 3.1.1 | Session tokens never in URLs | Verified | Access credential in memory, renewal in cookie | `AuthController` and `e2e/customer-auth.spec.ts` |
| 3.2.1 | New token on authentication | Verified | Fresh credentials on every sign-in | `CustomerSessions` and `e2e/account-sessions.spec.ts` |
| 3.2.2 | At least 64 bits of entropy | Verified | 256-bit renewal credential | `RandomTokens.newToken` review (32 bytes) |
| 3.2.3 | Token stored safely in the browser | Verified | `HttpOnly`, `Secure`, `SameSite=None` cookie on the API host; CSRF marker in JSON; nothing of the session in storage (decision 0030) | `e2e/customer-auth.spec.ts` and decision 0030 |
| 3.2.4 | Tokens from approved generators | Verified | `crypto.randomBytes`; signed access token | `RandomTokens` and `HmacAccessIssuer` review |
| 3.3.1 | Sign-out ends the session | Verified | Sign-out revokes the renewal family | `e2e/customer-auth.spec.ts` and 002/AC-004.1 |
| 3.3.2 | Re-authentication after idle or absolute time | Verified | Operators: 30-minute idle (003 FR-002). Customers: 30 days absolute, 7 days idle (decision 0006, G-05) | `e2e/operator-session.spec.ts`, `e2e/account-sessions.spec.ts` and decision 0006 |
| 3.3.3 | End other sessions after a factor change | Verified | 002/FR-030, 001/FR-048 (G-04) | `e2e/change-password.spec.ts` and `e2e/operator-auth.spec.ts` |
| 3.3.4 | View and end active sessions | Verified | 002/FR-030, 001/FR-048 (G-04) | `e2e/account-sessions.spec.ts` |
| 3.4.1 | Cookie `Secure` | Verified | FR-026 | `e2e/customer-auth.spec.ts` |
| 3.4.2 | Cookie `HttpOnly` | Verified | FR-026 | `e2e/customer-auth.spec.ts` |
| 3.4.3 | Cookie `SameSite` | Verified | `None` with `Secure` and double-submit CSRF marker (decision 0030) | `e2e/customer-auth.spec.ts` and decision 0030 |
| 3.4.4 | Cookie `__Host-` prefix | Verified | Renewal cookie named with `__Host-` | `e2e/customer-auth.spec.ts` |
| 3.4.5 | Cookie path set | Verified | `Path=/` on the API host with `__Host-` | `AuthController` and `e2e/account-sessions.spec.ts` |
| 3.5.1 | Users can revoke shared tokens | Verified | Protocol link and calendar token revocation | `e2e/modules-sharing.spec.ts` |
| 3.5.2 | Session tokens, not static secrets | Verified | Short access credential with renewal | `SessionPolicy` and 002/AC-004.1 |
| 3.5.3 | Stateless tokens signed and checked | Verified | Access token signature, audience, and expiry checked | `audience.test.ts`, 002/T-108 |
| 3.7.1 | Re-authentication before sensitive changes | Verified | 002/FR-029 (G-06) | `e2e/account-security.spec.ts`, `account-succession.spec.ts`, `customer-auth.spec.ts`, `change-password.spec.ts`, `operator-auth.spec.ts` |

## V4 Access control

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 4.1.1 | Rules enforced on the server | Planned | API authorization and row-level security | 002/T-105, 003/T-104 |
| 4.1.2 | Attributes cannot be changed by users | Planned | Group and role read from the token and the database, never from the body | 002/T-112 |
| 4.1.3 | Least privilege | Planned | Role matrix of 003 section 6.1; database roles | 002/T-112 |
| 4.1.5 | Fail securely | Planned | Deny by default; errors return no data | 002/T-112 |
| 4.2.1 | Protection against direct object reference | Planned | Another group's record answers 404. A follower who is not accepted, and a member reading another member's session, get the same denial | 002/T-105, 002 AC-006.1, 007/AC-008.2, 007/AC-011.1 |
| 4.2.2 | Anti-forgery protection | Planned | Anti-forgery token on cookie-authenticated requests | 002/T-135, AC-026.1 |
| 4.3.1 | Admin interfaces use multi-factor | Planned | Mandatory for super admin and support; optional for the other roles by owner decision | 002/T-108, 003/T-102 |
| 4.3.2 | Directory browsing off | Planned | Static hosts serve only built files | 005/T-029 |
| 4.3.3 | Step-up for high-value actions | Planned | Reveal requires a justification and is time-limited and audited. Turning the launch switch on or off requires the password again and writes an audit record | 003/T-110, 007/AC-009.5 |

## V5 Validation, sanitization and encoding

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 5.1.1 | No parameter pollution | Planned | Zod parses single values | 002/T-102 |
| 5.1.2 | No mass assignment | Planned | Zod strict objects; use cases pick fields | 002/T-102 |
| 5.1.3 | All input validated by allowlist | Planned | Zod per route | 002/T-102 |
| 5.1.4 | Structured data typed | Planned | Zod types, ranges, and lengths | 002/T-102 |
| 5.1.5 | Redirects only to allowlisted targets | Planned | Relative return paths only; former-slug redirect inside the site | 005/T-012, 005/T-023 |
| 5.2.1 | Untrusted HTML sanitized | Planned | `RichTextSanitizer` on import; `SafeRichText` on render | 006/T-011, 005/T-010 |
| 5.2.2 | Unstructured data sanitized | Planned | Length limits and control-character stripping | 002/T-102 |
| 5.2.5 | No template injection | N/A | No server template from user input | — |
| 5.2.6 | No SSRF | Planned | Image import host allowlist, redirect and private address refused | 006/T-017 |
| 5.2.7 | SVG scripts blocked | Planned | Image import accepts raster formats only | 006/T-017 |
| 5.3.1 | Output encoded for its context | Planned | React escaping. A session comment is stored and rendered as escaped plain text | 005/T-010, 007/AC-008.10 |
| 5.3.3 | No reflected or stored XSS | Planned | React plus CSP with nonce | 005/T-029 |
| 5.3.4 | Parameterized queries | Planned | Sequelize bound parameters; no string-built SQL | 002/T-104, code review |
| 5.3.6 | No JSON injection | Planned | `JSON.stringify` only | Code review |
| 5.3.8 | No OS command injection | N/A | No shell from request data | — |
| 5.4.x | Memory safety | N/A | Managed runtime | — |
| 5.5.1 | Serialized objects protected | N/A | No object serialization | — |
| 5.5.2 | XML parsers safe | N/A | No XML input; iCalendar is output only | — |

## V6 Stored cryptography

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 6.1.1 | Regulated private data encrypted at rest | Planned | Health fields encrypted by the application | 002/T-114, 002 NFR-001 |
| 6.1.2 | Regulated health data encrypted at rest | Planned | Same | 002/T-114 |
| 6.2.1 | Cryptographic modules fail securely | In place | AES-256-GCM; tamper fails decryption | `envelope.test.ts` |
| 6.2.2 | Vetted algorithms and libraries | In place | Node `crypto`, `argon2`. TOTP takes its HMAC through the `HmacSha1` port: `node:crypto` `createHmac('sha1')` in the API, Web Crypto in a browser; the hand-written SHA-1 is removed (XNU-76) | `node-hmac-sha1.test.ts` (RFC 2202), code review |
| 6.2.3 | Safe modes and padding | In place | GCM with random 96-bit nonce | `envelope.test.ts` |
| 6.2.4 | Algorithms and keys can be replaced | Planned | Today the ciphertext holds nonce, tag, and data only; a key and algorithm identifier is added to each stored value so keys can rotate | 002/T-114 |
| 6.2.5 | No insecure algorithms | In place | No MD5, ECB, or bare SHA-1. HMAC-SHA-1 serves only TOTP, as RFC 6238 and authenticator apps require | Code review |
| 6.2.6 | Nonces not reused | In place | Random nonce per encryption | `envelope.test.ts` |
| 6.3.1 | Secure random numbers | Planned | `crypto.randomBytes` and `randomUUID` only | Code review |
| 6.3.2 | GUIDs are version 4 | Planned | `randomUUID` | Code review |
| 6.4.1 | Secrets managed by a vault | Planned | Host secret store | 002/T-129 |
| 6.4.2 | Key material isolated | Planned | Master key never reaches the database or logs | 002/T-114 |

## V7 Error handling and logging

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 7.1.1 | No credentials or session tokens in logs | Planned | Log redaction, path tokens included | 002 NFR-006 test |
| 7.1.2 | No other sensitive data in logs | Planned | No health data | 002 NFR-006 test |
| 7.1.3 | Security events logged | Planned | 002/FR-032 (G-07) | 002/T-141 |
| 7.1.4 | Events carry the data needed for investigation | Planned | 002/FR-032 (G-07) | 002/T-141 |
| 7.2.1 | Authentication decisions logged | Planned | 002/FR-032 (G-07) | 002/T-141 |
| 7.2.2 | Access control failures logged | Planned | Denied operator actions audited | 002/T-112 |
| 7.3.1 | Log injection prevented | Planned | Structured JSON logs | 002 NFR-006 |
| 7.3.3 | Logs protected | Planned | Append-only audit; host log store | 002/T-113 |
| 7.3.4 | Time sources synchronized | Planned | Host clock in UTC | 002/T-129 |
| 7.4.1 | Generic errors with a reference | Planned | Error format with code and correlation code | 002/T-102, NFR-006 |
| 7.4.2 | Exceptions handled across the code | Planned | One error-mapping middleware | 002/T-102 |
| 7.4.3 | Last-resort handler | Planned | Same middleware returns a generic error | 002/T-102 |

## V8 Data protection

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 8.1.1 | Sensitive data not cached on servers | Planned | Authenticated API answers `no-store`; site caches only published content | 002/T-102, 005/T-026 |
| 8.1.2 | Cached copies protected | Planned | No authenticated response in the data cache | 005/T-026 |
| 8.1.3 | Minimal request parameters | Planned | Zod contracts | 002/T-102 |
| 8.1.4 | Abnormal request volume detected | Planned | Rate limits | 002/T-127 |
| 8.1.5 | Regular backups | Planned | Daily backup, 30 days | 002/T-131 |
| 8.1.6 | Backups stored securely | Planned | Host backup with encryption and restricted access | 002/T-131 |
| 8.2.1 | Anti-caching headers on sensitive data | Planned | `Cache-Control: no-store` | 002/T-102 |
| 8.2.2 | No sensitive data in browser storage | Planned | Service worker caches only the shell | 001/T-101 |
| 8.2.3 | Browser data cleared at sign-out | Planned | Memory cleared; query cache reset | 001/T-103 |
| 8.3.1 | Sensitive data in the body or headers, never in URLs | Planned | Zod contracts; reveal and search by body | 002/T-102 |
| 8.3.2 | Users can remove or export their data | Planned | Deletion (001/NFR-002); export (002/FR-031, G-08) | 001/T-127, 002/T-140, 001/T-130 |
| 8.3.3 | Users informed about collection and use | Planned | Privacy page and acceptance | 003/T-118, 005/T-022 |
| 8.3.4 | Sensitive data identified with a policy | Planned | Spec section 9 per feature | Spec review |
| 8.3.5 | Access to sensitive data audited | Planned | Reveal audited before success | 003/T-110 |
| 8.3.6 | Sensitive data cleared from memory | N/A | Managed runtime; nothing kept beyond the request | — |
| 8.3.7 | Approved encryption for sensitive data | Planned | V6 | 002/T-114 |
| 8.3.8 | Retention policy | Planned | 001/NFR-002 deletion; audit retention in 002 section 9 | 002/T-123 |

## V9 Communication

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 9.1.1 | TLS for all client connections | Planned | Host serves HTTPS only; HSTS | 005/T-029, 002/T-129 |
| 9.1.2 | Strong cipher suites | Planned | Host-managed TLS 1.2 and later | ZAP and TLS scan in 002/T-129 |
| 9.1.3 | Only recent TLS versions | Planned | Same | 002/T-129 |
| 9.2.1 | Outbound connections use trusted TLS | Planned | x-synth, PTAX, Google over HTTPS with verification; the mail relay over TLS with verification | Code review |
| 9.2.2 | TLS for all connections | Planned | Database over TLS | 002/T-129 |
| 9.2.4 | Certificate revocation checked | N/A | Delegated to the host and runtime | — |
| 9.2.5 | TLS failures logged | Planned | Outbound client errors logged | 006/T-007 |

## V10 Malicious code

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 10.2.1 | No unauthorized phone-home | Planned | Outbound hosts listed in the plans | Code review |
| 10.2.2 | No unneeded permissions requested | Planned | PWA asks only for notifications, on user action | 001/T-117 |
| 10.3.1 | Updates over secure channels | Planned | Host deploys from CI | XNU-1 |
| 10.3.2 | Integrity of dependencies | In place | Frozen lockfile with hashes | XNU-1 |
| 10.3.3 | No subdomain takeover | Planned | DNS records reviewed at deploy | 002/T-129 |

## V11 Business logic

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 11.1.1 | Steps processed in order | Planned | Use cases check state (dose, order, deletion) | 002/T-111 |
| 11.1.2 | Steps at realistic speed | Planned | Rate limits | 002/T-127 |
| 11.1.3 | Limits per action | Planned | Rate limits on sign-in, public routes, interpretation, follow requests, and session comments. Exceeding a limit saves nothing | 002/T-127, 007/AC-008.9, 007/AC-008.12 |
| 11.1.4 | Anti-automation | Planned | Same | 002/T-127 |
| 11.1.5 | Business limits enforced | Planned | Domain rules (one cycle per substance and member) | 002/T-111 |
| 11.1.6 | No race conditions | Planned | Transactions and idempotency keys | 002/T-109, 002/T-110 |
| 11.1.7 | Unusual activity alerts | Planned | 002/FR-032 (G-07) | 002/T-141 |
| 11.1.8 | Configurable alerting | Planned | 002/FR-032 (G-07) | 002/T-141 |

## V12 Files and resources

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 12.1.1 | Large files refused | Planned | Size limit on signed uploads and image import | 002/T-115, 006/T-017 |
| 12.1.2 | Compressed files checked | Planned | Pixel limit against decompression bombs | 006/T-017 |
| 12.1.3 | Per-user quota | Planned | Upload size and rate limits per group | 002/T-115, 002/T-127 |
| 12.2.1 | Content type checked by content | Planned | Magic bytes with `file-type` | 002/T-115, 006/T-017 |
| 12.3.1 | Paths not built from user names | Planned | Content-addressed storage keys | 002/T-115, 006/T-018 |
| 12.3.2 | No local file inclusion | N/A | No path from input | — |
| 12.3.3 | No remote file inclusion | Planned | Image import allowlist | 006/T-017 |
| 12.4.1 | Files stored outside the web root | Planned | Private bucket | 002/T-115 |
| 12.4.2 | Uploads scanned | Planned | Images re-encoded by `sharp`, which strips metadata and active content; PDFs served only as attachments | 002/T-115 |
| 12.5.1 | Only allowed extensions served | Planned | Static hosts serve built assets | 005/T-029 |
| 12.5.2 | Uploads never executed | Planned | Attachment disposition; `nosniff` | 002/T-115 |
| 12.6.1 | Outbound allowlist | Planned | x-synth host, image hosts, PTAX, the mail relay, Google | 006/T-017, code review |

## V13 API and web service

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 13.1.1 | Same encoding and parsers everywhere | Planned | UTF-8 JSON | 002/T-102 |
| 13.1.3 | No secrets in API URLs | Planned | Capability tokens (protocol link, calendar) are random, revocable, read-only, `no-store`, and redacted in logs | 002/T-122, NFR-006 test |
| 13.1.4 | Authorization on routes and resources | Planned | Pipeline order: authentication, authorization, validation | 002/T-112 |
| 13.1.5 | Unexpected content types refused | Planned | `application/json` only | 002/T-102 |
| 13.2.1 | HTTP methods restricted | Planned | Router allows only declared methods | 002/T-102 |
| 13.2.2 | JSON schema validation | Planned | Zod | 002/T-102 |
| 13.2.3 | Anti-forgery on cookie routes | Planned | FR-026 | 002/T-135 |
| 13.2.5 | Content type checked | Planned | Same as 13.1.5 | 002/T-102 |
| 13.2.6 | Message headers validated | Planned | Idempotency-Key and anti-forgery header checked by schema | 002/T-109 |
| 13.3.x | SOAP | N/A | Not used | — |
| 13.4.x | GraphQL | N/A | Not used | — |

## V14 Configuration

| ID | Requirement | Status | Control | Proof |
| --- | --- | --- | --- | --- |
| 14.1.1 | Repeatable secure build | Planned | CI from frozen lockfile | XNU-1 |
| 14.1.2 | Compiler hardening | N/A | No native build of our own | — |
| 14.1.3 | Server configuration hardened | Planned | Host defaults reviewed | 002/T-129 |
| 14.1.4 | Automated deployment | Planned | Host deploys from `main` | XNU-1 |
| 14.1.5 | Integrity checked on deploy | Planned | Build in CI only | XNU-1 |
| 14.2.1 | Components up to date | In place | `pnpm audit` and overrides | XNU-16 |
| 14.2.2 | Unneeded features removed | Planned | Fixtures removed from the site | 005/T-002 |
| 14.2.3 | Subresource integrity for external assets | N/A | No external scripts or styles; fonts self-hosted | 005/T-029 CSP |
| 14.2.4 | Components from trusted sources | Planned | npm registry with lockfile | XNU-1 |
| 14.2.5 | Software bill of materials | Planned | `pnpm licenses list` and lockfile | XNU-16 |
| 14.2.6 | Attack surface reduced by sandboxing | Planned | Image import and interpreter limits | 006/T-018 |
| 14.3.2 | Debug modes off in production | Planned | Production build; no stack traces in errors | 002/T-102 |
| 14.3.3 | No version disclosure | Planned | `X-Powered-By` removed | 005/T-029 |
| 14.4.1 | Content type with charset on every response | Planned | Router sets it | 002/T-102 |
| 14.4.2 | API answers carry `Content-Disposition` where needed | Planned | Downloads as attachment | 002/T-115 |
| 14.4.3 | Content Security Policy | Planned | Nonce CSP on the site; strict CSP on web and backoffice | 005/T-029, 003/T-101 |
| 14.4.4 | `X-Content-Type-Options: nosniff` | Planned | All apps | 005/T-029 |
| 14.4.5 | HSTS | Planned | All apps | 005/T-029 |
| 14.4.6 | Referrer policy | Planned | `strict-origin-when-cross-origin`; `no-referrer` on protocol links | 005/T-029 |
| 14.4.7 | Framing blocked | Planned | `frame-ancestors 'none'` | 005/T-029 |
| 14.5.1 | Only needed HTTP methods | Planned | Router | 002/T-102 |
| 14.5.2 | `Origin` not used for authentication | Planned | Origin only for CORS | 002/T-135 |
| 14.5.3 | CORS by allowlist | Planned | Allowlist per environment, never `*` | XNU-19 |
| 14.5.4 | Proxy headers authenticated | In place | Client address taken only from the host's declared header (`CLIENT_ADDRESS_HEADER`); any other value falls back to the socket | 002/T-145, AC-021.2 |

## 15. Gaps and mitigations

The owner approved every mitigation below on 2026-12-06. G-01 to G-08 became amendments to
specs 001, 002, and 003 and decision 0006; G-09 to G-11 became verification steps of approved
tasks. No row is a gap any more.

| Gap | ASVS | Risk | Mitigation | Where it landed |
| --- | --- | --- | --- | --- |
| G-01 | 2.1.1–2.1.4, 2.1.8, 2.1.9 | Short or truncated passwords are guessable | Password length 12 to 128, any Unicode, no composition rules, no truncation, strength meter in the form | 002/FR-027, 003/FR-002; 002/T-136, 001/T-129, 003/T-128 |
| G-02 | 2.1.7 | Passwords already leaked elsewhere are accepted | Refuse passwords in a bundled list of the 100,000 most common breached passwords, checked offline so no password leaves the server | 002/FR-027; 002/T-136 |
| G-03 | 2.2.3, 2.5.5 | A takeover goes unnoticed | E-mail notice after password change, recovery, e-mail change, and second-factor change, with no secret in the message | 002/FR-028; 002/T-137, 003/T-128 |
| G-04 | 3.3.3, 3.3.4 | A stolen session survives a password change | Password or factor change ends every other session; the account screen lists active sessions (device, last use) and ends any of them after the password is entered again | 002/FR-030, 001/FR-048; 002/T-139, 001/T-129 |
| G-05 | 3.3.2 | A stolen renewal cookie works for a long time | Level 2 asks for re-authentication within 12 hours or after 30 minutes idle. Proposal: customer renewal expires after 30 days absolute and 7 days idle, and health-data exports, e-mail change, and deletion need the password again (G-06). This is a documented deviation from Level 2 that the owner accepts, or the owner chooses the strict Level 2 values | Owner accepted the 30-day and 7-day values: decision 0006, 002/FR-030; 002/T-139 |
| G-06 | 2.1.6, 3.7.1 | A hijacked session changes the password or deletes the account | Current password required to change the password, change the e-mail, remove a factor, export data, and delete the account; Google accounts confirm with a fresh Google sign-in | 002/FR-029; 002/T-138 |
| G-07 | 7.1.3, 7.1.4, 7.2.1, 11.1.7, 11.1.8 | Attacks are not seen | Log sign-in success and failure, renewal reuse, access denials, and validation failures with account id, address, and correlation code, without secrets; alert the owner on bursts of failures and on renewal reuse | 002/FR-032; 002/T-141 |
| G-08 | 8.3.2 | Customers cannot take their data | Account owner downloads the group's data as JSON, files included, after re-authentication; the export is audited | 002/FR-031, 001/FR-049; 002/T-140, 001/T-130 |
| G-09 | 13.1.3 | Capability tokens leak through logs or referrers | Redact path tokens in logs; `Referrer-Policy: no-referrer` on protocol links (already in this table) | 002/T-122 and 005/T-029 verification |
| G-10 | 2.8.4, 2.8.5 | A captured second-factor code is replayed within its window | Store the last accepted time step per operator and refuse a code at or before it; log and audit the refusal | 002/FR-005 AC-005.4, 003/AC-002.4; 002/T-108, 003/T-128 |
| G-11 | All | Rows stay "Planned" forever | Spec 002 closes only when every row is closed or N/A; CI runs the ZAP baseline (005/T-029) | 002 tasks "Done when"; CI job `zap-baseline` (`.circleci/pipeline.yml` + `.circleci/zap-baseline.sh`), FAIL-level gate on every build |

## 16. Verification runs

| Date | Run | Result |
| --- | --- | --- |
| 2026-12-15 | Dependency audit, secret scan, ZAP baseline against the four apps on the local stack (XNU-70) | `bun audit` clean (855 packages), secret scan exit 0, API 0 FAIL/1 env-artifact WARN with 14.4.3–14.4.6 headers verified; site/web/backoffice send no security headers in local dev, confirming the Planned rows whose proofs are 005/T-029 and 003/T-101. Full evidence in `verification/2026-12-15/` |
| 2026-12-15 | ZAP baseline wired into CI as the `zap-baseline` job (XNU-70 fatia 2) | Production builds of the site, the member app and the backoffice are scanned on every build against a real API; the step fails only on FAIL alerts (WARNs such as the Planned header gaps under 005/T-029 and 003/T-101 never fail it). Reports are CI artifacts under `zap-reports/` |

The 2026-12-25 authentication review (XNU-43, XNU-235) checked the files named in V2 and V3 and the 23 passing browser cases in the [integration run](https://github.com/web2solutions/x-nurse/actions/runs/51782349966) listed in [002 traceability](../features/002-platform-backend/traceability.md). New database assertions and replay tests are identified separately there. The customer idle-time deviation remains decision 0006. Decision 0030 governs the cookie policy.

#### XNU-43 scope review

This source review used the existing evidence above. No new CI run or production inspection is implied.

- **Seed boundary (2.5.4).** `tools/seed/src/usage-demo.ts` and `modules-demo.ts` skip production when either `APP_ENV` or `NODE_ENV` is `production`. `.circleci/hosted-catalog-seed.sh` exports the former before invoking the seed. `usage-demo.test.ts` checks that production creates zero accounts and the breached-password check precedes writes. This verifies the production seed guard. 006/T-035 now checks both production sign-ins with the preview switch enabled. The deployed account inventory is still required. See [the configuration review](../features/002-platform-backend/configuration-review.md).
- **TOTP (2.8.1, 2.8.3).** `packages/domain/src/totp.ts` computes the candidate time steps. `totp.test.ts` accepts one previous step and rejects two. `apps/api/src/shared-services.ts` injects `nodeHmacSha1` into `OperatorSignIn`. `operator-auth.spec.ts` verifies successful enrollment, fresh sign-in and replay rejection. Notification of a single replay is a distinct control.
- **Service configuration (2.10.2, 2.10.4).** `ApiConfig` requires a database URL, token signing material and a jobs secret of at least 32 characters. `ApiLogin` checks the supplied login, rejects the migration owner and provisions a SCRAM verifier. The migrations make `app_api`, `app_auth`, `app_reveal` and `app_job` NOLOGIN roles. The checked-in test configuration does not supply production defaults. The integration run verifies the repository scan within its pattern set.

[002 traceability](../features/002-platform-backend/traceability.md#remaining-authentication-controls-xnu-43-and-xnu-228) distinguishes pending product decisions from environment evidence. Keep XNU-43 and XNU-228 open until those controls have acceptable evidence or documented exceptions.

## 17. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Created: Level 2 mapping, gaps G-01 to G-11 (XNU-36) | Claude for Eduardo Almeida |
| 2026-12-06 | Owner approved all mitigations; G-01 to G-11 closed into specs, tasks, and decision 0006 (XNU-36) | Claude for Eduardo Almeida |
| 2026-12-15 | Verification run of 2026-12-15 recorded; evidence files under `verification/2026-12-15/` (XNU-70) | Kimi for Eduardo Almeida |
| 2026-12-15 | G-11 updated: CI job `zap-baseline` runs the ZAP baseline of the three front ends on every build, FAIL-level gate (XNU-70 fatia 2) | Kimi for Eduardo Almeida |
