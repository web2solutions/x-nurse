# 0063: Errors use the jumentix classes and the journal of the server

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 038-error-management, 035-own-server

## Context

The owner asked to reuse the error classes of jumentix (MIT, the same owner, commit `1cd758be`) and to
study a store that is adequate and cheap. The server has 4 GB of memory, two processes of the API, one of
the site, and a panel that works while the API and the database are down. Errors matter most in exactly
that moment. The content of an error can hold health data.

## Decision

**Classes.** `BaseError` and the kinds of `apps/backend-template/src/infra/exceptions` come to
`packages/domain`, in the way that `packages/persistence-contracts` already separated them from the
application: the correlation code comes from a function that the API registers. What changes here:

- The stable codes of x-nurse stay. The `GENERIC.*` code of jumentix chooses the status.
- `toJSON` gives everything of the diagnosis: the fields of jumentix, and also the status, the request code, the
  route, the version, the process, and the whole chain of causes. jumentix writes `JSON.stringify(cause)`,
  which gives `{}` for an error and loses the reason.
- The answer to a visitor is another shape, with the code and the request code only. jumentix sends the message
  of the error to the caller.
- Metadata passes a closed list, and the message of a foreign cause is hidden, because both can hold health data.
- A kind for a dependency that fails (mail, exchange rate, AI) is added, because it is not our defect.

Expected refusals that the use cases already return as results stay results.

**Context.** One `AsyncLocalStorage`, as the `Context` of jumentix, opened by the request pipeline, by each job, and
by the start. It holds a typed record, and not a free map: request code, correlation code, route, version,
process, and the steps. The database client and the client of outside calls write their steps there, so no use
case changes for it. The domain does not know it: it receives the codes from a function.

**Store.** No SQL, and nothing new to install. A log only grows by its end, so it needs no database.

- The journal of the server is the log. The API already writes JSON lines there, it keeps 30 days in at most
  500 MB, and it works while PostgreSQL is down. Each error, log line, and trace is one
  JSON object in one line, in a shape of `packages/contracts` with a version.
- The agent of the panel follows the journal and keeps a small index, `/var/lib/xnurse/errors.json`: one item
  for each kind of failure, with its count, versions, routes, and incidents. It has one writer and at most 500
  items. An occurrence and a trace are read from the journal by the request code.

## Consequences

- An error is kept while PostgreSQL is down, and a storm of errors does not load the database of the product.
- The index can be made again from the journal of the last 30 days. Older counts are lost with the file.
- Free questions over months of logs are not possible. If they are needed, or if there is a second server,
  VictoriaLogs reads the same lines: one program, made for logs, and small in the tests that were read.
- The log is lost with the server. It holds a diagnosis, and not data of the product.

## Alternatives considered

Prices and memory were read on 2026-12-27, most of them in pages of third parties. None was measured on this
server.

| Option | Cost per month | Why not chosen |
| --- | --- | --- |
| The PostgreSQL of the product | 0 | It is down in the worst moment, and a storm of errors would add load to it. |
| A SQLite file | 0 | A database for lines that only grow. Two processes of the API would write to one file. |
| VictoriaLogs on the server | 0, tens of MB of memory in small installations | One more service, for a search that the journal already does at this size. The next step when it does not. |
| Grafana Loki on the server | 0, hundreds of MB of memory | Heavier than VictoriaLogs, for the same use. |
| GlitchTip on the server | 0, 256 to 512 MB of memory | More processes, a database, and a public door to maintain. |
| Sentry, free plan | 0, one user and 5,000 errors | The details leave the server, and the limit ends during a storm. |
| Sentry, Team plan | About US$ 26 to 29, 50,000 errors | A cost and the same privacy problem. |
