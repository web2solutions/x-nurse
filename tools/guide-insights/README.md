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
- `data/compound-side-effects.json` preserves the reviewed compound entries from #294
  (XNU-302). It is keyed by attached product slug and is independent of the caches
  overwritten by `--fetch`. Keep only published fields. Both the public name guard and
  the insights contract apply before a seed is written.
- Steroids, SARMs, and supplies use the same command. The sentences are written from
  structured facts: the compound snapshot, `seed/stacks.json`, and the committed source
  cache in `data/source-cache.json`. Chemistry (formula, mass, CAS, CID) stays in
  `data/pubchem-cache.json`. `generate --fetch` refreshes both caches; `check` never
  opens the network. A blend, or a name that is not one CID, stays a chemistry gap.
  Half-life hours are filled only when the snapshot text has one number and one unit.
  Source notes, stack summaries, and member notes are not copied. The records are
  appended to `seed/peptide-guide.json` and the insight blocks are merged into the
  insights seed by slug. A slug that already has a peptide guide, such as hCG and hMG,
  is left on that record. The import attaches the others to the product the snapshot
  already created and does not insert a peptide.

```sh
bun run --filter @x-nurse/guide-insights generate -- --fetch
bun run --filter @x-nurse/guide-insights generate
bun run --filter @x-nurse/guide-insights check
```

The import (`bun run seed`, XNU-135) merges this file into the guide change set by slug;
`GET /v1/public/catalog/products/<slug>` then serves `guide.insights`, and the product
page renders the insights widgets for the seeded peptides.
