# PR 344 read-only review map

Reviewer: Codex docs agent (`/root/assess_344_353`). No code, tests, ADRs, source worktrees or external tasks were changed for this assessment. No export or personal-data read was performed. PR 353 and x-extract PR 8 are excluded.

Assessed product head: `0a2632254e908861f93a51c6c555d7ab0c309774`. Companion x-extract PR 7 head: `f5f52fd311b3857d964045e6720d2ae16e29cbae`. Schema census: product dev `3122a241`.

## Catalog families missing from the current 51

The parent already identified `catalog_identity_pairs` and `supplement_source_ids`. The following six additional tables are catalog data rather than member composition. Including all eight makes 59 families. The Go inventory, exporter tests and operational documentation must agree on the final count.

| Family | Schema and content | FR-002/FR-025 consequence |
| --- | --- | --- |
| `exercise_videos` | `20261208060000-x-coach-gaps.cjs:92`: FK to `library_exercises`; MIME, byte length, SHA-256, media body and timestamp; public read grant; no member/account owner | Preserve this public catalog-media row and its content or an explicitly complete manifest-backed asset representation. A count-only metadata copy must not silently discard the body. |
| `ineligible_keto_sources` | `20270104100000-food-identity.cjs:195`: global source IDs rejected from keto catalog identity; used by `detach_ineligible_keto_sources`; no member owner | Preserve negative provenance so a later load cannot silently reattach rejected source identity. Operator-only visibility is not member composition. |
| `recipe_versions` | `20270106100000-recipe-review.cjs:16`: recipe content, fingerprint and version; optional operator `written_by`; deliberately no FK to `catalog_recipes` | Preserve versions even for recipes that never qualified for a public row. Remove actor identity according to the explicit export policy. |
| `recipe_reviews` | Same migration line 25: current/shown/file version IDs, review state, notes, revision | Preserve waiting/refused/retired state and provenance. Do not equate export inclusion with approval. |
| `recipe_decisions` | Same migration line 38: decision, version, note, operator ID, time, undo link and prior-state JSON | Preserve decision/undo/state provenance; exclude operator identity and inspect the defined prior-state representation for identity fields. |
| `diet_menu_replacements` | Same migration line 53: diet, day/occasion and original/replacement catalog recipe IDs | Preserve catalog-menu corrections; this table has no member/account owner. |

Keep `home_foods`, `food_catalog_links`, own/saved meals, member diet choices, plans, health rows and legal acceptances out of catalog JSONL. `home_foods` is explicitly account-owned in `20270107140000-home-foods.cjs`. `legal_documents` belongs to the separate legal-publication domain (003/FR-024), and `exchange_rates` to operations; they are not the catalog families named by 034. This assessment does not silently expand 034 to those domains.

## All five inline review threads

All five threads are already resolved on GitHub. Their mitigations must survive the new branch integration; they are not evidence that later ordinary-comment findings are closed.

| Thread | Current disposition and owner |
| --- | --- |
| [5064463085](https://github.com/web2solutions/x-nurse/pull/344#discussion_r5064463085) — private group products/formulas | Product exporter: keep group visibility out, including dependent rows. The follow-up correction must include reviewed public group-origin products while removing ownership identity; `creator_group_id IS NULL` is too restrictive. |
| [5064463090](https://github.com/web2solutions/x-nurse/pull/344#discussion_r5064463090) — published editorial snapshots missing | Product exporter now keeps working copies and the `publications` family. Companion 7 validates and projects that family. Preserve both. |
| [5064528585](https://github.com/web2solutions/x-nurse/pull/344#discussion_r5064528585) — group product publication leak | Product exporter must filter product publications through the same public-visibility boundary, including nested identity checks in the exported snapshot. |
| [5064528593](https://github.com/web2solutions/x-nurse/pull/344#discussion_r5064528593) — group recommendation leak | Product exporter must retain the same public boundary for recommendations, sets and recommendation publications. |
| [5064591279](https://github.com/web2solutions/x-nurse/pull/344#discussion_r5064591279) — catalog columns omitted | Product exporter now uses complete catalog rows for citations, field values and profiles. Keep chemical keys, CIDs, import times, dose/cycle/score fields and lifecycle state. Explicit identity exclusions must not become arbitrary catalog-column loss. |

## Ordinary review comments that still require disposition

| Review source | Required mitigation | Repository boundary |
| --- | --- | --- |
| [8114437292](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8114437292), [8114541092](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8114541092) | Replace the `creator_group_id IS NULL` eligibility rule with the approved public-visibility boundary and exclude identity metadata. Test a reviewed public compounded product and still-private group counterpart, including children and publication/recommendation snapshots. | Product exporter and its real database proof; companion consumes only that accepted input. |
| [8124249894](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8124249894), later independent review on `0a263225` | Withdrawal/deletion must erase material copies, not merely remove a row from the projection. Include old exports, copied customer-zone envelopes, concurrency/replay protection and actual lifecycle proof. | Product API/custody/exporter plus companion 7 filesystem gate/purge. |
| [8124933081](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8124933081), [8126063868](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8126063868) | State the privacy boundary explicitly: actor/group identities are excluded; complete catalog facts and publication state remain. Do not restore operator IDs merely to satisfy a literal interpretation of “every column.” | Product spec/export contract/tests. |
| [8127156541](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8127156541), [8127347740](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8127347740), [8127419991](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8127419991), [8159165970](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8159165970) | Include the eight missing catalog families listed above, with scoped public identity pairs and tests. | Product SQL export and companion inventory/validation; consumer rules must retain identity/eligibility semantics. |
| [8158793377](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8158793377) — GI/source | Export already carries the food source fields, but Go reduces GI to a number with `Source: catalog-snapshot`, loses source/rank/publication/hold alternatives, and never applies the `food_confirmations` flag to that food field. Preserve provenance, keep an unsourced GI a gap, keep disagreements distinct, and retain operator confirmation without inventing a number or date. `food_index_sources` needs its consumer, not merely a family file. | Companion 7 ingestion/resolution and tests; product tests must prove the existing full fields reach the boundary. |
| Same comment — ingredient scientific names | `food_ingredient_scientific_names` is already exported with food ID, ingredient, scientific name and required source. Go has no ingest case. Preserve ingredient-specific identity/source and distinguish it from the food's own scientific name; do not claim a sourced field is absent merely because its family was not consumed. | Companion 7 ingestion/quality report. |
| [8158947368](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8158947368) — public formula consumer | `product_formula_components` is already exported, but Go has no ingest case. Keep public formula position/name/quantity/unit and source identity. Group-private composition remains excluded. This is distinct from existing `blend_components` and from import-profile dose fields. | Companion 7 ingestion and tests, paired with the product visibility proof. |
| Companion review noted by the independent product review | Confirm and resolve the chemical-cluster canonical-key collision on companion 7 before claiming paired resolver completion. This assessment has not yet re-reviewed that algorithm. | Companion 7. |

## Documentary and historical items

- The parent has already verified the owner's raw approval of FR-025; the repeated historical approval objection does not require another approval loop. The source records [8113643450](https://github.com/web2solutions/x-nurse/pull/344#issuecomment-8113643450). Do not treat a memory page alone as authority.
- Earlier README conflicts and missing 032/033 folders were historical. Reconcile against the current dev index and preserve later approved specs/ADRs.
- `plan.md` must use its template status vocabulary (`Draft`, `Approved`, `Superseded`); feature lifecycle belongs in `spec.md`.
- T-005 already names real opt-in/revocation/deletion. The blanket T-001–T-006 completion line cannot stand in for the new material-erasure proof. Keep 034 globally Implementing and only check evidence actually delivered.
- Reconcile “one further link” as one hop with the existing maximum of eight accepted links, if keeping the existing companion behavior. This is documentation consistency within PR 7, not authority to start PR 353 or companion 8.
- `LAKE.md` still says 46 families while the current code is 51; update it to the final inventory.
- Run 52067628815 was green only for the historical head. Any final product and companion heads need fresh exact-head gates, independent confirmation and resolved comments. No merge is authorized by this map.
