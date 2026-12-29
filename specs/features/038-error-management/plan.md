# Plan 038: Errors, logs, and traces of the backend

- **Spec:** [spec.md](spec.md)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-29

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the spec with the plan of 040 |
| II. Spec is source of truth | Pass | Each criterion has its proof in `tasks.md` |
| III. Testable requirements | Pass | `tasks.md` names the proof of each criterion |
| IV. Traceability | Pass | XNU-500 and XNU-546, and XNU-494 before them |
| V. Explicit uncertainty | Pass | Section 7 |
| VI. Health data is sensitive | Pass | Statements by shape, routes by pattern, words of other libraries hidden |
| VII. Simplicity | Pass | No new process and no new service: lines in the journal, read by the agent of the panel |
| VIII. Decisions are recorded | Pass | 0063 |
| IX. Public artifacts stay neutral | Pass | |

## 2. Approach

`RequestTrace` opens a context with `AsyncLocalStorage` for each request. The database, `fetch`, and the
mailer are wrapped once, where the application is made, so every query, call, and message becomes a step
without a change in the use cases. When the request ends, one JSON line has its steps. An unexpected error
writes a second line, with the same request code.

The API writes the lines to its output, and the journal of the server keeps them. The agent of the panel
reads them, joins equal errors, and opens the incidents. A failure of the log never reaches an answer.

It is on in production. Elsewhere `API_TRACE_FILE` turns it on.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001, FR-014 | `packages/domain/src/backend-error.ts` | Unit |
| FR-002 | The catch of `request-pipeline.ts` | Unit over the real pipeline |
| FR-003 | `RequestTrace.fail`, and the handlers of the process in `serve.ts` | Unit; panel drill |
| FR-004, FR-006 | `infra/server/panel/faults.ts`; `infra/server/panel/error-journal.ts` reads the lines | Unit; panel drill |
| FR-005 | Lines in the journal, outside the database | Unit |
| FR-007 | `infra/server/panel/incident-notice.ts`: nine messages at once, and the tenth waits ten minutes and stands for the others | Unit |
| FR-008, FR-015 | Screens Logs and Acessos of the panel; `FailureNotice` shows the code to the customer | Panel drill; `e2e/failure-code.spec.ts` |
| FR-009 | `ErrorScanner` of the architecture test; a comment that begins with `Expected:` gives the reason. The services outside the server are wrapped, so their failures are kept even when the product goes on | Architecture test; unit |
| FR-010 to FR-012 | `packages/adapters/src/request-trace.ts` | Unit |
| FR-013 | `packages/domain/src/log-line.ts` | Unit |

## 4. Data model

The shape of a line is in `log-line.ts`, with the version `1`. The agent keeps `fault` and `occurrence` in
its SQLite file (040, section 4). `journal_place` keeps the cursor of the journal after the last line that
was counted, in the same transaction as the count. There is no migration in PostgreSQL.

## 5. Interfaces and contracts

Every answer carries `x-request-code`, and an allowed origin may read it. An answer keeps its body:
`{ code, fields }`. An answer that comes from an error also carries the headers of the allowed origin: without
them the browser hid every `500`, and the customer read a failure of the network.

`GET /v1/app/auth/session` answers `200 { "email": null }` to a visitor. A `401` was an error in the browser of
each visitor of the site.

## 6. Security and privacy

The words of an error that another library made are written as `[hidden]`, because they can quote a value.
A path that has no route is written as `(no route)`. Only the words of a failure at the start are kept: no
customer visits a process that starts.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A storm of one error fills the disk | Fifty lines in a minute for each error, then a count |
| The line that ends a storm shows an older error, and a restart of the agent could skip it | The agent goes on from the cursor of the journal, never from the time of an error |
| A request with thousands of queries | The first two hundred steps, then a count |
| An error without a kind looks the same as a defect | The architecture test refuses one in the runtime code of the backend |
| Following a request costs time | Measured on 2026-12-29 with six queries for each request on PostgreSQL, 376 rounds of 100 requests with and without it: 5.33 ms and 5.15 ms, 3.4% more |

## 8. Decisions

[0063](../../decisions/0063-errors-in-the-journal.md)

## 9. Rollout

It starts with the release that has it. The former release writes no such line, and the panel then shows no
error of the API.
