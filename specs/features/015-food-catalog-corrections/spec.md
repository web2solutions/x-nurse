# Spec 015: Food catalog corrections

- **Status:** Approved
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-17
- **Last updated:** 2026-12-17
- **Related:** 008 (nutrition), 014 (nutrition follow-up), Linear XNU-187

## 1. Problem

The shared food catalog came from one snapshot file (008/FR-011). While building spec 014, these defects were found in it:

- Vitamin A mixes units. Some foods carry international units where the catalog means micrograms of retinol activity equivalents (µg RAE): lettuce has 7405, beef liver 16000. Others carry a value far from any published one.
- Pork and chicken liver have folate 0.5 µg and copper 0.1 mg, far below the published values.
- 43 foods have calcium, phosphorus, potassium, and sodium all at zero. For an oil that is true; for cheese, bread, or lamb it is a missing value written as zero.
- No food has fiber, so the diet quality screen cannot show it.
- Most foods have no household measure, so the member can only weigh them.

Spec 014 hides these defects on the screens. This spec removes their cause, so members see published numbers and can log more foods by household measures.

## 2. Goals

- Every corrected value comes from a published table, and the catalog says which table, which row, and whether the row is the same food or the closest one.
- No corrected value is left without data: a food with no row of its own takes the closest published row, and the catalog says so.
- Fiber is part of the catalog, for every food.
- More foods can be logged by household measures.

## 3. Non-goals

- Re-checking every value of the 233 foods. Only the defects listed in section 1 are corrected.
- Barcode or outside product databases.
- A new source for collagen. Collagen stays out of every screen (014/FR-008).

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member | Logs meals | Published nutrients and household measures |
| Catalog editor | Operator who maintains foods | To see the source of each corrected value and to change it |

## 5. User scenarios

### Scenario 1: lettuce in the day

1. The member logs 100 g of lettuce.
2. The vitamin A of the day grows by 370 µg, not 7405.

### Scenario 2: a cheese without minerals

1. The member opens queijo coalho.
2. Its calcium, phosphorus, potassium, and sodium come from the closest published cheese, and the catalog editor sees which row it was.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Vitamin A must be the published µg RAE value for every food whose own published row differs from the catalog by more than three times and more than 20 µg (26 foods). | Must |
| FR-002 | Folate and copper of pork and chicken liver must be the published values. | Must |
| FR-003 | Each of the 43 foods with all four minerals at zero must take the four published values. A food with no row of its own takes the closest published row; no mineral stays without data. A published zero stays zero. | Must |
| FR-004 | Fiber must be a catalog nutrient, in grams per 100 g, with a published value for every food. When the food's row does not publish fiber, the closest row that does is used. | Must |
| FR-005 | Household measures from the published table must be added to each food that has no IBGE measure and whose published row is the same food, with the portion text of the table. Ounces, pounds, packages, and yields are not household measures and are left out. | Must |
| FR-006 | Each corrected value and each added measure must record its source (table, edition, and row identifier) and whether the row is the same food or the closest one. The catalog editor must show it. | Must |
| FR-007 | A later snapshot import must not overwrite a corrected value, and must give a new food its corrected values. A value an operator confirmed still wins (008/FR-011). | Must |

### Acceptance criteria

- **AC-001.1** — Given 100 g of lettuce logged, when the member opens the day, then the vitamin A of the entry is 370 µg, not 7405.
- **AC-002.1** — Given chicken liver, when the member opens its sheet, then folate is 588 µg and copper is 0.492 mg.
- **AC-003.1** — Given queijo coalho, when the member opens its sheet, then calcium, phosphorus, potassium, and sodium show the published values, none of them zero.
- **AC-004.1** — Given a food with fiber logged, when the member opens the diet quality screen, then the fiber line counts it.
- **AC-005.1** — Given a food that gained a measure, when the member logs it, then the measure is offered with its grams.
- **AC-006.1** — Given a corrected value, when the catalog editor opens the food's provenance, then the value shows its table, row, and whether the row is the closest one.
- **AC-007.1** — Given the snapshot is imported again, when it ends, then every corrected value is unchanged, and a value an operator confirmed is kept.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | No outside call at run time. The corrections ship in the repository as one data file and apply through a migration and the import. | Test of the module graph, as in 008 |
| NFR-002 | The correction can be undone. | Migration undo test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Published table | USDA FoodData Central, SR Legacy (April 2018, public domain) for the corrected nutrients and the added measures; IBGE, Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil (2011), for the measures that spec 014 added |
| Same row | The table row that describes the same food in the same state (raw or cooked), chosen by hand |
| Closest row | The table row chosen by hand when the table has no row for the food, with the reason written next to it (for example, "no coalho row; white fresh cheese") |
| Correction file | `packages/adapters/data/food-corrections.json`: for each food, its row, the corrected values, and the added measures |

## 9. Health data and privacy

Not applicable. The catalog is shared reference data with no personal data.

## 10. Edge cases and errors

- A food with no row of its own (pão de queijo, queijo coalho, cuscuz, doce de leite) takes the closest row, marked as closest. Its measures are not taken from that row, because the portion of another food would mislead.
- A food whose row does not publish fiber (shrimp, queijo coalho) takes fiber from the closest row that does, marked as closest.
- A published zero (oils, tea, coffee) is stored as zero with its source; it is a value, not a missing one.
- Diary entries already saved keep their snapshot (008/AC-003.1). Only new entries use the corrected values.
- A value an operator already confirmed is not replaced, by the migration or by a later import.
- A measure label that already exists for the food is not added twice.

## 11. Decisions taken by default

- **Source of nutrients:** USDA SR Legacy, because it is public domain and covers fiber, vitamin A in µg RAE, and minerals. TACO is not used, because its license for reuse is not stated.
- **No row of its own:** the closest published row, chosen by hand and marked as closest, so no corrected value stays without data. The owner asked on 2026-12-17 that nothing be left without data.
- **Measures:** USDA portions are used only for foods with no IBGE measure and a same row; ounces, pounds, packages, and yields are left out.
- **Collagen:** stays hidden; no table publishes it per food.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-17 | Created from XNU-187 | Eduardo Almeida |
| 2026-12-17 | Approved by the owner, with no value left without data: the closest published row replaces a missing value | Eduardo Almeida |
