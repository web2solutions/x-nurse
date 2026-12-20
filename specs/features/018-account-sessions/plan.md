# Plan 018: Account active sessions

- **Spec:** [spec.md](spec.md) (Approved by Eduardo Almeida on 2026-12-19)
- **Status:** Done
- **Author:** Kimi for Eduardo Almeida
- **Last updated:** 2026-12-20

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Behavior is 001/FR-048 + 002/FR-030; this slice only details them, no new behavior |
| II. Spec is source of truth | Pass | Nothing planned beyond spec.md; 002/AC-030.1 untouched |
| III. Testable requirements | Pass | Every AC has an API or e2e test named in tasks.md |
| IV. Traceability | Pass | IDs referenced as 001/FR-048, 002/FR-030, 018/AC-* everywhere outside this folder |
| V. Explicit uncertainty | Pass | The owner confirmed D1 and D2 on 2026-12-19; the spec records that decision |
| VI. Health data is sensitive | N/A | No health data; sessions are account metadata. NFR-001 restricts the list to the own account |
| VII. Simplicity | Pass | Two endpoints, three store methods, one settings section; no new service |
| VIII. Decisions are recorded | Pass | Lifetime is decision 0006; nothing here amends it |
| IX. Public artifacts stay neutral | Pass | No external product named |
| X. Project tasks live in Linear | Pass | XNU-213 |

## 2. Approach

The application service `CustomerSessions` gains three read/write operations over the
existing session store: list active sessions of an account, end one, end all. The API
exposes them under the authenticated customer surface next to the existing auth routes,
each requiring the current password in the request body (002/FR-029), verified with the
existing `PasswordHasher` before any session is touched. Ending follows the same revoke
mark the recovery flow already uses, so the renewal path rejects the credential through
the unchanged `SessionPolicy` (002/FR-026 reuse detection stays intact).

The web settings page gains a Security section on the existing account settings screen
(D2, confirmed 2026-12-19): the session list with device
description and last use, a re-authentication dialog with one password field, and end one /
end all actions. After ending a session other than the current one, the list refreshes.
After ending the current one or all (D1, confirmed 2026-12-19), the client clears its tokens and shows
the sign-in screen. The device label is derived from the recorded user agent with a small
pure function, falling back to the truncated raw agent (NFR-002).

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 018/FR-001 | `GET` sessions endpoint returning active sessions with device label and last use; settings Security section rendering the list | API test; e2e AC-001.1 with two browser contexts |
| 018/FR-002 | `current` flag computed from the renewal cookie, because the access credential carries only the account id | API test; e2e AC-001.1 |
| 018/FR-003 | `POST` end-one and end-all endpoints requiring `password` in the body; wrong password answers 403 and ends nothing; dialog on the web | API tests AC-002.2; e2e AC-002.1 |
| 018/FR-004 | Revoke marks the session rows; renewal of a revoked credential is rejected by the existing policy | API test that renewal after end returns `session_ended` |
| 018/AC-003.1 | End-all revokes every session of the account including the presented one; web clears tokens and signs out | API test + e2e |
| 018/NFR-001 | Endpoints resolve the account from the session only and scope every query by it; foreign session id answers 404 | API test with a second account |
| 018/NFR-002 | `DeviceLabel.of(userAgent)` in the domain; the API returns the label and the screen shows it | Unit test, including unrecognized agent |
| 018/NFR-003 | Password verified in the handler, never persisted; no logging of the body | API test; code review check |

## 4. Data model

No migration. The existing session rows already carry `account_id`, `family_id`,
`signed_in_at`, `last_used_at`, `replaced_at`, `revoked_at`, and `user_agent`
(`SessionRecord` / `NewSession` in `packages/application/src/ports.ts`). Store additions:

- `listActiveSessions(accountId)` — rows of the account where `replaced_at` and
  `revoked_at` are null, with `user_agent`, `signed_in_at`, `last_used_at`.
- `revokeSession(accountId, sessionId, now)` — revokes the live family of that session id
  when the id belongs to the account, including a replaced id after a renewal; returns
  whether a live session ended.
- `revokeAccountSessions(accountId, now)` — sets `revoked_at` on every active session of
  the account.

## 5. Interfaces and contracts

Authenticated customer API (same gate as the other customer routes):

- `GET /v1/app/auth/sessions` → `{ sessions: [{ id, device, signedInAt, lastUsedAt, current }] }`
- `POST /v1/app/auth/sessions/:id/end` with `{ password }` → `204`; `403` wrong password,
  `404` unknown or foreign session.
- `POST /v1/app/auth/sessions/end-all` with `{ password }` → `204`; `403` wrong password.

Ending the presented session (end-all, or end-one on the current session) also clears the
renewal cookie in the response, mirroring the existing sign-out response. The list and
both end routes require the bearer and the renewal cookie, because only the cookie names
the current session. Web client (`apps/web`): `api.listSessions()`,
`api.endSession(id, password)`, and `api.endAllSessions(password)`.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| End and renew racing, or a revoked cookie renews before the client notices | End-one revokes the session family, so a renewal that already replaced the listed id still ends; a later renewal answers `session_ended` and the existing path clears the cookie |
| Listing sessions leaks account metadata across accounts | NFR-001 test: every query scoped by the session's account; foreign id answers 404, never 403-with-existence |
| "End all" locks out the person doing it | The owner confirmed D1 on 2026-12-19: ending all sessions ends the current one; the sign-in screen is one step away |
| Web re-auth dialog duplicates FR-029 flows later built for export/delete | The dialog is a single shared password-confirm component from the start, reused by the T-130 export slice |
