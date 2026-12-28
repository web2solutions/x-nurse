# 0076: Lake console splits findings and rows by job, origin, and named actions

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** Eduardo Almeida (owner requests of 2026-12-28), recorded by Cursor
- **Related specs:** 046-lake-console-findings-rows-tabs, 039-lake-gap-crawlers, 041-lake-translation-ingestor, 044-lake-complete-source-rows

## Context

The findings list mixed food fields with translation and labeled sibling 044 fields as glycemic index. The rows list mixed GI tables with CHO tables and stacked confrontation. The owner required tabs, a list per source, named row actions, multi-select, and the same process on Linhas.

## Decision

- Achados: primary tabs Alimentos and Tradução; Alimentos sub-tabs per origin; Tradução sub-tabs per catalog family; one finding per row; named approve/reject; bulk of at most 50 ids with the same decide rules.
- Linhas: primary tabs Tabela de resposta glicémica, Tabela de contagem de carboidrato, and Confronto; sub-tabs per origin; typed columns; locator identity; row actions decide sibling findings, not the compiled row as a field. Chrome does not abbreviate those table names. Stored kind names stay `gi-table` and `cho-table`.
- Panel: named counts and open buttons instead of a mixed pending table, using the same full Portuguese table names.
- Origin keys in the URL are opaque. Hosts stay console labels. The product database is not written.
- A food-finding list without origin, food id, or locator is refused. A translation list without catalog family is refused. A rows or confrontation list without origin is refused. `/findings` and `/linhas/gi` are not mixed catalogs.

## Consequences

- The owner decides one job and one origin at a time.
- A compiled row is not a decide target.
- Existing family-filter copy on Achados is replaced by tabs.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep a family filter on a mixed list | The owner said the list is mixed and must be tabs |
| Dump compiled rows onto the findings grid | Findings are fields; rows are complete published lines |
| Approve a compiled row as one field | A row has several fields; only sibling findings are decided |
| Hostname in the route | Constitution IX; 039 already uses opaque keys |
