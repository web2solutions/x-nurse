# 0069: Lake Manager talks to workers through loopback gRPC

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, decision 0066, decision 0067, decision 0068

## Context

Decision 0066 makes the console the control plane and keeps each lake command in a detached worker process. The owner then wrote that the Lake Manager talks to components such as the crawler through gRPC. The browser still needs HTTP and a websocket. The worker must keep running if the console stops.

## Decision

- Each lake worker process serves a gRPC API on the local loopback.
- The Lake Manager is the gRPC client. It starts crawl, judge, and the other lake jobs through that API.
- The console may launch a detached worker, then call it over gRPC. It does not run the worker inside the console process.
- The browser talks to the console through HTTP and the websocket. It does not speak gRPC.
- A worker refuses a listen address that is not loopback.
- Stopping the console does not stop the worker. Stopping the worker does not stop the console.

## Consequences

- Manager and crawler share a typed contract instead of only a process spawn.
- The operator UI stays a React SPA on the console origin.
- A worker port stays on the Mac loopback.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Console starts the worker and talks only through files | The owner asked for gRPC between manager and crawler |
| Browser calls the crawler gRPC API | Couples the UI to the worker; 0066 keeps the console as the only operator surface |
| Worker listens on a public address | The lake stays on the Mac loopback |
| Manager runs the crawl in the console process and exposes gRPC there | Breaks the process split of 0066 |
