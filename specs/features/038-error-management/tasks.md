# Tasks 038: Errors, logs, and traces of the backend

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-29

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | The kinds, and an error that gives all its data | FR-014 / AC-014.1 | — | `backend-error.test.ts` |
| T-002 | One trace for each request, by asynchronous storage | FR-010 to FR-013, NFR-002 / AC-010.2, AC-011.1, AC-012.1, AC-012.2 | T-001 | `request-trace.test.ts`, `request-trace-pipeline.test.ts` |
| T-003 | An error with a kind becomes its answer, and a refusal is not kept | FR-002, FR-003 / AC-002.1, AC-003.2 | T-001 | `request-trace-pipeline.test.ts` |
| T-004 | The panel joins equal errors, opens incidents, and shows the trace | FR-004, FR-006, FR-008, FR-015 / AC-006.1, AC-008.1, AC-008.2 | T-002 | `server-panel-live.test.ts`, panel drill (it types the code of an answer and opens the steps) |
| T-005 | Give a kind to each of the hundred or so places that throw a plain error, with the architecture test | FR-001 / AC-001.1 | T-003 | `architecture.test.ts`, `error-scanner.test.ts` |
| T-006 | Each place that catches an error reports it or says why it is expected, with the architecture test | FR-009 / AC-009.1 | T-005 | `architecture.test.ts`, `error-scanner.test.ts`, `request-trace.test.ts`, `operations-flow.test.ts` |
| T-007 | A message to the owner when an incident opens and closes, ten in an hour at most | FR-007 / AC-007.1 | T-004 | `incident-notice.test.ts`, panel drill |
| T-008 | The code of the answer on the screen of the customer (AC-015.1), codes for jobs, the count of a thousand errors on two processes, which a restart of the agent keeps exact, the index made again from the log, and the cost under load | FR-005, FR-010, NFR-001, NFR-004 / AC-003.1, AC-004.1, AC-005.2, AC-010.1, AC-015.1 | T-004 | `e2e/failure-code.spec.ts`, `failure-notice.test.ts`, `request-trace.test.ts`, `request-trace-pipeline.test.ts`, `incident-notice.test.ts`, panel drill; the cost is in section 7 of the plan |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008

## Done when

- [x] Every `FR`/`NFR` in the spec is covered by at least one task
- [x] Every acceptance criterion has a passing automated test
- [x] Spec status set to `Done` and `specs/README.md` index updated
