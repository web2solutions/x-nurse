# Spec 044: Complete source rows, product-export confrontation, and later fill

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-28
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [039](../039-lake-gap-crawlers/spec.md); [042](../042-lake-gi-source-quality/spec.md); [034](../034-catalog-data-lake/spec.md); [023](../023-controle-de-danos/spec.md) FR-003; [008](../008-nutrition/spec.md); [015](../015-food-catalog-corrections/spec.md); [017](../017-keto-foods/spec.md); [decision 0053](../../decisions/0053-catalog-data-lake.md); [decision 0072](../../decisions/0072-lake-gi-source-class.md); [decision 0074](../../decisions/0074-lake-complete-source-rows.md); Linear XNU-508; later product work XNU-509 to XNU-519

> Owner request of 2026-12-27: read the three cited documents, learn the analyses they teach, keep reliable sources and data, and store more than the glycemic index. Complete published data must be stored because it will fill other gaps and confront current values in the product database. Other product areas receive Linear tasks for later. The owner then wrote to implement the plan. Spec 043 is the Mac menu. This spec is 044.

## 1. Problem

The glycemic-index crawl stored only a number. The accepted tables also publish portion, available carbohydrate, glycemic load, scientific name, household measure, and calories. Without those fields the lake cannot fill other catalog gaps and cannot confront the working values already exported from the product.

The catalog stores carbohydrate and calories per 100 g. One compiled table stores available carbohydrate of the recommended portion. The carbohydrate-counting table stores carbohydrate and calories of the household measure. Comparing those numbers without converting invents a conflict.

The product catalog must stay unchanged in this slice. Confrontation reads the lake export. Filling the product database is a later extractor that reads only approved evidence.

## 2. Goals

- Data search stores every published cell of each source row, matched or unmatched.
- A missing cell stays empty. A published zero stays zero.
- Each stored field is confronted with the loaded product export: gap, agreement, or conflict.
- A glycemic-index finding still comes only from a glucose-scale mean of the same food and the same preparation.
- The judge flags a class mismatch, a load mismatch, a bread scale, a carbohydrate-only row used as an index, a cultivar, and a conflict. The judge does not approve and does not reject.
- The console shows the stored row, the current export value, the confrontation, and the flag, in Portuguese, without dumping a compiled table.
- The product database is not written.

## 3. Non-goals

- Writing `foods.glycemic_index` or any other product working value.
- Implementing the later product screens of XNU-509 to XNU-519.
- Inventing a glycemic index from carbohydrate, glycemic load, a band, or a bread-scale conversion.
- Storing a derived per-100 g conversion as if the source had published it.
- Computing insulin, the 1800 rule, or hypoglycemia treatment.
- Creating a new glycemic cutoff. The finding band is analysis of the row. The public filter stays the WHO cutoff of 023.
- Replacing Atkins or ketogenic net carbohydrate (`total carbohydrate − fiber`, 017/FR-003) with the counting-manual formula.
- Solving a download wall of a later compiled-table appendix.
- Republishing a compiled table on the console.
- Opening the product database from the lake.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | Complete stored rows, confrontation with the export, pending findings |
| Catalog editor | Operator | See each published field, the current export value, and the confrontation |
| Gap crawler | Domain collector | Store complete rows and write pending findings per field |
| Finding judge | Flags a finding | New analysis flags; still no approval and no rejection |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: compiled glycemic-response row

1. Data search reads a compiled table row that names boiled potato, glucose-scale mean 81, portion 150 g, available carbohydrate 15.59, and glycemic load 12.66.
2. The lake stores the complete row.
3. A pending glycemic-index finding of 81 is written for the catalog potato of that preparation.
4. Sibling pending findings keep the portion, available carbohydrate, and glycemic load.
5. The export potato index stays 78 until a person approves a finding. This spec does not write that approval into the product.

### Scenario 2: carbohydrate-counting row

1. Data search reads a counting-table row: household measure, grams, carbohydrate, and calories.
2. The lake stores those cells. Carbohydrate 0 stays 0.
3. No glycemic-index finding is written from that row.

### Scenario 3: confrontation

1. The export field is empty and the source publishes a value. The confrontation is a gap-fill candidate and stays pending.
2. The export value and the source value agree. The confrontation is agreement.
3. The values differ. Both stay. The confrontation is a conflict.
4. An operator-confirmed value is not offered for replacement.

### Scenario 4: educational page

1. A page defines the index and the bands and names no food row.
2. Data search stores no catalog fact and writes no finding.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Data search stores every published cell of each source row in the immutable run. A missing cell or a `*` cell stays empty. A published zero stays zero. The raw page and the PDF bytes do not enter evidence. | Must |
| FR-002 | A compiled glycemic-response row stores identification, food name, preparation, cultivar when present, scientific name when present, volunteers, glucose-scale mean, index class, recommended portion grams, available carbohydrate of that portion, glycemic load, load class, and reference. | Must |
| FR-003 | A carbohydrate-counting row stores food name, household measure, grams or millilitres, carbohydrate grams, and calories. That row writes no glycemic-index finding. | Must |
| FR-004 | An educational page with no food row stores no catalog fact. A bread-scale page writes no glycemic-index finding and does not convert the number. | Must |
| FR-005 | Identity is the same food and the same preparation. A Portuguese catalog name matches the Portuguese row, including when the row writes commas between the name parts. A cultivar row stores the source name, writes a pending finding, and the judge flags `cultivar`. A numeric clone stays refused. An unmatched row stays stored and is not forced onto a catalog food. A brand matches only when the catalog names that product. | Must |
| FR-006 | A glycemic-index finding uses only the glucose-scale mean, from 0 to 100. Portion, available carbohydrate, glycemic load, volunteer count, and class letters are not the index. The finding band is ≤55 low, 56–69 medium, ≥70 high. A class letter that disagrees with the mean is flagged `class-mismatch`. The band does not create a new product cutoff. | Must |
| FR-007 | When the row publishes glycemic load and available carbohydrate, the load must equal index × available carbohydrate of the portion / 100 within 1. A disagreement is flagged `load-mismatch`. Glycemic load is not stored as the glycemic index. | Must |
| FR-008 | Confrontation reads the loaded export and writes gap, agreement, or conflict in the lake. Portion carbohydrate and per-100 g carbohydrate stay distinct fields. Portion calories and per-100 g calories stay distinct fields. A per-100 g conversion (`portion value × 100 / grams`) is derived, labeled derived, and used only in confrontation. The stored value stays the published cell. | Must |
| FR-009 | Each confronted field of a matched row writes a pending finding of that field. The judge only flags. A person approves or rejects. An operator-confirmed value is not offered for replacement. The 8-finding glycemic-index cap does not delete the stored complete row. | Must |
| FR-010 | The console lists stored rows and confrontations in separate tabs by kind (glycemic-response table, carbohydrate-counting table, confrontation) and by origin, pages at 50, searches, and filters. Columns match the kind. A row is identified by its locator. Named actions on a compiled row decide that row's pending sibling findings; they do not write the product. The finding page shows the published row fields, the current export value, the confrontation, the scale, the band, whether the load agrees, and the flag reason, in Portuguese. The console does not dump a compiled table. A public artifact has no host name. | Must |
| FR-011 | The product catalog does not change. The crawler does not write the product database. The lake does not open the product database. | Must |
| FR-012 | Continuous integration uses a local fixture, including a local table. It does not open the public network. | Must |
| FR-013 | A food whose working carbohydrate is below 1 g per 100 g receives no glycemic-index finding unless the source row names that food. A counting-table row with carbohydrate 0 is still stored and confronted. | Must |
| FR-014 | The judge still only flags. New flags are `class-mismatch`, `load-mismatch`, `cultivar`, `bread-scale`, `cho-only`, and `conflict`. | Must |

### Acceptance criteria

- **AC-001.1** — Given a compiled-table row with a `*` cell, when data search runs, then that cell is empty on the stored row and is not zero.
- **AC-001.2** — Given a finished data-search run, when evidence is read, then the raw page and the PDF bytes are absent.
- **AC-002.1** — Given the boiled-potato row with mean 81, portion 150, available carbohydrate 15.59, and load 12.66, when data search runs, then the stored row keeps those four published values.
- **AC-002.2** — Given that row also publishes a scientific name, when data search runs, then the stored row keeps that scientific name.
- **AC-003.1** — Given a counting-table row with carbohydrate 0, when data search runs, then the stored carbohydrate is 0 and no glycemic-index finding is written.
- **AC-003.2** — Given a counting-table row with a missing gram cell, when data search runs, then the stored grams stay empty.
- **AC-004.1** — Given an educational page with bands and no food row, when data search runs, then no catalog fact and no finding are stored.
- **AC-004.2** — Given a page that declares bread = 100, when data search runs, then no glycemic-index finding is written.
- **AC-005.1** — Given catalog food `Batata Inglesa` and row `Batata, inglesa, cozida`, when data search runs, then the row matches that food.
- **AC-005.2** — Given a cultivar row of the same food and preparation, when data search runs, then a pending finding keeps the source name and the judge flags `cultivar`.
- **AC-005.3** — Given a row that matches no catalog food, when data search runs, then the row is stored unmatched.
- **AC-006.1** — Given the boiled-potato row with mean 81 and class high, when data search runs, then the glycemic-index finding value is 81 and the band is high.
- **AC-006.2** — Given a row whose class letter is low and whose mean is 81, when the judge runs, then the finding is flagged `class-mismatch` and stays pending.
- **AC-007.1** — Given a row whose stated load does not equal index × available carbohydrate / 100 within 1, when the judge runs, then the finding is flagged `load-mismatch`.
- **AC-008.1** — Given portion carbohydrate 15.59 in 150 g and export carbohydrate per 100 g, when confrontation runs, then the derived per-100 g value is used only in the confrontation and the stored value stays 15.59.
- **AC-008.2** — Given an empty export scientific name and a published scientific name, when confrontation runs, then the result is a gap-fill candidate.
- **AC-008.3** — Given an export value that differs from the source value, when confrontation runs, then the result is a conflict and both values stay.
- **AC-008.4** — Given an operator-confirmed glycemic index, when confrontation runs, then replacement is not offered.
- **AC-009.1** — Given a matched compiled-table row, when data search runs, then sibling pending findings exist for the published non-index fields.
- **AC-009.2** — Given more than 8 glycemic-index rows of one food, when data search runs, then every complete row is still stored.
- **AC-010.1** — Given stored rows, when the editor opens the console list, then the page shows at most 50 rows and does not dump the compiled table.
- **AC-010.2** — Given a pending finding of a stored row, when the editor opens that finding, then the page shows the export value, the confrontation, the band, and the flag reason in Portuguese.
- **AC-011.1** — Given a finished data-search run, when the product export is read, then `foods.glycemic_index` is unchanged.
- **AC-012.1** — Given continuous integration, when the lake tests run, then they read a local fixture and do not open the public network.
- **AC-013.1** — Given round beef with working carbohydrate 0 and no row that names that food, when data search runs, then that food has no glycemic-index finding.
- **AC-014.1** — Given a cultivar finding, when the judge runs, then the flag reason is `cultivar` and the state stays `pending`.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Long lists stay usable | Console pages stored rows and confrontations at 50 |
| NFR-002 | Public artifacts stay neutral | Specs, tests, and run artifacts name source class, not a host |
| NFR-003 | Crawl stays inside the Mac budget | HTML 2 MiB; accepted table PDF 12 MiB; 2 threads |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Complete source row | Every published cell of one table row, stored in the lake |
| Confrontation | Comparison of a stored field with the loaded product export: gap, agreement, or conflict |
| Derived per-100 g value | `portion value × 100 / grams`, labeled derived, used only in confrontation |
| Gap-fill candidate | Export field empty and source field published; still pending |
| Glucose-scale mean | Glycemic index with glucose = 100 |

## 9. Health data and privacy

- **Data involved:** catalog food names, published table cells, and the loaded product export. No member record.
- **Who can see it:** the signed-in local console operator.
- **Retention and deletion:** immutable run directories on the owner Mac. Customer zone unread.

## 10. Edge cases and errors

- A `*` cell stays empty.
- A published carbohydrate 0 stays 0.
- A missing gram cell stays empty.
- An unmatched row stays stored.
- A confirmed value stays.
- A counting-table row writes no glycemic index.
- The counting-manual liquid-carbohydrate formula does not replace 017/FR-003.
- Insulin, the 1800 rule, and hypoglycemia treatment stay out of the lake.

## 11. Open questions

None. The owner chose cultivar pending + flag, complete-row storage, confrontation against the export, and later product fill.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created and approved by the owner's instruction to implement the plan | Cursor for Eduardo Almeida |
| 2026-12-27 | Done after live console proof: complete rows stored, confrontation shown, product export unchanged | Cursor for Eduardo Almeida |
| 2026-12-28 | Owner raised the accepted-table PDF cap from 8 MiB to 12 MiB so the counting manual can be fetched | Cursor for Eduardo Almeida |
| 2026-12-28 | Spec 046: Linhas splits by kind and origin; confrontation is a tab; actions decide sibling findings. FR-010 amended. | Cursor for Eduardo Almeida |
