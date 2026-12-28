# Plan 044: Complete source rows, product-export confrontation, and later fill

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 044 is Approved before lake code |
| II. Spec is source of truth | Pass | This plan implements 044 only |
| III. Testable requirements | Pass | Every FR has Given/When/Then criteria |
| IV. Traceability | Pass | Tasks name FR/AC IDs |
| V. Explicit uncertainty | Pass | No open question remains |
| VI. Health data is sensitive | Pass | Catalog rows only; customer zone unread |
| VII. Simplicity | Pass | Row store, confrontation, and judge flags; no new service |
| VIII. Decisions are recorded | Pass | Decision 0074 |
| IX. Public artifacts stay neutral | Pass | Specs name source class, not a host |

## 2. Approach

Data search reads each added source once per food queue as today, and also parses complete rows. A compiled glycemic-response table and a carbohydrate-counting table become structured rows. Every published cell is written to `source_rows.jsonl` in the run directory. Confrontation reads the loaded export and writes `confront.jsonl`. Pending findings are written per field. The judge adds the analysis flags. The console lists rows and confrontations at 50 and shows the analysis on the finding page.

Portuguese matching folds commas to spaces so `Batata Inglesa` matches `Batata, inglesa, cozida`. The 042 summary-table matcher stays.

Private seeds, hosts, and source class stay in the owner environment. Continuous integration uses local HTML fixtures.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `source_rows.jsonl`; empty `*` | Go crawl test |
| FR-002 | Compiled-table row parser | Go crawl test AC-002.1–2 |
| FR-003 | Counting-table row parser; no GI finding | Go crawl test AC-003.1–2 |
| FR-004 | Educational page; bread-scale refusal | Go crawl test |
| FR-005 | Portuguese comma fold; cultivar flag; unmatched store | Go crawl test |
| FR-006 | Glucose-scale mean; band; class-mismatch | Go crawl and judge tests |
| FR-007 | Load check within 1 | Go judge test |
| FR-008 | `confront.jsonl`; derived per-100 g only in confrontation | Go crawl test |
| FR-009 | Sibling pending findings; confirmed value stays; row store ignores GI cap | Go crawl test |
| FR-010 | Console list and finding analysis | Playwright; Go console test |
| FR-011 | No product write | Go crawl test; live export read |
| FR-012 | Local fixture | Existing crawl fixture host |
| FR-013 | Low-carbohydrate GI refusal; counting row still stored | Go crawl test |
| FR-014 | Judge flags | Go judge test |

## 4. Data model

`source_rows.jsonl` fields: locator hash, kind (`gi-table` or `cho-table`), identification, source food, preparation, scientific name, volunteers, glycemic index, index class, portion grams, available carbohydrate, glycemic load, load class, household measure, carbohydrate grams, calories, reference, matched food id, span.

`confront.jsonl` fields: food id, field, source value, export value, derived value, result (`gap`, `agree`, `conflict`, `confirmed`), locator hash.

Finding gains optional analysis fields: band, load_ok, catalog_value, confront, portion, available carbohydrate, glycemic load.

## 5. Interfaces and contracts

- `GET /api/rows` and `GET /api/confront` page at 50.
- Snapshot counts include stored rows and confrontations.
- Finding DTO carries analysis and confrontation.
- Console routes `/linhas` and the finding page.

## 6. Security and privacy

Loopback console, existing session and CSRF. No product database credential. No raw page in evidence. Host names stay on the signed-in console.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Portion carbohydrate compared with per-100 g carbohydrate | Derived conversion only in confrontation; stored value stays published |
| Compiled table dumped on the console | Page at 50; finding shows one row |
| Counting table invents a glycemic index | FR-003 writes no index finding |
| Product database written | FR-011; crawler has no database credential |
| License of a compiled table | Store extracted cells for lake work; do not republish the table |
| Linear later work started early | XNU-509 to XNU-519 stay Backlog |

## 8. Decisions

[0074](../../decisions/0074-lake-complete-source-rows.md)

## 9. Rollout

Owner rebuilds the lake binary, restarts only the console, adds private seeds, and runs source search then data search. No product migration. No commit unless asked.
