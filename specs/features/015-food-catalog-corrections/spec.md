# Spec 015: Food catalog corrections

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-17
- **Last updated:** 2026-12-25
- **Related:** 008 (nutrition), 014 (nutrition follow-up), 017 (ketogenic foods), Linear XNU-187, Linear XNU-348

> Amendment 2026-12-25 (XNU-348). A closest-row value is no longer the working value.
> The catalog looks up the food's own row in another published table. With no own row,
> the field stays empty. A value is not copied from another food: chicken is not copied
> onto alligator. The owner approved this amendment on 2026-12-25. Implementation and acceptance are tracked under XNU-358.

## 1. Problem

The shared food catalog came from one snapshot file (008/FR-011). While building spec 014, these defects were found in it:

- Vitamin A mixes units. Some foods carry international units where the catalog means micrograms of retinol activity equivalents (µg RAE): lettuce has 7405, beef liver 16000. Others carry a value far from any published one.
- Pork and chicken liver have folate 0.5 µg and copper 0.1 mg, far below the published values.
- 43 foods have calcium, phosphorus, potassium, and sodium all at zero. For an oil that is true; for cheese, bread, or lamb it is a missing value written as zero.
- No food has fiber, so the diet quality screen cannot show it.
- Most foods have no household measure, so the member can only weigh them.

Spec 014 hides these defects on the screens. This spec removes their cause, so members see published numbers and can log more foods by household measures.

## 2. Goals

- Every corrected value comes from a published table, and the catalog says which table and which row. The row is the food's own row.
- A food with no own row in the first published table is looked up in another published table. With no own row, the field stays empty. A closest-row value is not the working value.
- Fiber is a catalog nutrient. The value comes from the food's own published row. With no own row that publishes fiber, the field stays empty.
- More foods can be logged by household measures.

## 3. Non-goals

- Re-checking every value of the 233 foods. Only the defects listed in section 1 are corrected.
- Copying a nutrient from a different food, including a closest published row. Chicken is not copied onto alligator.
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
2. If a published table has that food's own row, its calcium, phosphorus, potassium, and sodium come from that row, and the catalog editor sees which row it was.
3. If no published table has that food's own row, those minerals stay empty. A value from another cheese is not copied.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Vitamin A must be the published µg RAE value for every food whose own published row differs from the catalog by more than three times and more than 20 µg (26 foods). | Must |
| FR-002 | Folate and copper of pork and chicken liver must be the published values. | Must |
| FR-003 | Each of the 43 foods with all four minerals at zero must take the four published values from that food's own row. When the first published table has no own row, the catalog looks up that food's own row in another published table. With no own row, the field stays empty. A closest-row value is not the working value. A published zero stays zero. | Must |
| FR-004 | Fiber must be a catalog nutrient, in grams per 100 g. The value comes from the food's own published row. When that row does not publish fiber, the catalog looks up the food's own row in another published table. With no own row that publishes fiber, the field stays empty. A closest-row fiber value is not the working value. | Must |
| FR-005 | Household measures from the published table must be added to each food that has no IBGE measure and whose published row is the same food, with the portion text of the table. Ounces, pounds, packages, and yields are not household measures and are left out. | Must |
| FR-006 | Each corrected value and each added measure must record its source (table, edition, and row identifier) of the food's own row. The catalog editor must show it. A closest-row mark is not a working-value source. | Must |
| FR-007 | A later snapshot import must not overwrite a corrected value, and must give a new food its corrected values. A value an operator confirmed from the food's own row still wins (008/FR-011). A closest-row copy is cleared even when an operator confirmed it, because it is a value copied from another food. With no own row, a later import leaves the emptied field empty and does not restore the snapshot number. | Must |

### Acceptance criteria

- **AC-001.1** — Given 100 g of lettuce logged, when the member opens the day, then the vitamin A of the entry is 370 µg, not 7405.
- **AC-002.1** — Given chicken liver, when the member opens its sheet, then folate is 588 µg and copper is 0.492 mg.
- **AC-003.1** — Given queijo coalho and a published table that has that food's own row, when the member opens its sheet, then calcium, phosphorus, potassium, and sodium show the published values of that own row, none of them a copied value from another cheese. Given no own row in any accepted published table, when the member opens its sheet, then those minerals stay empty.
- **AC-004.1** — Given a food with fiber logged, when the member opens the diet quality screen, then the fiber line counts it.
- **AC-004.2** — Given a food whose own row does not publish fiber and no other accepted published table publishes that food's own fiber, when the member opens the diet quality screen, then the fiber line does not invent a number and the empty field stays empty.
- **AC-005.1** — Given a food that gained a measure, when the member logs it, then the measure is offered with its grams.
- **AC-006.1** — Given a corrected value, when the catalog editor opens the food's provenance, then the value shows its table and the food's own row. A closest-row mark is absent as a working-value source.
- **AC-003.2** — Given alligator with no own published row, when the catalog is corrected, then chicken values are not copied onto alligator, and the field stays empty.
- **AC-007.1** — Given the snapshot is imported again, when it ends, then every corrected value is unchanged, and a value an operator confirmed from the food's own row is kept. A closest-row copy that an operator confirmed is cleared. A field left empty because no own row exists stays empty and does not take the snapshot number.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | No outside call at run time. The corrections ship in the repository as one data file and apply through a migration and the import. | Test of the module graph, as in 008 |
| NFR-002 | The correction can be undone. | Migration undo test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Published table | USDA FoodData Central, SR Legacy (April 2018, public domain) for the corrected nutrients and the added measures; IBGE, Tabela de Medidas Referidas para os Alimentos Consumidos no Brasil (2011), for the measures that spec 014 added. When that table has no own row, another published composition table that declares the same food and the same preparation, and whose reuse the catalog may store |
| Same row | The table row that describes the same food in the same state (raw or cooked), chosen by hand |
| Closest row | A row of a different food. It is no longer a working value. The catalog looks up the food's own row in another published table. With no own row, the field stays empty |
| Correction file | `packages/adapters/data/food-corrections.json`: for each food, its row, the corrected values, and the added measures |

## 9. Health data and privacy

Not applicable. The catalog is shared reference data with no personal data.

## 10. Edge cases and errors

- A food with no row of its own in the first published table (pão de queijo, queijo coalho, cuscuz, doce de leite) is looked up in another published table. With no own row, the field stays empty. Measures are not taken from another food, because the portion of another food would mislead.
- A food whose row does not publish fiber (shrimp, queijo coalho) is looked up in another published table for that food's own fiber. With no own row that publishes fiber, the field stays empty. Fiber is not copied from another food.
- Alligator does not take chicken values. A closest-row copy is cleared.
- A published zero (oils, tea, coffee) is stored as zero with its source; it is a value, not a missing one.
- Diary entries already saved keep their snapshot (008/AC-003.1). Only new entries use the corrected values.
- A value an operator confirmed from the food's own row is not replaced, by the migration or by a later import. A closest-row copy is cleared even when an operator confirmed it.
- A later import does not restore the snapshot number into a field that stays empty because no own row exists. An already-migrated database receives a later migration that clears stored closest-row working values.
- A measure label that already exists for the food is not added twice.

## 11. Decisions taken by default

- **Source of nutrients:** USDA SR Legacy, because it is public domain and covers fiber, vitamin A in µg RAE, and minerals. TACO is not used, because its license for reuse is not stated.
- **No row of its own:** look up the food's own row in another published table. With no own row, the field stays empty. A closest-row value is no longer the working value. This reverses the 2026-12-17 default that nothing be left without data. The owner asked on 2026-12-25 that a copied value from another food is no longer allowed.
- **Measures:** USDA portions are used only for foods with no IBGE measure and a same row; ounces, pounds, packages, and yields are left out.
- **Collagen:** stays hidden; no table publishes it per food.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-17 | Created from XNU-187 | Eduardo Almeida |
| 2026-12-17 | Approved by the owner, with no value left without data: the closest published row replaces a missing value | Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-348): a closest-row value is no longer the working value. Look up the food's own row in another published table. With no own row, the field stays empty. Chicken is not copied onto alligator. Status In Review until the owner approves. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 315: the fiber goal matches FR-004. Empty fiber stays empty on the diet-quality screen. A confirmed closest-row copy is cleared. A later import does not restore the snapshot into an emptied field. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Re-review of pull request 315: T-006 stays checked only for the 2026-12-17 re-import proof. The new AC-007.1 rules stay on T-007. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | The owner approved the 2026-12-25 amendment. Status stays Done. Amendment Approved. Product implementation has not started. | Cursor for Eduardo Almeida |
| 2026-12-25 | Independent review of pull request 315: the landed Done delivery stays. The 2026-12-25 amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | XNU-358 implements the approved amendment. Preserve earlier deliveries and require new acceptance evidence before closure. | Codex |
