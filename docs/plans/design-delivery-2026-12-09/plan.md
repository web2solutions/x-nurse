# Complete product design delivery — current-baseline recovery

- **Status:** Implementing the approved public experience; owner instructed code on 2026-12-09.
- **Owner:** Eduardo Almeida
- **Author:** Codex, with three independent artifact, specification and implementation reviews
- **Date:** 2026-12-09
- **Linear:** XNU-139. Linear remains the only project backlog.
- **Governing specifications:** 009 and the applicable requirements of 001–008.
- **Integrated code baseline:** `origin/main = origin/dev = d6dad093420052c72785ff769efc0aeba410a8e1` at inspection. Re-fetch and record the new head before executing a slice.

## 1. Constitution check

Execution update: the owner explicitly ended further model/documentation/internal-tool
audits and instructed implementation without another image-approval round. The approved
005/009 baseline remains authoritative; the already requested molecular interactions are
approved in the 009 amendment and ADR0015. ADR0017 records the official identity. Clinical
005/FR-026 remains separately gated. The initial inspection baseline below is historical;
runtime evidence and current integration commits are recorded with each implementation slice.

| Principle | Result and execution rule |
| --- | --- |
| I–II: specification first | Approved domain requirements remain authoritative. This document changes delivery sequencing and presentation planning. Explorer interaction additions require the draft 009 amendment and ADR 0015 to be approved first. Clinical 005/FR-026 remains gated by XNU-104. |
| III–IV: observable acceptance and traceability | Every page and widget maps to its purpose, qualified requirement, real data, action, state and evidence in the companion matrices. No completion based on screenshots, coverage percentage or a passing selector alone. |
| V: explicit uncertainty | Unknown source fields are measured through the existing exporter/seed contract. No invented protocol, phase, dose, study result or owner approval fills a gap. Readiness is per widget, rather than a blanket claim that a populated catalog is complete. |
| VI: health data | Public education never reads personal history. Member context, sharing, operator reveals and deletion retain server authorization. General clinical material cannot bypass the pending governing amendment. |
| VII–VIII: simplicity and decisions | Reuse the current apps, services, import/export pipeline and shared UI. ADR 0008 governs composition; ADR 0015 proposes graphics. The official-color correction needs a narrow superseding decision, not a rewrite of an accepted ADR. |
| IX: neutral artifacts | No public attribution to a commercial source or benchmark. Scientific publications remain identifiable. |
| X: task ownership | Existing functional issues retain their agents. XNU-139 coordinates this plan, not a competing implementation backlog. |
| XI: code and security | UI components remain React; non-React domain/adapters follow existing class/port boundaries. Sanitized rich content, media URL validation and ASVS L2 remain required. |
| XII: real isolated verification | Local unit/integration suites use PGlite. Browser suites use the supported isolated harness. Latest-head CI against real Postgres remains the merge gate. Never reseed the shared development database as a test. |

## 2. Approach

Recover the approved product direction by implementing complete user tasks, one page family at a time. The prior public wave is an integrated foundation, not delivery of the rich guide. Preserve all existing behavior while replacing generic presentation with components designed for the job each widget performs. Additional illustration must explain a process, relationship or value; it must not pad empty cards.

The product aggregates information and supports personal organization across substances, inventory, schedules, training and nutrition. Public discovery answers what something is, what is known, what remains uncertain and how to understand the available information. Private pages help a member record and organize their own activity. Operator pages govern publication and support. These purposes determine hierarchy and actions; a commercial storefront does not.

The existing development exporter already generates seeds, as confirmed by the owner. Use those generated artifacts through the existing import/seed path. Coordinate semantic gaps with the data-consistency agent. Do not create another exporter, browser scraper, hand-maintained product dataset, or frontend-only data source. DSIP is the real representative guide; a blend and an intentionally sparse published product are additional acceptance cases. The current connected API has 88 published peptide records including DSIP; that count describes the observed environment, not a hardcoded target.

Before code in each slice: verify current ownership and head, finish its visual/component audit, reconcile specifications, produce complete image references with real data and states, then obtain review of the remaining visual decisions. Already approved direction is retained. Tests precede implementation. Browser inspection is necessary; code inspection and historical screenshots do not prove that an unvisited current page was audited.

### Deliverable set

| Document | Purpose |
| --- | --- |
| [Approval register](approval-register.md) | What was approved, rejected, superseded or still pending; distinguishes direction from implementation. |
| [Page/component matrix](page-component-matrix.md) | All application surfaces, existing and planned routes, purposes, actions, components and verification. |
| [Guide widget matrix](guide-widget-matrix.md) | Full guide capability floor, one owner region per content item, graphics, interactions and states. |
| [Exporter and seed contract](data-export-contract.md) | Existing generated input, compatibility/readiness and integration with the data owner. |
| [Acceptance and evidence](acceptance-and-evidence.md) | Image references, real-stack tests, visual review and release gates. |

## 3. Current evidence and requirement coverage

### Three different baselines must remain distinguishable

| Surface | Observed evidence | Consequence |
| --- | --- | --- |
| Integrated source at `d6dad09` | Public home, catalog and DSIP inspected in Chrome at port 3310; production build uses the connected API at port 8798. | Partial shared styling and real records are present. Rich guide delivery is still open. |
| Approved reference artifacts | Guide v2 and customer v1 images/boards in `docs/layouts/`; earlier guide v1 is rejected history. | References define direction/capabilities, not production code or product data. |
| Other agent's guide worktree | Uncommitted `feat/xnu-135-guide-import`, based on the same head; rich seed/import/API and a generic guide renderer. | Coordinate and review after its agent publishes a head. Do not modify, stash, reset or claim that work as integrated. |

Integrated DSIP currently has a generic molecule illustration, summary/description, a limited facts strip, evidence labels, citations region, concentration calculator and related products. It lacks the approved interactive molecular explorer and purpose-built rich guide regions. Description text visibly includes raw Markdown syntax. The richer WIP renderer is also insufficient as final UI: technical keys, long raw structure payloads and simultaneous languages need semantic presentation. Preserve facts, evidence, calculator, related items and authorized actions when replacing either renderer.

| 009 requirement | Delivery element | Proof |
| --- | --- | --- |
| 009/FR-001; 009/AC-001.1 | Official identity, typography roles, neutral language, contrast-tested tokens | Token/font checks and owner visual review across actual routes |
| 009/FR-002; 009/AC-002.1 | Responsive public/customer/operator shells and canvas controls | Narrow and desktop navigation with keyboard and touch |
| 009/FR-003; 009/AC-003.1 | Shared fields, actions, dialogs, headings and feedback | Same action semantics across surfaces; success only after persistence |
| 009/FR-004; 009/AC-004.1 | Complete public discovery, guides, comparison, content, calculators and sharing | Applicable 005 acceptance cases on published records |
| 009/FR-005; 009/AC-005.1 | Today, stock, schedule and the complete 001 customer families | Persist, reload, correct/undo and denied-member flows |
| 009/FR-006; 009/AC-006.1 | Operator workflows with role-aware presentation and provenance | Allowed/denied server paths, audited reveal and publication |
| 009/FR-007; 009/AC-007.1–2 | Training and nutrition using current completed domain baselines | Eligible work sets, explicit suggestion acceptance, zero versus absent and privacy |
| 009/FR-008; 009/AC-008.1 | State patterns for loading, empty, invalid, denied, unavailable, failure and saved | Recoverable failures preserve input; no false success |
| 009/FR-009; 009/AC-009.1–2 | Meaningful media and measured visualizations with units/table alternatives | Chart data reconciles to actual API/derived values; no fabricated chart for absence |
| 009/FR-010; 009/AC-010.1 | Public/private boundary and independent personal inputs | No transfer of catalog dose to personal records or calculator input |
| 009/FR-011; 009/AC-011.1 | Model-canvas presentation preserving 004 behavior | Pan/zoom/filter/relationships/errors and keyboard regression |
| 009/FR-012; 009/AC-012.1–2 | Current page/component/state inventory and preservation manifest | Every reachable action has an equivalent tested destination |
| 009/NFR-001–005 | Accessibility, PT/EN, SSR/SEO, privacy, real-stack proof | Evidence checklist in the companion document |

## 4. Data model and readiness

This planning change adds no schema, migration or runtime data. Existing domain ownership stays unchanged. Rich guide entities and structure descriptions are already required by 006; missing persistence/API fields belong to its import/catalog slice. The UI must consume a typed semantic view of those fields, rather than iterate arbitrary JSON keys. Record field → seed path → persisted field → public DTO → widget → test before declaring a region ready.

Distinguish values and units, verified publication, community observation, unresolved disagreement, absent data, unavailable media and fetch failure. Preserve published zero. Resolve locale once per field using the approved fallback and label fallback when relevant. Do not render both translations together or flatten a multi-component blend into a single compound. Scientific structure metadata remains available in advanced details and downloads, rather than displacing the first reading.

Calculated 3D geometry must be linked to the identified input structure, generator/version and coordinate units. It is not experimental geometry. Do not reuse prototype coordinates solely because they are visually attractive. A published experimental source remains a separate selection. The existing exporter/seed contract is authoritative for imported content; missing source data is sent to its current owner with a reproducible field report.

## 5. Interfaces, visual system and composition

### Shared components

Use `packages/ui/src/components/UI/` for reusable, accessible presentation primitives and reusable composites, as ADR 0008 requires. Keep existing exports compatible. Applications own routing, authorized fetching, server/client boundaries and persistence. Existing `apps/site/src/components/UI/` compositions are inventoried and reused; move only genuinely shared parts with compatibility exports and coordinated consumers. No wholesale rename during another agent's feature work.

Foundations: `PageHeader`, `SectionHeading`, `ActionButton`, `Field`, `StatusBadge`, `MetricRail`, `DataTable`, `FilterBar`, `EmptyState`, `ErrorState`, `ActionDialog`, `ConfirmDialog`, `Feedback`, `MediaFigure`, `ChartFrame` and `TextAlternative`. Purpose-built composites include molecular exploration, preparation, inventory items, dose occurrences, workout sets and nutrient summaries. A generic card is a surface, not the design of every domain widget.

### Identity and typography

The public product identity is **X-Coach**, following accepted ADR 0007; keep technical repository/package names until their separate rename. The owner's latest swatch is **#4265f9**. Orbitron is for product identity and short display headings, Inter for reading, labels, forms and controls, and JetBrains Mono for chemical identifiers and aligned numeric values where it helps. Do not set paragraphs or the entire tab navigation in the display face. Use self-hosted fonts, explicit weight/line-height and stable fallbacks. Check Portuguese accents, long scientific names, decimal alignment and 200% text zoom.

Dark surfaces retain `#0b1220`, `#0e1729`, `#111b30` and `#172340`; cyan `#38bdf8` is secondary. Validate each foreground/background pair. Do not assume white small text over #4265f9 passes AA: use a tested darker action surface or another verified pairing while retaining the official token for appropriate highlights. [ADR 0017](../../../specs/decisions/0017-public-identity-and-typography.md) records the narrow supersession of ADR 0008's old color; the shared-component architecture remains valid.

Headings create a clear hierarchy; body copy explains the subject in plain Portuguese. No implementation labels such as "state of consensus", "published contract" or "format: 3D" occupy prime content. Advanced provenance is available where it helps assess a claim. Error and empty copy states what happened and the useful next action.

### Layout and interaction rules

Use a constrained editorial reading width, broad interactive workspaces where needed, and deliberate spacing/density instead of nested cards everywhere. At narrow widths, preserve all controls and actions in a sensible order. Navigation wraps or becomes a labeled section chooser; no horizontal tab scrollbar. Avoid nested scrolling regions and gratuitous visible scrollbar tracks; retain normal page scrolling and keyboard access. Never hide scrollbars as a substitute for fixing overflow.

One content item has one owning region. Summary cards may link to details and share the underlying data, but do not repeat full descriptions, citations, calculations or controls. A single molecular workspace synchronizes 3D, 2D, sequence and context. A single preparation calculator drives the syringe and textual result. Filters and comparisons reuse existing state and rules.

Motion explains selection, transitions and calculation changes. Respect reduced motion, pause continuous rotation and never require animation to understand a result. Three.js is proposed for the molecular viewport; D3 is proposed for sequence, relationships and measured timelines/charts. Charts do not imply efficacy or invent a time series. Lists and tables remain usable without WebGL.

## 6. Security and privacy

Public pages receive only published, sanitized catalog content and permitted scientific attribution. No customer histories, operator conflict diagnostics, credentials, commerce fields or commercial source identities are exposed. Runtime never reads prototype snapshots or fixtures. Generated illustrative art has no personal data and is never labeled as an identified scientific structure.

Customer mutations retain group/member authorization, server validation and persisted audit/history rules. Private records do not enter URL query strings, analytics, public caches or PWA content storage. Public local calculators do not transmit their inputs. Operator reveals remain masked by default, justified, timed and audited. Source preview, links and downloads require the same sanitization/media policies as publication.

## 7. Findings and mitigations

| Finding | Concrete mitigation / existing execution owner |
| --- | --- |
| Approved guide is not implemented by the integrated product | XNU-52 + 009/T-004: semantic guide composition with every widget in the guide matrix; real DSIP acceptance. |
| Rich input does not automatically produce a usable guide | XNU-48/49/50: exporter-to-persistence/API field reconciliation; XNU-52: typed presentation adapter and no raw technical dump. |
| Raw Markdown, mixed-language payloads and technical keys impair reading | XNU-140 defect within XNU-52: sanitized rich-text rendering, locale selection and purpose-built field presentation; assert visible formatted content. |
| Neutrality can fail inside imported prose, not only site chrome | XNU-49 + XNU-51: publication guard over rendered fields and metadata, with rejection report; retain scientific citations. Never silently alter the source database. |
| Molecular image is not an explorer | 009 draft functional amendment + ADR 0015, then XNU-52/009/T-004: complete workspace and meaningful interaction tests. |
| Prototype contains repeated toolbars, placeholder regions and incomplete keyboard behavior | XNU-52 + XNU-45: one owner/controller per region; capability preservation tests, not verbatim prototype transplantation. |
| Historical documents overstate absence or leave approved direction awaiting review | XNU-139: approval register and dated baseline; preserve history and use the current matrices. |
| Remaining pages have not all been visually re-audited on the current head | 009/T-001 revalidation + 009/T-009, coordinated by XNU-139: finish per-slice live inspection and image manifest before code. Do not label this planning exercise a completed universal audit. |
| Customer placeholders have domain prerequisites | XNU-58/59/61/62/63/65 and XNU-82: retain domain ownership; deliver visual integration when real operations exist. |
| Clinical intent and governing approval differ | XNU-104: resolve 005/FR-026 status and constitutional boundary before that region ships. All other approved public work continues. |
| Latest inspected web TypeScript gate fails | XNU-138, coordinated with XNU-114: fix the actual cycle-estimate response contract; never bypass CI or cast away unknowns. |
| CI exposed test interference during another agent's contract fix | XNU-141 scopes the calculator status assertion away from the development compiler; XNU-142 isolates rejected-import session evidence from concurrent browser writes. Separate agents own these test-only mitigations; preserve every behavioral assertion and require green real-stack CI. |
| Shared data/test interference can corrupt review evidence | Existing isolated harness, unique allocated ports/database; never stop or reseed another agent's environment. |

## 8. Decisions and approval boundaries

Reuse ADR 0005, 0008 and accepted domain decisions. ADR 0015 remains Proposed. Approval of the guide's appearance does not approve an unspecified source of geometry or prove every explorer interaction is implemented. The proposed 009 explorer amendment describes those observable behaviors before code. XNU-104 is the independent clinical gate; no task takes it from its claiming agent.

The user-supplied current AGENTS instructions restore PRs to `main` and green CI, superseding the historical temporary local-gates/dev-only exception. No direct push to `main`, no commit on `main`/`dev`, no force-push to `dev`. Reviewer must review the latest head, all must-fix findings and threads must be resolved, then merge with a merge commit and fast-forward `dev` to `main`.

## 9. Delivery sequence and rollout

| Wave | Concrete result | Existing task / gate |
| --- | --- | --- |
| 0 | Reconcile approvals, current sources, component/state inventories and generated seed readiness. Finish missing live audits without changing runtime. | XNU-139; 009/T-001 revalidation. Current document is this planning step, not final visual approval. |
| 1 | Complete shared identity/type/layout/state references and narrow color decision. Produce full image references per page/state, reusing approved direction and actual data. | XNU-45; 009/T-002/T-003 refinement and 009/T-009; owner review before code. |
| 2 | Deliver the complete DSIP guide as the first vertical slice: all available sections, scientific workspace, preparation, dose/cycle, safety/research, storage, relations, FAQ and references. | XNU-48/49/50 data owner; XNU-52 UI; approved explorer amendment/ADR; XNU-104 only where applicable. Blend and sparse-record regression required. |
| 3 | Complete remaining public discovery/catalog/comparison, calculators, food/exercise/program content, editorial/legal/share pages, PT/EN and SEO. | XNU-52/53/54/55; 009/T-004. No unimplemented navigation or empty editorial grids. |
| 4 | Integrate approved Today, inventory and schedule v1; preserve every existing mutation, recurrence, member and undo rule. | Existing customer core + XNU-58/59/116; 009/T-005. |
| 5 | Complete other customer families as their real domain slices land: protocols, progress, photos, labs, simulator, alerts, orders, sharing, account/export/delete and affiliate/feedback. | XNU-61/62/63/64/65/82 plus current domain agents; no duplicate backend implementation. |
| 6 | Training and nutrition pages, with illustrations and charts tailored to logged activity and actual nutrient/measurement data. | Current 007/008 baseline, XNU-105/117/120/128–133 as applicable; 009/T-007. These domains are already implemented; do not wait for historical PR 16. |
| 7 | Operator pages and publication/provenance workflows; model-canvas presentation and accessibility regression. | XNU-51/67/109, 009/T-006/T-008; preserve existing XNU-126 mitigation. |
| 8 | End-to-end preservation matrix, all viewports/states/locales, accessibility, performance, privacy, actual-data reconciliation and owner acceptance. | 009/T-009; XNU-70/71/72/13–15 where applicable. No broad Done status until every applicable AC has evidence. |

Waves with independent owners can proceed in parallel after their applicable gates. They do not bypass the guide-first review or take over data, authentication or domain work. Each PR contains a small complete user journey, named Linear issue, qualified requirements, image references, actual test evidence and known remaining scope.

Rollback uses the previous application release and compatible contracts. Destructive migrations, data rewrites and wholesale shared-package moves are not part of this design plan. Imported content is preserved through the owning import/versioning process. After a successful merge, verify `main`/`dev` alignment and the primary checkout's `core.bare` setting.
