# 0067: The public reads of the API are cached on Redis

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 039-static-site-and-read-cache

## Context

The owner decided that the reads of the API have a cache on Redis, in a class of its own, with a default time to live,
and that events after each write clear the cache of what changed. The API runs in more than one process.

## Decision

`ReadCache` keeps the answer of a route that says its content groups. The key holds a number for each group. Clearing a
group gives it a new number, so a read that began before the write cannot bring the old answer back, and nothing has to
be searched. `ContentEvents` tells the cache first, and then the site.

Only public answers that are the same for everybody are kept. A route with a session or a token cannot be marked: a
test refuses it. The answers for a person go to the database, because their data is health data (constitution VI).

Redis comes from the packages of Ubuntu. It listens only on a local socket, writes nothing to the disk, and has a
limit of memory. The client is the one of Bun, so no package is added. Without Redis the API reads the database.

## Consequences

- One more service on the server, with 128 MB at most.
- A clearing that fails joins the present queue of the site refresh, and is repeated each minute.
- A write that does not pass through the API has to clear the cache itself. The release does it.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Memory of each process | Each instance would have its own answer, and an event would clear only one of them. |
| Every read, with the data of the person | Health data would stay readable in a second store. |
| Searching and deleting the keys of a group | It is slow, and a read that is running puts the old answer back. |
