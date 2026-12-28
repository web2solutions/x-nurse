# Plan 045: Owner-Mac lake console session

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-28

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 045 Approved by the owner before code |
| II. Spec is source of truth | Pass | This plan implements 045 only |
| III. Testable requirements | Pass | Every FR has Given/When/Then criteria |
| IV. Traceability | Pass | Tasks name FR/AC IDs |
| V. Explicit uncertainty | Pass | No open question remains |
| VI. Health data is sensitive | Pass | No product password; catalog names already on the console |
| VII. Simplicity | Pass | Same cookie and CSRF; the browser no longer posts a secret |
| VIII. Decisions are recorded | Pass | Decision 0075 |
| IX. Public artifacts stay neutral | Pass | No host names added |

## 2. Approach

The console still requires `LAKE_CONSOLE_SECRET` in the process environment and still binds loopback only. GET `/api/session` and the HTML document set the existing `lake_session` cookie from that environment value. The React app no longer renders Entrar. It restores with the Portuguese sentence, then loads the snapshot. Writes still send CSRF and `confirm=yes`. The Mac menu still opens the loopback URL and does not type a secret.

Playwright opens `/` and asserts the panel. It does not fill a secret, an e-mail, or a password.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Remove SessionView; GET `/api/session` issues cookie | Playwright AC-001.1–2 |
| FR-002 | Existing `listenAddr` | Existing `TestConsoleLoopbackOnly` AC-002.1 |
| FR-003 | Existing confirm + `LAKE_CONSOLE_OPERATOR` | Existing approve test AC-003.1 |
| FR-004 | `loadConsoleSecret`; cookie HMAC; never in HTML | Go AC-004.1–2 |
| FR-005 | Restore sentence; no Entrar | Playwright AC-005.1 |
| FR-006 | Menu still opens loopback URL | 043 open + Playwright panel |
| FR-007 | Portuguese copy without secret lead | Playwright AC-007.1 |

## 4. Data model

Unchanged. Cookie `lake_session` remains the digest of the environment secret. CSRF remains the process token. Decision identity remains `LAKE_CONSOLE_OPERATOR`, default `owner`.

## 5. Interfaces and contracts

- `GET /api/session` and `POST /api/session` issue the owner-Mac cookie and return `{ ok, csrf }`. They do not read a posted secret.
- HTML `/` also sets that cookie.
- `GET /api/snapshot` still requires the cookie.
- The React client calls `session()` with no argument, then `snapshot()`.

## 6. Security and privacy

Loopback bind is the access gate. CSRF and confirmation stay on writes. The environment secret stays in the owner-only file of 043. The product password is never requested. Anyone at this unlocked Mac can operate the lake; the owner accepted that.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Anyone at the unlocked Mac operates the lake | Owner accepted; loopback only; writes confirm |
| A local process calls the API | Cookie plus CSRF; confirmation on writes |
| Environment secret shown on a screen | AC-004.2; cookie is HttpOnly |
| Old Playwright fills Segredo local | `openConsole` waits for Painel |
| Product login creeps back | Non-goal; no e-mail or password fields |

## 8. Decisions

[0075](../../decisions/0075-lake-console-owner-mac-session.md)

## 9. Rollout

Replace the running console binary on the owner Mac after the tests pass. Do not merge until the other agent reviews and CI is green.
