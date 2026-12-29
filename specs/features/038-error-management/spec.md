# Spec 038: Errors, logs, and traces of the backend

- **Status:** Done (approved by the owner on 2026-12-27)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-29
- **Related:** 002-platform-backend (FR-001, FR-032, NFR-006), 035-own-server (FR-011, FR-017), decision 0063

## 1. Problem

When the backend fails, the visitor gets a code and the server keeps one line in its journal. Nobody can
say how often it happened, since when, in which version, or whether it is over. Most errors are thrown
without a kind, and about seventy places catch one, some without a trace. The product is public since
2026-12-27, so the owner needs to know of a failure before a customer tells it.

## 2. Goals

- Every error of the backend has a kind, a stable code, and the correlation code of its request.
- Every unexpected error is kept with enough detail to repair it, also while the database is down.
- Equal errors are one entry with a count, and a failure that matters is an incident with a start and an end.
- Every request can be followed from its start to its answer, by its own code.
- It costs nothing more per month, and no data of a customer leaves the server.

## 3. Non-goals

- Errors of the browser and of the site pages. They can use the same store later.
- Statistics of all queries together. They belong to 035/AC-017.11.
- A change of the answers that the apps already understand.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the server and the product | To see what failed, whether it goes on, and what to do |
| Developer | Repairs the product | The place in the code, the version, and the correlation code |
| Customer | Uses the app | A clear answer, and a code to give to the support |

## 5. User scenarios

### Scenario 1: a release brings a failure

1. A new version answers `500` on one route.
2. The owner gets one message, and the panel shows the incident, the route, and the version where it began.
3. The owner returns to the former version. The error stops, and the incident closes by itself.

### Scenario 2: a customer asks for help

1. The customer gives the code that the app showed.
2. The owner types it in the panel and sees what failed, where, and when.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Every error that the backend throws has a kind of one closed set, with a stable name, a stable code, the correlation code of its request, its cause, and metadata of listed fields. | Must |
| FR-002 | One place turns an error into an answer. The answers of today keep their status and their code, and also carry the correlation code. | Must |
| FR-003 | Every unexpected error of a request, of a scheduled job, of the start, and of work that no request waits for is kept. An expected refusal, such as a wrong password, is not an error. | Must |
| FR-004 | Equal errors are one entry: first and last time, count, versions, routes, and the last twenty occurrences. | Must |
| FR-005 | What is kept does not depend on the database, joins every process of the API, and never delays or breaks an answer. | Must |
| FR-006 | An incident opens when an error is new in a version, or happens ten times in five minutes, or when the process does not start. It closes after thirty minutes without the error, and opens again if it returns. | Must |
| FR-007 | The owner gets one message when an incident opens and one when it closes, and never more than ten in an hour. | Must |
| FR-008 | The panel of the server lists the incidents and the errors, says in plain words what happened and what to do, finds one by its correlation code, and marks one as resolved. | Must |
| FR-009 | A place that catches an error and goes on reports it, or says in the code why it is expected. | Must |
| FR-010 | Every request has a request code that the server makes, also a refused one, a job, and the start of a process. The answer carries it. The correlation code that a caller may send stays beside it, and never replaces it. | Must |
| FR-011 | The code of the request, its route, the version, and the process follow the work by themselves, through every wait, so that an error, a log line, a query, and a call to another service all carry them. | Must |
| FR-012 | Each request leaves one complete trace: its route, its answer, its time, and each step in order with its own time and result. A step is a query, a call to another service, a mail, or a use case. The checks of health and the jobs of the server leave one only when they fail or are slow. | Must |
| FR-013 | Errors, log lines, and traces are kept serialized, one JSON object in each line, in one published shape with a version. No free text is written beside them. | Must |
| FR-014 | An error gives all its data by itself when it is serialized: name, code, kind, status, message, request code, correlation code, time, version, process, route, place in the code, metadata, and the whole chain of its causes. | Must |
| FR-015 | The panel shows the trace of a request from its code, step by step, and marks the step that failed and the slowest one. | Must |

### Acceptance criteria

- **AC-001.1** — Given the runtime code of the backend, when the architecture test runs, then no place throws an error without a kind.
- **AC-002.1** — Given each kind of error, when a route throws it, then the answer has the status of the kind, the stable code (`internal` for a defect, whose own code stays in the log), and the correlation code, and neither the message nor the place in the code.
- **AC-002.2** — Given the contract tests of today, when they run, then every answer is the same but for the correlation code.
- **AC-003.1** — Given a route, a job, and a work without a request that fail, when each fails, then each is in the store with its origin.
- **AC-003.2** — Given a wrong password or an invalid field, when it is refused, then the store has nothing new.
- **AC-004.1** — Given the same failure a thousand times on two processes, when the owner looks, then there is one entry with the count 1000 and twenty occurrences.
- **AC-005.1** — Given that the database is down, when a request fails, then the error is in the store.
- **AC-005.2** — Given that the index of errors is missing or damaged, when a request fails, then the answer is the same, and the index is made again from the log.
- **AC-006.1** — Given an error that was never seen in the version in use, when it happens once, then an incident opens; when it does not return for thirty minutes, then it closes.
- **AC-007.1** — Given a hundred different failures in an hour, when the messages are counted, then there are at most ten, and the last one says how many it stands for.
- **AC-008.1** — Given an incident, when the owner opens the panel, then the first screen counts it, and the screen of errors shows the kind, the route, the version, the count, the place in the code, and what to do.
- **AC-008.2** — Given the correlation code of a failed request, when the owner types it, then the panel shows that occurrence.
- **AC-009.1** — Given the places that catch an error, when the architecture test runs, then each reports it or names a reason.
- **AC-010.1** — Given a normal request, a refused origin, a body that is too large, a job, and a start, when each ends, then each has its own request code, and a request also has it in the answer.
- **AC-010.2** — Given a caller that sends the request code of another request, when it is answered, then the server made a new one.
- **AC-011.1** — Given two hundred requests at the same time, each with several queries, when they end, then no line carries the code of another request.
- **AC-012.1** — Given a request that makes three queries and one outside call, when it ends, then its trace has the four steps in order, with times that fit in the time of the request.
- **AC-012.2** — Given a request that fails in the second query, when it ends, then the trace is kept, and that step has the code of the error.
- **AC-012.3** — Given a check of health or a job of the server, when it ends well in less than one second, then it writes no trace; when it fails, when a step of it fails, or when it takes longer, then it does.
- **AC-013.1** — Given the output of the API in a run of every route, when each line is read, then each is a JSON object of the published shape.
- **AC-014.1** — Given an error with two causes, when it is serialized and read again, then the three are there with their data, and a cause that points to itself does not stop it.
- **AC-015.1** — Given the code that a customer reads on the screen, when the owner types it in the panel, then the steps of that request are shown.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Keeping an error takes less than 5 ms, the log stays below 500 MB, and the index below 5 MB. | Load test with 200 errors per second |
| NFR-002 | No health data, password, token, e-mail, body, or query string is kept. | Test that searches the store for seeded values |
| NFR-004 | Following a request adds less than 5% to its time. | The load test of 035, with and without it |
| NFR-003 | No new monthly cost and no new process on the server. | List of services |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Kind | One class of the closed set: validation, not found, unauthorized, forbidden, conflict, locked, not implemented, dependency, internal |
| Entry | Equal errors: the same kind, code, and place in the code |
| Occurrence | One time that an entry happened: time, route, correlation code, version, process |
| Request code | Made by the server for one request, job, or start |
| Trace | The steps of one request, in order, with their times |
| Incident | The time during which an entry matters, from its opening to its end |

## 9. Health data and privacy

- **Data involved:** none of a customer. "All the data" of an error means all of its diagnosis. A closed list
  says which metadata is written, and any other field is written only by its name, with `[hidden]`. The
  message of an error of the database or of another library is hidden too, because it can quote the value that
  it refused: its class, its code, the table, and the constraint are kept. A query is kept as its shape, with
  `$1` in place of each value. The route is kept as its pattern, `/v1/app/exams/:id`, and never with the value.
- **Who can see it:** the owner, in the panel of the server, with password and phone code.
- **Retention and deletion:** log lines, traces, and occurrences 30 days or 500 MB, whichever comes first, entries and incidents 180 days without a new occurrence.
  Neither the log nor the index is in the copies of the database.

## 10. Edge cases and errors

- The report itself fails: it is never reported again, so that there is no loop.
- A storm of errors: above fifty occurrences in a minute of one entry, one line stands for the rest, with their count.
  That line is written after newer errors may have come, and it still counts once when the panel starts again.
- A request makes thousands of steps: the first two hundred are kept, and the count of the others.
- A request ends without an answer, because the visitor left or the process stopped: the trace says so.
- The disk is full: the oldest lines of the log go first.
- Two processes meet a new entry at the same time: one entry and one incident.
- The clock of the server goes back: an entry never ends before it starts.

## 11. Open questions

None. Each default above is a decision that the owner can reverse.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created at the owner's request (XNU-494) | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-010 to FR-015: the owner asked for serialized errors and logs, classes that give all their data, a code for each request, and its complete trace by asynchronous storage | Claude Code for Eduardo Almeida |
| 2026-12-28 | FR-012, AC-012.3: 361 of the 373 lines that the API wrote in one hour were checks and jobs that went well. The owner asked for less log | Claude Code for Eduardo Almeida |
| 2026-12-29 | AC-002.1: a defect answers `internal`, as AC-002.2 already asked. T-005 to T-008 are built (XNU-546). No requirement changed | Claude Code for Eduardo Almeida |
