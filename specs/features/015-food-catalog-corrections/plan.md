# Plan 015: Food catalog corrections

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-17

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 015 approved on 2026-12-17 |
| II. Spec is source of truth | Pass | |
| III. Testable requirements | Pass | One test per acceptance criterion |
| IV. Traceability | Pass | Tests and commits name FR and AC ids |
| V. Explicit uncertainty | Pass | Closest rows carry their reason in the data file |
| VI. Health data is sensitive | N/A | Shared reference data |
| VII. Simplicity | Pass | One data file, one table, one migration; the importer reuses the confirmed-value rule |
| VIII. Decisions are recorded | Pass | Section 11 of the spec |
| IX. Public artifacts stay neutral | Pass | |

## 2. Approach

The correction file `packages/adapters/data/food-corrections.json` is built once, by hand-chosen
matches, from the USDA SR Legacy download of April 2018. It holds, per catalog source id, the
row used, the corrected values (each with its own row, so a fallback row is visible), and the
added household measures with the portion text of the table.

A migration loads it into a new shared table `published_nutrients`, adds the USDA measures to
`published_measures` (which gains a `reference` column, because a USDA portion has no page), and
writes the corrected values into the working column of `food_nutrients`, skipping every field
an operator confirmed. The snapshot column keeps the imported number, so undoing the migration
puts it back. Undo removes a row it added (no snapshot) only while that row still holds the
published value, so a value an operator wrote by hand afterwards stays.

Fiber joins the catalog nutrient keys. The food importer takes the published values as a third
input: a field that is not confirmed takes the published value over the snapshot, both for an
existing food and for a new one. So a fresh database (migrations, then the import) and an
existing one end with the same values.

The provenance view of the catalog editor gains, per field, the published source when the
working value is the published one.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001–FR-004 | Correction file, `published_nutrients`, migration, importer | Migration test; e2e on the member's sheet and day |
| FR-005 | `published_measures` rows with `reference` | Migration test; e2e in the logger |
| FR-006 | Provenance field `published` | Unit test of the editor; e2e in the backoffice |
| FR-007 | `FoodImporter.plan` third input | Unit test of the importer; e2e of the import |
| NFR-001 | Data file in the repository | Module graph test of 008 |
| NFR-002 | Migration `down` | Migration undo test |

## 4. Data model

```
published_nutrients (source_id text, nutrient text, value numeric NOT NULL,
                     source text, reference text, closest boolean,
                     PRIMARY KEY (source_id, nutrient))
published_measures  + reference text; page becomes nullable;
                     CHECK (page IS NOT NULL OR reference IS NOT NULL)
```

## 5. Interfaces and contracts

- `provenanceFieldSchema` gains `published: { source, reference, closest } | null`.
- `FoodImportStore` gains `publishedValues()`.
- Measures read by the shelf keep `source.page`, now nullable, and gain `source.reference`.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A closest row misleads | The reason is stored in the reference and shown to the catalog editor, who can confirm another value |
| The importer overwrites a correction | The importer applies published values; unit and e2e tests of AC-007.1 |
| An operator's value is overwritten | The migration and the importer skip confirmed fields; tested |
