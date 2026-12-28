# 0074: Complete source rows stay in the lake; the product export is confronted, not written

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 044-lake-complete-source-rows, 042-lake-gi-source-quality, 039-lake-gap-crawlers, 034-catalog-data-lake, 023-controle-de-danos

## Context

The glycemic-index crawler stored only the index. The reliable tables also publish portion, available carbohydrate, glycemic load, scientific name, household measure, and calories. The owner asked that complete published data be stored so later work can fill other gaps and confront current product values. Spec 039 and spec 042 still forbid the crawler from writing the product database. Spec 042/FR-004 still says glycemic load, portion, and volunteer count are not the index.

The catalog stores carbohydrate and calories per 100 g. The compiled glycemic-response table stores available carbohydrate of the recommended portion. The counting table stores carbohydrate and calories of the household measure.

## Decision

- Data search stores every published cell of each source row in the lake run.
- Glycemic load, portion, volunteer count, and class letters remain sibling fields. They are not the glycemic index.
- Confrontation reads the loaded product export and records gap, agreement, or conflict. The crawler does not write the product database.
- A derived per-100 g conversion is labeled derived and is used only in confrontation.
- Later product fill reads only approved evidence, under Linear issues XNU-509 to XNU-519.
- Public artifacts name source class, not a host.

## Consequences

- Other catalog gaps can be filled later from stored cells.
- A portion value is not treated as a per-100 g catalog value.
- The product catalog stays unchanged until a later extractor and an operator confirmation.
- The console shows one stored row at a time and does not republish a compiled table.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Store only the glycemic index | The owner required complete published data |
| Write gap fills into the product database in this slice | 039 and 042 keep the product unchanged; fill is later approved evidence |
| Convert portion carbohydrate to per 100 g and store that as the source value | That invents a number the source did not publish |
| Name the source hosts in the spec | Constitution IX keeps public artifacts neutral |
