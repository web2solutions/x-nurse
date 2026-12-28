# Spec 042: Glycemic-index source quality, row binding, and finished workers

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-27
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [039](../039-lake-gap-crawlers/spec.md); [023](../023-controle-de-danos/spec.md) FR-003; [034](../034-catalog-data-lake/spec.md); [041](../041-lake-translation-ingestor/spec.md); [decision 0053](../../decisions/0053-catalog-data-lake.md); [decision 0066](../../decisions/0066-lake-console-control-plane.md); [decision 0070](../../decisions/0070-lake-console-portuguese.md); [decision 0072](../../decisions/0072-lake-gi-source-class.md); Linear XNU-507

> Owner request of 2026-12-27: the glycemic-index findings from the current sources do not make sense. Chocolate cake, round beef, and potato received a similar index. A community encyclopedia is not a reliable source for that field. The crawler must judge source importance and refuse nonsense imports. Every community-encyclopedia glycemic index must be rejected. The owner then asked for a detailed plan with risks, limitations, and large-list handling on the console. The owner then reported stale processes. The owner then wrote "termine seu trabalho". Spec 039 is Done. Spec 040 is already used on other worktrees. Spec 041 is translation. This spec is 042.

## 1. Problem

The live glycemic-index crawl stored pending findings whose number, span, and locator were the same for chocolate cake, round beef, and potato. The catalog already holds a published-table index of 78 for the potato. Round beef has working carbohydrate 0. The crawler copied a nearby number from a community-encyclopedia overview, copied the catalog name onto the finding as the source food, and ranked the page as a table because the page contained the word `table`.

The source list then held hundreds of community-encyclopedia URLs. Data search read the same overview for every food. A short fixture test did not catch the long overview page.

Workers of finished jobs stayed alive after the console stopped. The console snapshot sent every finding, gap, and source on each websocket tick. A later compiled table with thousands of rows would make the console unusable even after the crawler became correct.

## 2. Goals

- A community encyclopedia does not write a glycemic-index finding.
- The crawler ranks a source by the class of that source, not by a word on the page.
- A glycemic-index finding comes from a row that names the same food. The source food is the name on that row.
- The crawler refuses a reused span, a bread scale, a generic key, and a low-carbohydrate food that the source row does not name.
- An accepted compiled table may be read as HTML and as a PDF of that table.
- A person can reject every pending community-encyclopedia glycemic-index finding in one confirmed action. The person does not approve those findings.
- The console pages long lists, groups findings by food, and does not dump a compiled table.
- A worker of a finished job exits. The console, on start, ends a worker whose job is already finished.

## 3. Non-goals

- Writing `foods.glycemic_index` or any other product working value.
- Approving any current community-encyclopedia finding.
- Converting a bread-scale number onto the glucose scale.
- Using a third-party PDF mirror or a commercial glycemic-index database.
- Using a later compiled-table edition while the official archive refuses the fetch.
- Batch approval.
- Changing the translation ingestor of 041, except that crawl-gap keys stay unique.
- A hosted lake service.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | Trustworthy pending findings, a console that stays usable, no leftover workers |
| Catalog editor | Operator | See source class, row identity, and reject community-encyclopedia indices together |
| Gap crawler | Domain collector | Write only row-bound findings from accepted sources |
| Finding judge | Flags a finding | New nonsense flags; still no approval and no rejection |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: compiled table row

1. The owner starts data search after the source list holds accepted table sources.
2. The crawler reads a compiled-table row `Potato, boiled` with glucose-scale index 78.
3. The pending finding for the catalog potato has value 78, the span of that row, and the source food of that row.
4. The catalog index stays 78. The product database is unchanged.

### Scenario 2: community-encyclopedia overview

1. A community-encyclopedia overview contains the sentence `chocolate cake (GI 38)`.
2. Data search writes no glycemic-index finding from that page for chocolate cake, round beef, or potato.
3. The judge flags any older pending finding from that host as community encyclopedia. The finding stays pending until the person rejects it.

### Scenario 3: low-carbohydrate meat

1. Round beef has working carbohydrate 0 and no source row that names that food.
2. Data search writes no glycemic-index finding and records a gap.

### Scenario 4: reject community-encyclopedia indices

1. The editor opens the console and chooses the named action that rejects community-encyclopedia indices.
2. The dialog says how many pending findings will be rejected.
3. After confirmation, those findings are `rejected` with the fixed Portuguese reason. Nothing is approved.

### Scenario 5: finished worker

1. A crawl job is `done` and its worker process is still alive.
2. The console starts.
3. That worker process is gone. The job stays `done`.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A community encyclopedia does not write a glycemic-index finding. An overview page that contains a nearby index does not create a finding for a food that the page does not name on a source row. | Must |
| FR-002 | Glycemic-index seeds and the lake source list do not keep a community-encyclopedia URL. Data search refuses to start while the source list still holds a refused host. | Must |
| FR-003 | Rank comes from the class of the host and the document. A community page that contains the word `table` stays `community`. A compiled-table document is `table`. Precedence stays 023/FR-003: published table, then study, then community. | Must |
| FR-004 | A glycemic-index number comes from a row that names the same food and, when the row declares a preparation, that preparation. The source food is the name on the row. The mean glucose-scale index is used. The standard error, subject count, glycemic load, and portion size are not the index. A value outside 0 to 100 is refused. A summary row whose food name is followed by that mean is the row of that food. The mean is not a clone number. A compiled-table name of the same catalog food matches that food: full-fat milk is whole milk, skim milk is skim milk, and whole wheat or whole meal bread is whole wheat bread. | Must |
| FR-005 | One locator, span, and value do not feed two foods whose source rows are not the same food. Both findings are refused. The run records a reused-span gap. | Must |
| FR-006 | A page that declares a bread scale does not write a glycemic-index finding. The crawler does not convert that number. | Must |
| FR-007 | A food whose working carbohydrate is below 1 g per 100 g receives no glycemic-index finding unless the source row names that food. Missing carbohydrate does not invent a carbohydrate value; the row name is still required. | Must |
| FR-008 | An accepted compiled-table PDF is read. An unreadable PDF, a PDF above the fetch cap, or a robots refusal records a gap and writes no finding. | Must |
| FR-009 | A signed-in owner or catalog editor rejects every glycemic-index finding whose locator is a community encyclopedia and whose state is not already `rejected`, in one confirmed console action, with a fixed Portuguese reason. That includes a leftover `approved` finding of that origin. The action does not approve any finding. Approval of a community-encyclopedia locator is refused. Evidence is rebuilt and lists none of those findings. | Must |
| FR-010 | The judge still only flags. A pending community-encyclopedia finding receives flag `flagged` and reason `encyclopedia` and stays `pending` until a person decides. New nonsense flags are `reused-span`, `wrong-row`, `bread-scale`, `low-carb`, and `generic-key`. `accept-candidate` is recorded only when the row, the scale, the class rank, and the span close. | Must |
| FR-011 | The product catalog does not change. The crawler does not write the product database. | Must |
| FR-012 | Continuous integration uses a local fixture, including a local PDF. It does not open the public network. | Must |
| FR-013 | The longest matching key wins. A sweet-potato row does not write a finding for the catalog potato. A chocolate row does not write a finding for chocolate cake. The catalog English name matches its own row even when that name is shorter than 6 letters. A short generic English key that is not that catalog name does not match alone. A meat category does not match by English name alone. | Must |
| FR-014 | One food writes at most 8 findings per run, one per distinct source, preparation, and value. Extra rows of the same table are not findings. The food or the gap records the extra-row count. | Must |
| FR-015 | The console does not dump a compiled table. Finding, gap, source, and one-food finding lists page at 50, search, and filter. When a list is longer than 50, the snapshot and the websocket carry counts and the requested page, not the whole list. | Must |
| FR-016 | The finding list groups by food. One group row shows the food, the finding count, the highest rank, and the state. Opening the group shows that food's findings, paged. | Must |
| FR-017 | The community-encyclopedia rejection shows the count that will be rejected, asks for confirmation, and does not list one button per finding. Removing community-encyclopedia sources shows the URL count that will be removed. | Must |
| FR-018 | A worker of a finished job does not stay alive. On start, the console marks a `starting` or `running` job whose process is already dead, and ends a worker whose job is already `done`, `failed`, or `stopped`. The jobs screen shows an orphan worker in Portuguese. A finished worker exits even when the console stream does not close. | Must |
| FR-019 | A crawl gap uses a unique key of run, food, field, and reason. Two runs with the same robots gap for the same food do not produce a duplicate list key. | Must |

### Acceptance criteria

- **AC-001.1** — Given a community-encyclopedia overview that contains `chocolate cake (GI 38)`, when data search runs for chocolate cake, round beef, and potato, then no finding of value 38 is stored for round beef or potato, and chocolate cake stores 38 only when a source row names chocolate cake.
- **AC-002.1** — Given a lake whose source list holds community-encyclopedia URLs, when the operator removes community-encyclopedia sources, then the list holds no URL of that host class.
- **AC-002.2** — Given a source list that still holds a refused host, when the operator starts data search, then the console refuses and no crawl worker starts.
- **AC-003.1** — Given a community page that contains the word `table`, when data search writes a finding from an accepted non-encyclopedia community source, then the rank is `community`.
- **AC-003.2** — Given a compiled-table HTML row, when data search writes a finding, then the rank is `table`.
- **AC-004.1** — Given HTML with `Potato, boiled` and `78 ± 4`, when data search runs for the catalog potato, then the finding value is 78, the span is that row, and the source food is the row name.
- **AC-004.2** — Given a summary row `Chickpeas` with mean `28 ± 9`, when data search runs for catalog chickpeas, then the finding value is 28.
- **AC-004.3** — Given a summary row `Apple, raw` with mean `36 ± 2`, when data search runs for catalog apple, then the finding value is 36.
- **AC-004.4** — Given a summary row `Milk, full fat` with mean `39 ± 3`, when data search runs for catalog whole milk, then the finding value is 39. A skim-milk catalog food does not take that row.
- **AC-004.5** — Given a summary row `Whole wheat/whole meal bread` with mean `74 ± 2`, when data search runs for catalog whole wheat bread, then the finding value is 74.
- **AC-004.6** — Given a row `Potato-1 (Nishiyutaka)` with mean 64 and no country column, when data search runs for the catalog potato, then that row writes no finding.
- **AC-005.1** — Given an overview fixture that would previously give chocolate cake, round beef, and potato the same span, when data search runs, then those three foods do not share one span.
- **AC-006.1** — Given a table that declares white bread = 100 and potato 80, when data search runs, then no finding is stored from that table.
- **AC-007.1** — Given round beef with working carbohydrate 0 and an overview that does not name that food on a row, when data search runs, then that food has no glycemic-index finding and a gap is recorded.
- **AC-008.1** — Given a local PDF fixture with one potato row, when data search runs, then the finding stores the value of that row.
- **AC-009.1** — Given pending community-encyclopedia glycemic-index findings, when the editor confirms the named reject action on the console, then those findings are `rejected` and evidence does not list them.
- **AC-009.3** — Given a community-encyclopedia glycemic-index finding that is already `approved`, when the editor confirms the named reject action, then that finding is `rejected` and evidence does not list it.
- **AC-009.2** — Given a pending community-encyclopedia finding, when the editor tries to approve it, then the console refuses and the finding stays pending.
- **AC-010.1** — Given an older pending community-encyclopedia finding, when the judge runs, then the flag is `flagged`, the reason is `encyclopedia`, and the state stays `pending`.
- **AC-011.1** — Given a catalog potato whose export index is 78, when data search and the console run, then the export index stays 78 and the product database is not written.
- **AC-012.1** — Given the lake-console Playwright suite, when it runs, then crawl and PDF reads use the local fixture and do not open the public network.
- **AC-013.1** — Given a `Sweet potato, boiled` row, when data search runs for the catalog potato, then that row writes no finding for the catalog potato.
- **AC-013.2** — Given a `Chocolate` row of value 40, when data search runs for chocolate cake, then that row writes no finding for chocolate cake.
- **AC-014.1** — Given a fixture with 20 potato rows, when data search runs, then that food has at most 8 findings and the extra-row count is visible.
- **AC-015.1** — Given 51 findings, when the editor opens the findings list, then 50 rows are shown, the total is shown, and the next page is available.
- **AC-015.2** — Given a food with 51 findings, when the editor opens that food, then those findings page at 50.
- **AC-016.1** — Given three findings of the same food, when the editor opens the findings list, then one group row shows that food with count 3.
- **AC-017.1** — Given pending community-encyclopedia findings, when the editor opens the reject action, then the dialog says how many findings will be rejected.
- **AC-018.1** — Given a `done` job whose worker is still alive, when the console starts, then that worker process is gone and the job stays `done`.
- **AC-018.2** — Given a Playwright lake-console run, when the suite ends, then the worker process group is gone, not only the console process.
- **AC-019.1** — Given two crawl runs that each record a robots gap for the same food, when the editor opens the gap list, then the two rows have distinct keys.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The crawl process stays within 2 threads and 384 MiB. A compiled-table document is read once per run and reused. | Process budget test and crawl cache |
| NFR-002 | Console text is Portuguese. New write actions ask for confirmation and a CSRF token. | Playwright |
| NFR-003 | A public artifact of a run has no host name of a refused or accepted source. | Name-guard and public-artifact test |
| NFR-004 | The snapshot does not grow without a bound as the source table grows. | Snapshot size with more than 50 findings |
| NFR-005 | HTML fetch stays at 2 MiB. An accepted table or study PDF may be fetched up to 12 MiB. | Fetch-cap tests |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Source class | `table`, `study`, `community`, or `refuse`, taken from the private host register |
| Source row | One table or study line that names a food, optionally a preparation, and a glucose-scale index |
| Community encyclopedia | A community reference work edited by the public, in any language |
| Bread scale | A table whose reference food is white bread = 100 |
| Reused span | The same locator, span, and value attached to two foods whose source rows are not the same food |
| Extra rows | Source rows of one food beyond the 8-finding cap of one run |
| Orphan worker | A lake worker process whose job is already finished, or whose console is gone after that finish |

## 9. Health data and privacy

- **Data involved:** catalog food names, glycemic-index findings, and source URLs on the local lake. No customer record.
- **Who can see it:** the signed-in owner or catalog editor on the local console.
- **Retention and deletion:** lake run directories stay immutable. A rejected finding stays in its run and does not become evidence. The customer zone is not read.

## 10. Edge cases and errors

- A catalog food with no preparation may take the common summary row of that food. A cultivar, brand, country, or clone row is refused unless the catalog names that cut.
- Two rows of the same food and different preparations become two pending findings. This spec does not choose a winner.
- Two tables that disagree become two pending findings. 023 decides later.
- A glucose reference row of 103 is refused because it is outside 0 to 100.
- An unreadable PDF row records `unreadable-row` and writes no number.
- A worker may outlive the console while its job is still running. After the job is terminal, the worker exits.
- The live console secret is not filled by an agent.

## 11. Open questions

None. Defaults in the plan close the remaining choices.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created from the owner's GI source-quality request, the detailed mitigation plan, the stale-worker report, and "termine seu trabalho". Status Approved. | Cursor for Eduardo Almeida |
| 2026-12-27 | Live console proof after recrawl. Snapshot counts stay full after the 50-row cap. Status Done. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner asked to remove every glycemic index extracted from the community encyclopedia. FR-009 now also rejects a leftover approved finding of that origin. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner reported no new data after source search and data search. FR-004 and FR-013 now keep a summary-table row whose name is followed by the mean, keep the catalog English name, and match the compiled-table name of the same food. | Cursor for Eduardo Almeida |
| 2026-12-28 | Owner raised the accepted-table PDF cap from 8 MiB to 12 MiB (NFR-005). | Cursor for Eduardo Almeida |
