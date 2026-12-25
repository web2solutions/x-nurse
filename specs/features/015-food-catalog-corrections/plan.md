# Plan 015: Food catalog corrections

- **Spec:** [spec.md](spec.md) (Approved; the owner approved the amendment of 2026-12-25)
- **Status:** Approved
- **Author:** Eduardo Almeida
- **Last updated:** 2026-12-25

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the amendment of 2026-12-25. Product implementation has not started. |
| II. Spec is source of truth | Pass | Closest-row copies are no longer working values |
| III. Testable requirements | Pass | Each acceptance criterion has a named check. AC-003.2, AC-004.2, and the 2026-12-25 empty-field rules wait for T-007. |
| IV. Traceability | Pass | Tests and commits name FR and AC ids |
| V. Explicit uncertainty | Pass | With no own row, the field stays empty |
| VI. Health data is sensitive | N/A | Shared reference data |
| VII. Simplicity | Pass | One data file, one table, one migration; the importer reuses the confirmed-value rule |
| VIII. Decisions are recorded | Pass | Section 11 of the spec |
| IX. Public artifacts stay neutral | Pass | |

## 2. Approach

The correction file `packages/adapters/data/food-corrections.json` is built once, by hand-chosen
matches, from the USDA SR Legacy download of April 2018. It holds, per catalog source id, the
food's own row, the corrected values from that own row, and the added household measures with
the portion text of the table. When SR Legacy has no own row, the catalog looks up that food's
own row in another published table whose reuse the catalog may store. With no own row, the
field stays empty. A closest-row value is not written as the working value. Chicken is not
copied onto alligator. The owner approved the 2026-12-25 amendment. Product implementation
has not started.

A migration loads it into a new shared table `published_nutrients`, adds the USDA measures to
`published_measures` (which gains a `reference` column, because a USDA portion has no page), and
writes the corrected values into the working column of `food_nutrients`, skipping every field
an operator confirmed from the food's own row. A closest-row copy is cleared even when an
operator confirmed it. The snapshot column keeps the imported number, so undoing the migration
puts it back. Undo removes a row it added (no snapshot) only while that row still holds the
published value, so a value an operator wrote by hand afterwards stays.

The 015 migration already ran on any database that has the catalog. Editing
`food-corrections.json` does not run that migration again. After owner approval, a later
migration rewrites already-stored closest-row working values, including on the hosted catalog.
With no own row, that later migration leaves the field empty.

Fiber joins the catalog nutrient keys. The food importer takes the published values as a third
input: a field that is not confirmed from the food's own row takes the published own-row value
over the snapshot, both for an existing food and for a new one. When no own row publishes the
field, the working value stays empty. The importer does not restore the snapshot number into
that emptied field, including a false zero. A later import does not overwrite the emptied
field with the snapshot. So a fresh database (migrations, then the import) and an existing one
end with the same values.

The provenance view of the catalog editor gains, per field, the published source when the
working value is the published one.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001–FR-004 | Correction file, `published_nutrients`, migration, importer; own-row lookup in another published table; empty field when no own row exists | Migration test; e2e on the member's sheet and day |
| FR-005 | `published_measures` rows with `reference` | Migration test; e2e in the logger |
| FR-006 | Provenance field `published` names the food's own row | Unit test of the editor; e2e in the backoffice |
| FR-007 | `FoodImporter.plan` third input; emptied field stays empty; confirmed own-row value kept; confirmed closest-row copy cleared | Unit test of the importer; e2e of the import |
| NFR-001 | Data file in the repository | Module graph test of 008 |
| NFR-002 | Migration `down` | Migration undo test |

## 4. Data model

```
published_nutrients (source_id text, nutrient text, value numeric NOT NULL,
                     source text, reference text, closest boolean,
                     PRIMARY KEY (source_id, nutrient))
-- After the 2026-12-25 amendment, a closest-row value is not written as the
-- working value. The catalog looks up the food's own row. With no own row,
-- the field stays empty.
published_measures  + reference text; page becomes nullable;
                     CHECK (page IS NOT NULL OR reference IS NOT NULL)
```

## 5. Interfaces and contracts

- `provenanceFieldSchema` gains `published: { source, reference, closest } | null`. After the 2026-12-25 amendment, a working value names the food's own row. A closest-row mark is not a working-value source.
- `FoodImportStore` gains `publishedValues()`.
- Measures read by the shelf keep `source.page`, now nullable, and gain `source.reference`.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A closest row misleads | A closest-row value is no longer the working value. The catalog looks up the food's own row in another published table. With no own row, the field stays empty. Chicken is not copied onto alligator |
| A shipped 015 migration will not pick up a JSON edit | A later migration rewrites already-stored closest-row working values on an existing database, including the hosted catalog |
| The importer restores a snapshot number into an emptied field | With no own row, the working value stays empty. The importer does not fall back to the snapshot, including a false zero |
| The importer overwrites a correction | The importer applies published own-row values; unit and e2e tests of AC-007.1 |
| An operator's own-row value is overwritten | The migration and the importer skip a field confirmed from the food's own row; tested |
| A confirmed closest-row copy stays | A closest-row copy is cleared even when an operator confirmed it |
