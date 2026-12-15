# @x-nurse/guide-insights

Exports the curated guide-insights blocks (guide v4, XNU-148) into
`seed/peptide-guide-insights.json`.

- `data/insights-source.json` — the curated blocks, keyed by catalog slug. Every figure
  carries a reference (`pk.ref`, `trial.ref`); facts are short Portuguese rewrites, never
  copied prose; no store, site, or brand names (constitution IX); `basis: 'trial'` only
  with a published human trial; `incidencePct` only when the source states the number.
- `src/insights-exporter.ts` — the pipeline: name guard scan, normalization (empty fields
  are omitted, mirroring the x-extract `_filled` rule), contract validation (an invalid
  block drops only that slug, with a warning), and hard errors for unknown slugs, synergy
  partners outside the catalog, and missing references.
- `src/cli.ts` — `generate` writes the seed; `check` compares it without writing.

```sh
bun run --filter @x-nurse/guide-insights generate
bun run --filter @x-nurse/guide-insights check
```

The import (`bun run seed`, XNU-135) merges this file into the guide change set by slug;
`GET /v1/public/catalog/products/<slug>` then serves `guide.insights`, and the product
page renders the insights widgets for the seeded peptides.
