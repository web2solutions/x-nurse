# Guide widget coverage and deduplication

Visual audit for the v2 approval board. This is a design reference only; no runtime
behavior is implemented here.

| Domain | Existing x-nurse capability | Benchmark capability | Single v2 home | Duplication rule |
| --- | --- | --- | --- | --- |
| Discovery | breadcrumb, title, summary, facts, evidence badges, stock action | media, zoom, description | Hero + Summary description tabs | Hero gives orientation; Summary owns full prose |
| Chemistry | illustration and preparation placeholder | molecule viewer, sequence, properties, atom/bond details | Structure + D3 lab | Selected detail and property table share one source; table is fallback |
| Safety | evidence/safety section | risks, contraindications, effects, notice | Safety | Hero badges stay terse; no repeated lists |
| Preparation | `ReconstitutionCalc` | dilution slider, syringe, materials, steps | Preparation | Reconstitution is concentration/volume; Dose is dose-volume |
| Technique | none | illustrated steps, body map, rotation | Technique | Public guide has no personal history |
| Dose | `ReconstitutionCalc` only | units, phases, syringe, zoom, objectives, route, timing, titration | Dose | One calculator; protocol data remains informational |
| Cycle | none | phases, spectrum, timeline, estimate | Cycle | Estimate is not price, offer, or checkout |
| Research | none | mechanisms, benefits, evidence, limits, expectation timeline | Research | Research chart and cycle timeline use different measures |
| Clinical context | none | interactions, food timing, consensus note | General context | Guidance is general and non-prescriptive |
| Storage | temperature fact | sealed/reconstituted shelf life, light, discard | Storage | Hero shows temperature only; Storage owns handling detail |
| Combinations | related product cards | filters, relationship map, reasons | Combinations | Related products appear only here |
| FAQ | none | filters, accordion, copy link | FAQ | “What does this mean?” explains its local block only |
| References | informational notice | class list and individual links | References | Sources are disclosed once at the footer |
| Commercial | none | price, variants, stock, delivery, COA, currency, rating | Not included | x-nurse is not a seller; omit, do not render empty cards |

## Required states

Every new widget distinguishes loading, empty, unavailable, malformed data, denied access,
validation, failure and success where applicable. Zero is not treated as missing. Missing
chemical coordinates show the D3 table and abstract illustration, never an invented molecule.
