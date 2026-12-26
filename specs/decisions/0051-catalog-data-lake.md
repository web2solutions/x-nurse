# 0051: Catalog data lake on the owner Mac

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Eduardo Almeida (owner answers of 2026-12-25), recorded by Cursor
- **Related specs:** 034-catalog-data-lake, 006-seed-and-catalog-import, 019-hosted-catalog-seed, decision 0007

## Context

The catalog is loaded from committed files. Decision 0007 put collectors, a trainable extractor, and a resolver in Python, outside the product, and forbade the pipeline from opening the product database. The owner then asked for a data lake of domain data already produced, running on this Mac, used by agents and collectors, used to train product bots, and used as the catalog source instead of hand-edited seed files.

The owner chose a store lighter and more robust than Postgres for many concurrent agents: immutable files, one directory per run. The owner chose Go for extraction. Python may manipulate data only when a job is necessary and the reason is plausible. On 2026-12-25 the owner also chose to port the resolver, keep the extractor as a span gate, query promoted files with a read-only in-process engine, schedule jobs while the Mac is awake, and keep the lake in the extraction repository.

The owner accepted this record on 2026-12-25. Decision 0007 stays in force for identity, span, name guard, and the ban on opening the product database. This record changes the lake store and the extraction language. Spec 034 lets a quality agent resolve a lake conflict when the resolution quotes a span, and lets a collector follow a further public link on an accepted host. After launch the public page still shows only operator-confirmed values.

## Decision

- The lake lives on the owner's Mac, in the extraction repository, outside the product repository.
- The store is immutable files. Bronze evidence is line-delimited records. Silver and gold are columnar files plus a manifest and a checksum. Each run writes its own directory. A write finishes by rename. An incomplete run is quarantine.
- There is no Postgres, no SQLite lake, and no shared writable database file.
- Agents may query promoted columnar files with a read-only in-process engine. That engine is not the store.
- Go extracts: collectors, run close, manifests, checksums, compaction.
- Go also runs the span gate and the resolver of spec 034. The Python pipeline is the reference to port, then it is retired after the same evidence and change-set tests pass.
- Python may manipulate lake data only when the plan names the job and the reason. No such job is named in the first slice.
- The lake does not open the product database and holds no product database credential.
- Customer-zone rows are sealed. Consent is required. Crawlers never read that zone.
- The local seed may read a promoted snapshot. Continuous integration and the hosted seed of spec 019 apply a promoted artifact and do not depend on the Mac.
- Jobs may be scheduled while the Mac is awake. Sleep does not promote gold.
- A collector may follow a further public link only on an accepted host, with crawl rules, throttle, no login, and no account page.
- A quality agent may resolve a lake conflict only with a quoted span. That resolution does not publish the value.

## Consequences

- Decision 0007's language rule for collectors and the resolver is superseded for the lake. Its fact rules stay.
- Many collectors can write at once because they do not share a writer lock.
- The Mac sleep and the 16 GB laptop budget rule out a second database daemon for the lake.
- Hosted catalog refresh stays a pipeline artifact, not a live mount of the laptop.
- A later Python manipulation job needs a plan line and a pinned Python. The Mac today has only the system Python, which is not that pin.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Postgres as the lake | Heavy on this Mac; three product databases already run; weaker fit for many file-producing agents |
| SQLite as the lake | One writer per file; many agents queue |
| A shared analytical database file as the store | Multiple processes cannot write that file safely |
| Keep collectors in Python | The owner chose Go for extraction: cheaper concurrency for many collectors |
| Keep the resolver in Python for the first slice | The owner chose to port the resolver |
| Seed and hosted CI read the live Mac lake | The hosted runner cannot depend on the laptop being awake |
| Customer health in the same zone as catalog evidence | Constitution VI; crawlers must not read member records |
