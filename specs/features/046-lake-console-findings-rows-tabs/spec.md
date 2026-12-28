# Spec 046: Lake console findings and rows by tab, source, and named actions

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-28
- **Last updated:** 2026-12-28
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [039](../039-lake-gap-crawlers/spec.md) FR-005, FR-020, FR-031, FR-032, NFR-006; [041](../041-lake-translation-ingestor/spec.md) FR-008; [044](../044-lake-complete-source-rows/spec.md) FR-010; [045](../045-lake-console-owner-mac-session/spec.md); [decision 0070](../../decisions/0070-lake-console-portuguese.md); [decision 0076](../../decisions/0076-lake-console-tabs-and-row-actions.md); Linear [XNU-521](https://linear.app/jumentix/issue/XNU-521)

> Owner on 2026-12-28: the findings list is mixed; it must be divided into tabs; there must be a findings list per source; English findings and food findings are distinct. The owner named the translation tab **Tradução** and asked for Alimentos sub-tabs per source with pending counts. The owner then required a named action button on each grid row, multi-select, and bulk actions. The owner then wrote that the Linhas page must go through the same process. The owner then instructed implementation of the plan.

## 1. Problem

Findings mix two jobs on one list: public-source food fields and catalog translation. The family filter labels every non-translation finding “glycemic index”, so scientific name, portion, and carbohydrate look like an index. Grouping by food hides sibling fields. The panel pending table and previous/next walk that mixed queue.

Stored rows mix glycemic-response tables with carbohydrate-counting tables in one grid, dump CHO into the GI column, and stack confrontation underneath. Rows have no stable identity, no source split, and no named actions.

The owner cannot decide one job at a time.

## 2. Goals

- Findings open on Alimentos. Tradução is a second primary tab. Food findings of one origin are one list. Translation findings of one catalog family are one list.
- Each finding row is one field. Named Aprovar and Rejeitar sit on that row. Multi-select applies the same action to a bounded set.
- Linhas open on Tabela GI. Tabela CHO and Confronto are primary tabs. Each has one list per origin, typed columns, a locator identity, named actions, and the same multi-select.
- Approving a compiled row decides that row’s pending sibling findings. It does not write the product database.
- The panel no longer dumps a mixed pending table.

## 3. Non-goals

- Writing the product database.
- Merging Findings and Linhas into one screen.
- A second findings page.
- Approving values from chat.
- A new crawler, a Qwen change, or the Mac menu.
- XNU-509 through XNU-519.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | The only person who uses this Mac | Separate jobs, one source at a time, named row and bulk actions |
| Catalog editor | Named operator of 039 | The same screens on this Mac |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: decide food findings of one source

1. The owner opens Achados.
2. Alimentos is selected. Translation rows are not on that list.
3. The owner opens the origin with pending findings.
4. One food with three published fields is three rows. The field column names the field.
5. The owner approves one row from the list, confirms, and the row leaves pending.

### Scenario 2: decide translation

1. The owner opens Tradução.
2. No crawl URL and no glycemic index appear as an index.
3. The owner rejects a proposal with a reason from the list.

### Scenario 3: bulk

1. The owner selects two pending findings of the open source.
2. The owner chooses Aprovar seleccionados and confirms N.
3. Both that can be approved are approved. An out-of-range index is refused in the same response and stays pending.

### Scenario 4: compiled GI row

1. The owner opens Linhas. Tabela GI is selected. CHO rows are not on that list.
2. Columns are GI fields. Carbohydrate of a counting table is not in the GI column.
3. The owner approves the pending sibling findings of one row, confirms N, and those findings are decided.

### Scenario 5: CHO and confrontation

1. The owner opens Tabela CHO. GI columns are absent.
2. The owner opens Confronto. It is not stacked under the GI table. The food name is shown, not only the food id.

### Scenario 6: panel and reload

1. The panel shows named open buttons with counts, not a mixed pending table.
2. The owner reloads `/findings/alimentos/:key` or `/linhas/gi/:key` and the same tab returns. Entrar does not appear.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Achados has two primary tabs: Alimentos and Tradução. The default is Alimentos. A food finding never appears on Tradução. A translation finding never appears on Alimentos. | Must |
| FR-002 | Alimentos has one sub-tab per origin. The visible label is the host. The route uses an opaque key, not the hostname. An origin with zero pending findings still has a sub-tab. Default origin is the one with most pending findings; a tie is the visible name. | Must |
| FR-003 | Tradução has one sub-tab per catalog family that already has translation findings. Families not present in the lake are not invented. | Must |
| FR-004 | A findings row is one finding. The field column uses the Portuguese field name. It never labels scientific name, grams, carbohydrate, or load as glycemic index. | Must |
| FR-005 | Each pending finding row has named **Aprovar este achado** and **Rejeitar este achado**. Approve is hidden when the glycemic index is outside 0–100, the export already confirms that field, the origin is a refused encyclopedia, or the finding is already decided. Reject always asks for a reason and confirmation. The click does not leave the list. | Must |
| FR-006 | The owner can select the visible page (at most 50) and apply Aprovar seleccionados or Rejeitar seleccionados. Changing tab, origin, family, or filter clears the set. Changing page keeps ids still in the current filter. One confirm names N. One write decides each id with the same rules as a single decide. At most 50 ids per write. Mixed food and translation ids are refused. An empty reject reason is refused before the write. | Must |
| FR-007 | Linhas has three primary tabs: Tabela GI, Tabela CHO, and Confronto. The default is Tabela GI. A CHO row never appears on Tabela GI. A GI row never appears on Tabela CHO. Confrontation is not stacked under the GI table. | Must |
| FR-008 | Each Linhas tab has one sub-tab per origin, opaque key in the route, host as the visible label. GI columns are glycemic-response fields. CHO columns are household measure, carbohydrate, and calories. Confrontation columns name the food (source name when unmatched), the field, source value, export value, derived value, and result. | Must |
| FR-009 | A compiled row is identified by its locator. Named actions on that row decide its pending sibling findings: **Aprovar achados desta linha**, **Rejeitar achados desta linha**, and **Abrir achados desta linha**. The row itself has no decide state. Opening findings filters to that locator and origin. If resolving selected locators would exceed 50 findings, the console refuses before the write. | Must |
| FR-010 | A confrontation row of a pending field has the same named approve, reject, and open actions as a finding row. | Must |
| FR-011 | The panel replaces the mixed pending table with named open buttons and counts for food findings, translation findings, GI rows, and CHO rows. | Must |
| FR-012 | Previous and next pending on the finding page stay inside the same tab logic: same origin for food, same catalog family for translation. The food page lists that food’s findings, every field, every origin, with the same row actions, and does not list translation. | Must |
| FR-013 | Reloading a findings or rows tab URL restores that tab. The console does not show Entrar. Visible text stays Portuguese. Public artifacts have no host name. Writes still confirm. The product database is not written. | Must |

This spec amends 039/FR-031: the findings list is tabs and origin (or catalog family), not a family filter on a mixed list. It amends 039/FR-005 and NFR-006: the same decide rules apply from the list and from a bulk write. It amends 039/FR-032: previous and next stay in one tab logic. It amends 041/FR-008: translation findings are on Tradução, not beside food findings. It amends 044/FR-010: Linhas splits by kind and origin; confrontation is a tab; columns are typed; identity is the locator; actions decide sibling findings.

### Acceptance criteria

- **AC-001.1** — Given food and translation findings, when the owner opens Achados, then Alimentos is selected and no translation proposal is visible.
- **AC-001.2** — Given the same lake, when the owner opens Tradução, then no crawl URL and no glycemic-index value treated as an index are visible.
- **AC-002.1** — Given two origins with food findings, when the owner opens one origin sub-tab, then every visible row belongs to that origin.
- **AC-002.2** — Given one food with three published fields on one origin, when that origin is open, then the list shows three rows and the field column distinguishes glycemic index from scientific name.
- **AC-003.1** — Given translation findings of one catalog family, when Tradução is open on that family, then only that family is listed.
- **AC-004.1** — Given a scientific-name finding, when it appears on Alimentos, then the field column is the Portuguese scientific-name label, not glycemic index.
- **AC-005.1** — Given a pending in-range food finding, when the owner clicks Aprovar este achado on the list and confirms, then the finding is approved and the list stays open.
- **AC-005.2** — Given a pending glycemic index 138, when the list of that origin is open, then Aprovar este achado is not offered for that row.
- **AC-005.3** — Given a pending finding, when the owner clicks Rejeitar este achado with an empty reason, then the console refuses and the finding stays pending.
- **AC-006.1** — Given two pending in-range findings of the same origin, when the owner selects both, confirms Aprovar seleccionados, then both are approved and the selection bar disappears.
- **AC-006.2** — Given a reject bulk with an empty reason, when the owner confirms, then the write does not happen and the findings stay pending.
- **AC-006.3** — Given selected ids of both food and translation, when a bulk write is posted, then the server refuses and no finding changes.
- **AC-007.1** — Given GI and CHO stored rows, when the owner opens Linhas, then Tabela GI is selected and no CHO row and no CHO/calorie column appear.
- **AC-007.2** — Given the same lake, when the owner opens Tabela CHO, then no glycemic-index column and no GI row appear.
- **AC-008.1** — Given stored rows of two origins, when one origin sub-tab is open on Tabela GI, then every visible row belongs to that origin and each row has a locator.
- **AC-008.2** — Given a confrontation row, when Confronto is open, then the food name (or source food if unmatched) is shown, not only the food id, and confrontation is not listed under the GI table.
- **AC-009.1** — Given a GI row with two pending sibling findings, when the owner confirms Aprovar achados desta linha for N=2, then those two findings are approved.
- **AC-009.2** — Given two selected GI rows on Tabela GI, when the owner switches to Tabela CHO, then the selection is cleared.
- **AC-010.1** — Given a confrontation row whose field is pending, when the owner uses Aprovar este achado on that row and confirms, then that finding is approved.
- **AC-011.1** — Given pending food and translation findings, when the panel is open, then the mixed pending table is absent and named open buttons for those jobs are present.
- **AC-012.1** — Given a pending food finding and a pending translation finding, when previous or next is used on the food finding, then the other job is not opened.
- **AC-013.1** — Given an origin sub-tab URL, when the owner reloads, then the same tab is selected and Entrar is absent.
- **AC-013.2** — Given any approve or reject on these screens, when it succeeds, then the product export glycemic index is unchanged.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Lists page at 50. | Playwright shown-count |
| NFR-002 | Tabs use the shared kit: tablist, arrows, aria-selected. Checkboxes have a name. Bulk region has an accessible name. | Playwright roles |
| NFR-003 | Laboratório escuro. No new hex. No second kit. | Visual of existing tokens |
| NFR-004 | Loopback, CSRF, confirmation, owner-Mac session of 045. | Existing 039/045 tests |
| NFR-005 | Public artifacts have no host name. The route key is opaque. | URL and run files |
| NFR-006 | One bulk write in the console process. No 50 worker launches. | Go test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Finding | One pending or decided field of one record, with a cited value |
| Compiled row | One complete published table row, identified by locator |
| Sibling findings | Pending findings that share that locator |
| Origin | Public host of the source URL; labeled by host, keyed opaquely |
| Alimentos | Food findings from public sources |
| Tradução | Catalog translation findings |
| Tabela GI | Stored `gi-table` rows |
| Tabela CHO | Stored `cho-table` rows |
| Confronto | One published field compared with the product export |

## 9. Health data and privacy

- **Data involved:** catalog food names, published nutrition cells, catalog translation texts already in the lake export
- **Who can see it:** the owner on this Mac
- **Retention and deletion:** immutable run directories; customer zone unread

## 10. Edge cases and errors

- An origin with zero pending findings stays as a sub-tab.
- A compiled row with no pending siblings shows that it has none and still offers open.
- An unmatched row does not invent a food id.
- Bulk of mixed kinds is refused.
- More than 50 sibling findings from selected rows is refused before the write.
- Out-of-range GI and encyclopedia rows are refused one by one in a bulk response; others may succeed.
- Changing tab or origin clears selection.
- Websocket removes ids that are no longer pending.

## 11. Open questions

None. The owner named Tradução, per-source Alimentos sub-tabs, row actions, multi-select, and the same process for Linhas, then instructed implementation.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-28 | Created and approved by the owner's instruction to implement the plan | Cursor for Eduardo Almeida |
