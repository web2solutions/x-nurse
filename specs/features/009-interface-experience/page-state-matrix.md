# Page and component state matrix

The UI component inventory is organized by page or tightly coupled flow. Each row names the
controls and the domain-specific states; the common loading, empty, error, validation, denied,
success, bilingual, keyboard, and responsive states in 009 also apply where relevant. This
matrix does not add requirements or replace acceptance criteria in the governing specs.

## Public site

> **Layout v3 update, 2026-12-09:** The home, catalog, product, comparison, guide, glossary
> and calculator rows are delivered by the public layout v3 plan
> (`docs/plans/public-layout-v3-20261209/plan.md`, PRs #99, #100, #103, #104 and the W9 PR).
> The acceptance traces below are unchanged; the plan records what each row now renders.

| Page or flow | Components and purpose | Domain states and acceptance trace |
| --- | --- | --- |
| Home | Header, locale switch, catalog search, categories, featured cards, app link, footer. | A search opens the peptide catalog filtered by the query; empty content sections are omitted. 005/AC-001.1, AC-002.4. |
| Peptide and supplement catalogs | Search, category filter, result count, product cards, informational notice. | Published items only; synonyms match; filter is reflected in URL; an empty catalog is not found. 005/AC-002.1 to AC-002.4. |
| Product and guide | Breadcrumb, identity, available image, classifications, facts, section navigation, guide content, references, related cards, inventory action, notice. | Missing sections omitted; draft and archive not found; scientific and community sources identified. 005/AC-003.1, AC-003.2, AC-025.1 to AC-025.2. |
| Blend detail | Product guide and component rows with links. | Each component links to its product; no invented amounts. 005/AC-004.1. |
| Add product to inventory | Inventory action, account transition, preselected product. | After authentication the correct product remains selected. 005/AC-006.1. |
| Comparison | Two product selectors, aligned attribute rows, suggested pairs, notice. | Same attributes align; pair has a shareable URL. 005/AC-007.1. |
| Guide index and article | Category, search, article title, summary, body, date, related products and terms. | Published links remain navigable; empty guide omitted. 005/AC-009.1. |
| Glossary index and term | Alphabetical index, search, definition, related terms, products and articles. | Search filters and opens matching term. 005/AC-010.1. |
| Public calculators | Calculator selector, unit-aware inputs, validation, result, syringe mark, notice. | Inputs stay on device; concentration, blend, conversion and titration follow 005/FR-011. 005/AC-011.1, AC-011.2. |
| News | Date, title, source, summary and destination. | Newest first; no published news means navigation and page omitted. 005/AC-012.1. |
| Shared protocol | Read-only name, substances, doses and times. | Revoked link displays unavailable with no protocol data. 005/AC-013.1. |
| Affiliate landing | Landing and sign-up transition retaining code. | One click recorded; no indexing. 005/AC-014.1, FR-018. |
| About, terms and privacy | Published content, version, locale switch and footer. | Current published legal version. 005/FR-015, FR-016. |
| Not found | Error message, catalog search and catalog links. | Draft, archived or unknown URL does not expose private content. 005/FR-022, AC-003.2. |
| Public exercise, program and food | Catalog identity and permitted labeled facts; program structure. | Launch off: accessible, noindex and labeled data; launch on: confirmed fields only. 007/AC-009.1 to AC-009.6; 008/AC-014.1 to AC-014.4. |

## Customer app

| Page or flow | Components and purpose | Domain states and acceptance trace |
| --- | --- | --- |
| Sign-in and sign-up | Email, password, Google action, legal acceptance, errors and session status. | Email verification gate and authenticated account/group. 001/AC-001.1, AC-001.2; 002/FR-004. |
| Recovery and verification | Email form, neutral response, recovery and confirmation steps. | No account-enumerating response. 002/FR-027 to FR-029. |
| Profile | Contact, sex, date of birth, measurements, activity, goals and notes fields. | Validate maximum lengths and numeric ranges. 001/AC-002.1, NFR-005. |
| Group settings | Name, time zone and confirmation mode. | Manual versus assume taken, including undo. 001/AC-003.1, AC-003.2. |
| Members and invitations | Member list, role and activity controls, invitation generation and acceptance. | Single-use invitation; linked member sees only authorized records. 001/AC-004.1. |
| Catalog and compounded product | Search, product detail and comparison, formula name, component rows. | Published shared products; group formula stays scoped. 001/AC-005.1, AC-006.1, FR-029, FR-051. |
| Inventory list and item | Search, filters, derived stock, dates, state, details and history, edit and duplicate actions. | Arriving, sealed, ready, in-use, low, expired, empty and discarded as applicable; remaining is derived. 001/FR-007, FR-009, FR-046. |
| Record item and reconstitution | Product, amount, unit, form, owner, dates, cost, diluent, concentration and confirmation. | Ready liquid does not require reconstitution; shelf life follows product; duplicate-cycle refusal preserves state. 001/AC-007.1, AC-008.1, AC-008.2, AC-009.2. |
| Protocol list and detail | State badge, primary member, substances, dates and lifecycle actions. | Draft, active, paused and completed; reused copy is a draft. 001/AC-010.1, AC-010.2. |
| Protocol substance and use editor | Dose, unit, frequency, required weekdays, times, pattern, member configuration and inventory picker. | Required days, incomplete inventory and one non-completed cycle per substance/member. 001/AC-011.1, AC-012.1, AC-013.1. |
| Phases and dose adjustment | Ordered phase editor, end condition, old/new values, effective date, reason and note. | Schedule regeneration and audit of adjustment. 001/FR-016 to FR-018. |
| Today and schedule | Member, local date, window groups, dose cards, confirm, reject, edit and undo. | Only eligible uses generate doses; correct stock deduction and restoration. 001/AC-018.1, AC-019.1, FR-038. |
| Ad-hoc and retroactive use | Product and amount, unit, date, syringe calculation and batch confirmation. | Deductions and today's scheduled dose follow recorded use. 001/FR-020. |
| Injection sites and combined application | Body map, sequence, optional site suggestion, combined use review. | User may ignore suggestion; one deduction per product. 001/FR-022, FR-039, FR-044. |
| Progress and photos | Weight, note, photo uploads, history and comparison. | One day and allowed photo angles; photo does not change weight. 001/FR-023. |
| Concentration simulator | Member and active substance selection, curve, labeled metrics, optional lab point and notice. | Unavailable when no human half-life or active cycle; no recommendation. 001/FR-024. |
| Lab records | Manual analyte rows, photo/PDF upload, extraction proposal and confirmation. | Arbitrary confirmed analyte; no automatic saving or course of action. 001/FR-040. |
| Assisted text or photo | Input, quality warning, proposed fields, ambiguity and confidence, confirmation. | Nothing saves before confirmation. 001/FR-026, FR-027. |
| Personal calculators | Dose, concentration, blend mode and anchor, results, saved calculations, estimate inputs and notice. | Current cycle dose, no invented duration or price, no order created. 001/FR-028, FR-050. |
| Orders and spending | Orders, state, items, receiving, monthly/yearly totals and PTAX timestamp. | Order states and USD/BRL conversion follow 001/FR-034, FR-035, FR-042. |
| Notifications and group feed | Activity rows, expiry and low-stock alerts, preferences and time window. | Per-member lead time and settings; group feed is distinct from training feed. 001/FR-025, FR-047. |
| Protocol and calendar sharing | Link and calendar token, exposed-field summary, create and revoke actions. | Revoked links fail; no inventory, notes or progress leak. 001/FR-030, FR-045. |
| Affiliates, news and feedback | Code and link, clicks, commission and payout states, news rows, feedback form. | Signup commission and payout lifecycle follow 001/FR-036, FR-037. |
| Account security and data | Session list and revocation, reauthentication, export, legal acceptance and deletion. | File-inclusive export and deletion/succession obey 001/FR-048, FR-049 and 002/FR-017, FR-031. |

## Training and nutrition

The integration branch now contains the owner-approved 007 and 008 changes (verified on
2026-12-08 at `480d2e2`); outstanding work and dependencies remain tracked in Linear. This matrix describes those accepted specifications,
not permission to bypass their delivery order.

| Page or flow | Components and purpose | Domain states and acceptance trace |
| --- | --- | --- |
| Program and exercise library | Catalog list, exercise facts, day structure and copy action. | Retirement hides templates; copy is detached; no unlicensed exercise media. 007/AC-001.1, AC-002.1. |
| Routine editor | Day and exercise rows, target sets, rep range, optional rest and reorder. | Member-owned, hand-built or copied routine. 007/AC-002.1 to AC-002.3. |
| Open session | Exercise and ordered set rows, empty load/reps, kind, RPE, timer, plates and completion. | Empty session rejected; drafts excluded from history and expire. 007/AC-003.1 to AC-003.5, AC-006.1 to AC-006.5. |
| Training history and records | Completed sessions, last-set history, muscle set-count chart, personal records and estimated one-rep max. | Only eligible completed sets count; missing muscle omitted; estimate labeled. 007/AC-004.1 to AC-004.5. |
| Suggested load | Suggestion and the note that completion already stored the target. No accept or dismiss control. | Completion writes the history-backed target. Decision 0014 reverses the accept-only rule. 007/AC-005.1 to AC-005.5. |
| Training sharing and feed | Sharing toggle, code/link, follow requests, blocking, session post, comments and reaction. | Sharing off by default; accepted followers only; private metrics excluded. The reaction count and the ranking are stored counts. Decision 0014. 007/AC-008.1 to AC-008.13, AC-011.1 to AC-011.7. |
| Food catalog and diary | Search, portions and units, food entry, nutrient snapshot, daily totals. | Zero distinct from null; default serving is not scoop; snapshot survives catalog edits. 008/AC-001.1 to AC-004.1. |
| Target and settings | Input completeness, activity factor, goal adjustment, macro targets, the training weight's day, and notice. | Missing data means no invented target; the profile weight is not a source; inconsistent carbohydrate identified. 008/AC-005.1 to AC-007.3. |
| Body measures and fat estimates | Daily measurement fields, independent formula results, labels and lean mass. | Missing inputs omit results; sex other is never mapped to male. 008/AC-008.1 to AC-009.2. |
| Nutrition sharing | Personal sharing control and access feedback. | Default off; owner can see diary only when shared, never measurements/settings. 008/AC-015.1 to AC-015.7. |

## Backoffice and model canvas

| Page or flow | Components and purpose | Domain states and acceptance trace |
| --- | --- | --- |
| Operator sign-in | Email/password, TOTP enrollment and challenge, session expiry. | Customer denied; required roles use TOTP; idle timeout. 003/AC-001.1, AC-002.1 to AC-002.4. |
| Dashboard | Aggregate metrics and scheduled-failure summary. | No name, email or health data. 003/AC-021.1. |
| Operators and roles | Invitations, multi-role selector, active state and confirmation. | Last super admin cannot be removed. 003/AC-004.1. |
| Catalog list and editor | Search, type/category/state filters, bilingual fields, preview, validation and publish. | Missing mandatory fields and language parity block publish. 003/AC-006.1, AC-007.1. |
| Version history and public refresh | Publication timeline, restore-to-draft, pending refresh state. | Previous publication stays immutable; pending after 10 seconds. 003/AC-009.1, AC-029.1. |
| Provenance and conflicts | Contributing values, source class/key/time, conflict and gap indicators, confirmation. | Confirmed value survives import; member records remain inaccessible. 003/AC-031.1 to AC-031.3. |
| News, glossary, articles and categories | Bilingual editors, schedules, relations, category and comparison-pair controls. | Required translations; category in use protected; six-pair limit. 003/AC-025.1 to AC-028.1. |
| Account support and reveal | Account search, group details, masked fields, justification, timer and deletion. | Denied roles rejected; reveal expires and is audited; typed confirmation for deletion. 003/AC-003.1, AC-012.1, AC-013.1, AC-022.1. |
| Feedback and affiliate finance | Feedback state and notes, commissions and payout actions, reasons and external reference. | Rejection requires reason; no customer password control. 003/AC-015.1, AC-017.1. |
| Audit, scheduled jobs and rates | Filters, export, run results, retry, current and manual exchange rate. | Audit scope by role; run status and reason for manual rate. 003/AC-018.1, AC-019.1. |
| Legal versions | Terms and privacy editor, preview, version and publication confirmation. | New version requires customer acceptance. 003/FR-024. |
| Food, program and exercise editor | Catalog forms, retirement and provenance review. | No access to private diary or sessions. 007/AC-013.1 to AC-013.3, 008/AC-016.1, AC-016.2. |
| Model canvas | Search, area lanes, cards, relationship curves, detail panel, zoom and drag. | Errors isolated, no overlapping cards, zoom minimum and cardinality visible. 004/AC-004.1 to AC-013.1. |
