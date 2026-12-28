# 0071: Catalog data enhancement uses local Qwen

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 041-lake-translation-ingestor, 034-catalog-data-lake, 039-lake-gap-crawlers

## Context

The owner asked for a translation ingestor for catalog gaps in English and Portuguese. The owner then wrote: use Qwen; this will be the first continuous catalog-data enhancement job that uses Qwen. The lake stays on the Mac. The lake process budget is two threads and 384 MiB, which cannot load Qwen. A hosted translation service would send catalog text off the Mac.

## Decision

- Catalog-data enhancement jobs that need a model use local Qwen on the Mac.
- Translation of catalog gaps is the first of those jobs.
- A Go lake service scans the export, calls the local Qwen service on loopback, and writes pending findings. The lake process does not load the model.
- The lake console starts, stops, and shows that Go service.
- A code model and a review model are refused for translation. Translation uses a general local Qwen.
- The proposal is a pending finding. A person approves or rejects it. The product database stays unchanged.
- Continuous integration uses a fixture. It does not call Qwen.
- A hosted translation service is out. Using one is a written reversal of this record.

## Consequences

- Later enhancement jobs reuse the same local Qwen path.
- The live translation run needs a general Qwen on the Mac before it starts.
- CI stays offline from the model.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| A hosted free translation service | The owner chose Qwen. Catalog text stays on the Mac |
| A cheap model that is not Qwen | The owner chose Qwen |
| Load Qwen inside the lake process | The lake budget is 384 MiB |
| Use the installed code or review Qwen | Those models are not the translation job |
