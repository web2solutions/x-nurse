# List address parity — T-069/T-070

Approved behavior: 005/FR-029 and AC-029.7/.9/.11; 023/FR-002; 039/FR-005 and AC-005.2. This is a trace of the existing domain rules, not a new query policy.

| Boundary | Existing canonical rule | Mitigation and proof |
| --- | --- | --- |
| Repeated URL keys | Browser `useAddress` and native server selection use the first value, including an empty first value. | Share that projection with the raw-window hydration guard; test duplicates, encoding and unknown keys. Keep strict scalar `sem_scripts=1`; array markers do not opt into dynamic rendering. |
| New food search/filter/order/view | `foodHref` rebuilds FoodQuery and drops alimento/inicio/mostrar. | Native POST also clears mostrar. Real 25-food expanded result narrows via category and returns the ordinary 24 entries, preserving q/diet/no-store. |
| Same food result | `boardHref` retains mostrar for focus and paging; plate focus omits inicio deliberately. Explore returns to the selected food page. | Preserve T-033, existing real history/focus tests and helper assertions. Do not clear mostrar globally. |
| New peptide search/filter/order | `peptideHref` clears item/frente; serialized query omits inicio. | Native selection clears item/inicio/frente. Retain T-067 native real proof. |
| Same peptide page/front/stage | Page/front helpers own inicio/frente; stage helper preserves the passed address. | Keep address-owned state, viewport pageOf and native SSR selection. Existing T-063 covers paging/resize/history and native seventh-front behavior. |
| Editable native fields | q/categoria/dieta/ordem/via/status/glicemia are submitted selectively by five forms. The original address preserves unsubmitted filters. | Keep field allowlist and submitted first value. POST redirects to native GET with sem_scripts=1 and no-store. JS links and history keep domain semantics. |
| Peptide collection readiness | q/categoria/via/status/evidencia/sequencia/objetivo/faixa/ordem determine the collection. A valid explicit order, including nome, selects sorting instead of default purpose order. | Compare that semantic projection, including explicit-order meaning, against the real browser address. Controlled real-browser viewport boundary proves no prior collection reading before address notification. |
| Other query state | uso/tipo belong to harm control; vista is presentation; palco is stage; item/frente/inicio belong to the board address. | Do not compare CatalogQuery wholesale or normalize legitimate harm values away. Preserve unknown URL keys without adding collection meaning. |

Provider results must refer to the eventual exact candidate SHA. Earlier b7 automatic run was intentionally canceled when the two new source findings required a later head.

## Controlled findings and scope

T-069 RED: the real native POST returned HTTP 200 and no-store, retained q/diet/category, and incorrectly retained mostrar=48. T-070 duplicate RED: real HTTP 200 and the correct one-row front, but no published reading because raw-window parsing selected the last duplicate.

Natural explicit ordem=nome loading passed before the fix (1/1, 2.6 s); no natural UI interleaving is attributed. A separate controlled address-notification gap uses a fully hydrated real focused screen, replaces the actual URL, removes item and resizes before dispatching popstate. This forces the board to render before its parent receives the new collection. For each of explicit nome, meia-vida, objetivo=forca, and faixa=longos, the RED emitted two reading requests for the previous owned product. After notification, the real screen selected/read the intended owned product. The fixture changes no server responses, clock, React internals or production data. The guard mitigation covers this demonstrated boundary; openPage normally pushes and notifies synchronously.

## T-071: food first-paint ownership

The first complete relevant-file run ended 31 passed/1 failed (1.0 min). The unchanged AC-002.5 exact request array contained one unrelated food request before its three intended own reads. FoodBoard started useAmounts from its unfiltered first paint. A focused stale-collection unit without prefetched amounts reproduced food-1 being asked before collection readiness. The mitigation compares only normalized food collection q/categoria/dieta/glicemia/ordem, plus agreement between the board snapshot and the actual alimento/inicio selectors. vista remains presentation; mostrar remains result expansion. It does not change the chosen/plated food, list position, measure, fallback, caching, or the exact browser request assertion.

## Final local validation

The final complete production food/peptide files pass 32/32 in 59.5 s with two workers, including the original exact-three-request food assertion and duplicate first-value frente/item/inicio through Back/Forward. Isolated canonical units pass 29/29 with 202 assertions in 654 ms; canonical types, focal lint and production build exit 0. The four focused new browser cases passed 4/4 in 4.9 s before the T-071 full-file finding; that earlier focal result is not relabelled as a full final-source proof. No full provider gate is claimed.
