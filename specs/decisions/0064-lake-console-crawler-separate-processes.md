# 0064: Lake console and crawlers are separate processes

- **Status:** Superseded by 0066
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, decision 0063, decision 0053

## Context

The owner asked to see the lake console with crawler results as they arrive. The owner then wrote that the UI and the crawlers are not the same service, and that one must not stop the other. The first console implementation called `crawl-gaps` inside the HTTP handler, so a crawl blocked the console and tied the two lifetimes together. Decision 0063 chose Go HTML on the loopback. It did not decide process boundaries.

## Decision

- The console, each gap crawler, and the finding judge run as separate processes.
- They share only lake files on the Mac.
- The console does not start, stop, or wait on a crawl or a judgment.
- Stopping the console does not stop a crawl. Stopping a crawl does not stop the console.
- The crawler writes each finding to the open run as soon as it is accepted. The console reads those files and shows them while the run is still open.
- The same Go binary may still provide the three commands. The process boundary is what the owner required.

## Consequences

- The operator starts the console and the crawler separately.
- A long crawl cannot freeze approve and reject.
- An incomplete run stays quarantine until `complete.json` exists, and the console may still show findings already written.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Console starts the crawler in the same process | The owner said one service must not stop the other |
| Console starts the crawler as a child process | Stopping the console would still be able to stop the child |
| Shared in-memory queue between UI and crawler | Couples the lifetimes; lake files already exist |
