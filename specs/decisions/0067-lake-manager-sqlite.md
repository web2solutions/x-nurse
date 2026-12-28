# 0067: Lake Manager uses local SQLite; the lake store stays files

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, 034-catalog-data-lake, decision 0053, decision 0066

## Context

Decision 0053 stores the lake as immutable files and refuses Postgres and SQLite as the lake. On 2026-12-26 the owner refused Snowflake, refused DuckDB as the lake store, and kept the Go reader. The owner then asked for a Lake Manager in the UI, with separate worker processes, live updates, and every lake input and output. The owner then wrote that a database engine may support that manager if needed.

The manager must record jobs, worker state, and a console index while crawlers and the console run as separate processes. Directory scans do not give that coordination. Replacing the lake store would reverse 0053 and 034/FR-016.

## Decision

- The lake store stays immutable run directories.
- The Lake Manager uses one local SQLite file, `manager.sqlite`, beside the lake root.
- That file holds jobs, worker state, and the console index. It is not bronze, silver, gold, or evidence.
- The engine is SQLite in process. There is no database daemon.
- Snowflake, DuckDB, and Postgres are not used for the manager.
- Workers and the console open the same SQLite file. WAL mode is on.

## Consequences

- The UI can list jobs and live state without scanning every run on each websocket tick.
- A lost manager file can be rebuilt from the run directories. Evidence is not only in SQLite.
- 0053 still governs lake artifacts. This record covers manager coordination only.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| No database; scan lake directories | Weak job state across detached workers |
| SQLite as the lake store | Reverses 0053; many collectors need independent run directories |
| DuckDB | Owner refused it as the lake store; it is a poor multi-process writer |
| Postgres | Heavy on this Mac; 0053 already refused it as the lake |
| Snowflake | Owner refused it; the lake stays on the Mac |
