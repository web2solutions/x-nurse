# 0072: Glycemic-index source class, table PDF, and encyclopedia refusal

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 042-lake-gi-source-quality, 039-lake-gap-crawlers, 023-controle-de-danos

## Context

Spec 039 ranks a glycemic-index page by words on the page and binds a nearby number to any catalog key that appears on that page. The live crawl then stored the same community-encyclopedia number for chocolate cake, round beef, and potato. Spec 023/FR-003 still ranks a published table, then a study, then a community source, for the same food and the same preparation. A community encyclopedia is a community source. The owner refused it for this field and asked the crawler to judge source importance.

A compiled glycemic-index table is published as HTML of a summary table and as a PDF appendix. The current collector reads HTML only, with a 2 MiB cap. A bread-scale table uses white bread = 100. Converting that number would invent the value that 039/FR-006 forbids.

## Decision

- Source class is a private host register: `table`, `study`, `community`, or `refuse`. Rank no longer comes from a word on the page.
- A community-encyclopedia host is `refuse` for glycemic-index seeds, source-list rows, findings, and approval.
- A glycemic-index finding is taken from a source row. The source food is the name on that row.
- An accepted table or study PDF is read with a pure Go reader. HTML stays at 2 MiB. That PDF may be fetched up to 12 MiB.
- A bread-scale page writes no finding. The crawler does not convert the number.
- Host names stay in the private environment. Public artifacts describe the class.

## Consequences

- A community-encyclopedia overview can no longer feed every food.
- Cake, meat, and potato no longer share one nearby number.
- The console can reject leftover community-encyclopedia findings without approving them.
- A later compiled-table edition stays out while the official archive refuses the fetch. The 2008 compiled table and the non-Western compiled table remain the table class of this slice.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep community-encyclopedia pages and tighten the nearby-number window | The owner refused every community-encyclopedia glycemic index |
| Convert bread-scale numbers by 1.38 | That invents a number |
| Read PDFs through an external process | The crawl budget is 2 threads and 384 MiB; a pure Go reader stays in process |
| Name hosts in the spec | Constitution IX keeps public artifacts neutral |
