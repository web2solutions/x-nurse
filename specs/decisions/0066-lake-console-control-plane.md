# 0066: Lake console is the control plane; workers stay separate processes

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner requests of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, 034-catalog-data-lake, decision 0064, decision 0065

## Context

The owner wrote that the UI and the crawlers are not the same service, and that one must not stop the other. Decision 0064 then forbade the console from starting a crawl. The owner then wrote that everything that happens in the lake must be managed in the UI: input, output, and data manipulation. Those two requests meet if the console is the control plane and each lake command still runs as its own detached process.

## Decision

- The console is the only operator surface for lake input, output, and data manipulation.
- Build, verify, collect, gap crawl, judge, search, lookup, promote, restore, approve, and reject are started or recorded from the console.
- Each long command runs as a detached worker process. The console does not execute that command in the HTTP handler and does not wait for it.
- Stopping the console does not stop a worker. Stopping a worker does not stop the console.
- The console never receives a product database credential. Catalog export stays the product command of 034.

## Consequences

- The operator no longer needs a separate terminal for ordinary lake work.
- A long crawl cannot freeze approve and reject.
- Decision 0064 remains the record of the earlier split. This record replaces the rule that the console must not launch a worker.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Console runs crawl inside the HTTP handler | Blocks the UI; 0064 already rejected that coupling |
| Console never starts a worker | Contradicts the later owner request that the UI manage every lake action |
| Console holds the product database credential to run export | 034 keeps that credential out of the lake process |
