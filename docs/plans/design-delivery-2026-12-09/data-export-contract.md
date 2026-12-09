# Existing exporter, generated seeds and UI readiness

- **Status:** Current evidence and required integration contract; no new pipeline.
- **Date:** 2026-12-09
- **Coordination:** XNU-139; existing data/import work remains with its agent and XNU-48/49/50.

## 1. Required source and inspected artifact

The owner confirms that the development exporter already generates seeds and requires their use. The design consumes that existing output through the approved import path. It must not replace it with manually assembled DSIP data, scraped browser text, a prototype snapshot or another exporter.

A real guide seed is already present in the separate guide-import worktree:

| Evidence | Observed value |
| --- | --- |
| Worktree | `../x-nurse-guide`, branch `feat/xnu-135-guide-import`, based on `d6dad09` |
| Seed | `seed/peptide-guide.json` |
| SHA-256 at inspection | `ecff404561be00b315ba48d9b4165fef0fe15fc6a92bd35ed9e349530e6c3f2e` |
| Top-level collections | `compounds`, `gaps`, `guides`, `programs` |
| Guide rows | 102, of which 98 carry `published: true` |
| DSIP | Present, slug `dsip`; 26 bilingual text families; one reconstitution row; three protocol tiers; syringe data; structure payload present; ten gap annotations |
| Connected public API | 88 published peptide records, including DSIP, during browser inspection |
| Integration state | Seed/importer are uncommitted work in another agent's tree, not part of inspected `origin/dev`. Read-only inspection only; no import or reseed performed by this planning task. |

These are different counts at different pipeline stages. Do not equate 102 source guides, 98 source publication flags and 88 public products. The data agent must account for each included, kept, refused, draft, excluded or deduplicated identity. A count difference is a reconciliation task, not permission to publish every source row.

The inspected artifact has no embedded generation manifest and is untracked in that worktree. Its exact generation revision is therefore **not established by the file alone**. Use its actual field inventory for planning now, and have the data owner bind the official exporter output/revision to this hash or provide its current replacement before reproducible import acceptance. This is a provenance check, not a claim that the existing exporter is unavailable. The local extraction-tool checkout does not prove the state of a remote/private development exporter.

Do not copy this large seed into a UI fixture directory or commit confidential source prose while investigating it. Its publication guard, license/content validation and source handling belong to the existing data process. Never print credentials or private host configuration in reports.

## 2. Existing consumer contract — do not conflate formats

The guide-import WIP already defines `GuideSeedRecord` in `packages/application/src/guide-importer.ts` and `ImportGuidesCli` in `packages/adapters/src/import-guides-cli.ts`. Its document shape is:

```text
guides[]
  slug, name, published
  category { slug, nameEn, namePt, color }
  scalars { field: scalar-or-null }
  texts { field: { en, pt } }
  reconstitution[], syringe, protocolTiers[]
  blendComponents[] { slug, name }
  gaps[]
```

The WIP CLI takes the generated guide file, requires the configured database and confidential-name guard, and returns `applied`, `kept`, `refused` or a denied result. Its default file is `seed/peptide-guide.json`; that worktree's root scripts wire `pnpm seed` to the guide importer. Those commands are evidence of a pending integration, not instructions to run against a shared database.

By contrast, integrated `tools/seed/src/change-set-seed.ts` consumes `compounds` inserts and constructs a limited catalog draft. It does **not** consume rich `guides`. Passing a rich seed only through that older class would discard guide content. Integrate the existing guide consumer under its owning task; do not write a competing converter in the frontend or treat this format mismatch as absent source information.

The WIP store writes `products.guide` as JSONB, projects selected facts onto product columns, and stores summary/description in `product_texts`; categories use `product_categories`. The public DTO adds `product.guide`. These are inspected WIP details, not stable approved interface additions. They require the data agent's current PR, schema validation, migration, sanitization and real-Postgres review. The UI adapter consumes the resulting published contract once integrated.

## 3. DSIP field-to-widget mapping

All paths below are relative to the matching `guides[]` entry. Present text or structure does not establish clinical correctness, coordinate dimensionality or a typed numerical series. Verify each before enabling the corresponding operation.

| Seed fields / current availability | Persistence/API boundary to verify | Consumer and readiness rule |
| --- | --- | --- |
| `name`, `slug`, `category`, `published`; present | Product identity/category/lifecycle; retain stable IDs and former-slug handling | Guide hero, catalog card and breadcrumb; publication filter remains server-owned. |
| `scalars.synonyms`, `previousSlugs`; absent for inspected DSIP | Distinguish absent from empty list/retired identity | No empty synonyms panel. Do not invent aliases or redirects. |
| `texts.summary`, `description`; PT/EN present | Sanitized rich format and selected locale, shared with product texts | Summary and progressively disclosed description, not duplicate PT+EN blocks or raw Markdown. |
| `scalars.chemicalFormula`, `molarMass`, `casNumber`, `aminoAcidSequence`, `pubChemCid`; present | Preserve types/units and identity association through DTO | Property grid, sequence and verified structure identity; advanced details/copy use the same data. |
| `scalars.moleculeStructure`; 10,048 characters in inspected file; format/source/status present | Parse and validate format, atom/bond IDs, units, actual coordinates, source/version and calculated/experimental status | One molecular workspace. A nonempty payload does not prove valid 3D. No generated artificial depth; resolve valid calculated geometry through the data owner if needed. |
| `scalars.pdbId`, `pubChemSid`; absent | Nullable identifiers, no fabricated source | Display only real identifiers; experimental-source absence does not hide available calculated/2D/sequence content. |
| Atom/bond/residue descriptions and version mappings | Not established by inspected generic seed shape | XNU-48/49/52 reconcile the existing 006 molecule-description model. Missing descriptions cannot become invented explanatory facts. |
| `scalars.evidenceGrade`; absent; `safetyGrade`, `evidenceNote`, `scienceAlignment`, `reviewedAt` present | Actual evidence class, date and review semantics; distinguish a note from a validated grade | Safety/research explanation; never derive a score from missing metadata. |
| `scalars.references`; text present; existing structured citation API separate | Bind preserved publications to existing citation IDs/metadata, claim associations and classes | One reference registry and local citation links. Prose mentioning a publication must not coexist with a false "no references" conclusion. |
| `reconstitution`, `syringe`, `texts.reconstitutionSteps`, `requiredMaterials`; present | Typed quantities, units, ordered steps, local calculation contract | Illustrated preparation and syringe share one calculator; no copied catalog dose as personal/user input. |
| `protocolTiers`, dose/frequency/route scalars and `texts.dosingProtocol`, `dosingByObjective`, `titrationProtocol`, `usageOverview`, `usageProtocol`; present | Consistent tier/value/unit/route/source association; do not extract numbers from prose with UI regexes | Published informational tables, interval graphics when supported, route/timing details; no personal recommendation or automatic protocol. |
| `texts.cycleInfo`, `timeline`, `expectationTimeline`; present | Distinguish free text, actual phases and quantified study observations | Readable cycle/expectation content; draw timelines/charts only from validated typed data. Do not fabricate day/week milestones. |
| `texts.mechanism`, `benefits`, `consensus`; present | Claims with scientific associations; separate descriptive evidence from pending general clinical recommendations | Explanatory mechanism/media and actual evidence, with limitations. XNU-104 gates only clinical additions. |
| `texts.risks`, `contraindications`, `drugInteractions`, `foodTiming`, `importantNotes`; present | Validated publication and wording, selected locale, conflicts not silently erased | Safety and context, with full source classification and the governing clinical boundary. Absence never means no risk/interaction. |
| `texts.applicationTechnique`, `administrationSteps`; present | Validated ordered informational content and illustrations | Technique region/body map when applicable; no personal injection history on public pages. |
| Storage scalars, shelf-life text/day ranges/basis/explanations and `texts.storageInstructions`; present | Units, sealed/mixed distinction and basis/source preserved | Storage region; compact top-level fact links here rather than repeating all instructions. |
| `texts.combinations`, `stacks`; present; DSIP `blendComponents` empty | Distinguish published relation, related category and actual blend; preserve component quantities where applicable | One relations area with appropriate filters/list/map, not duplicate recommendations. Use a real blend for component acceptance. |
| `texts.faq`; PT/EN present | Structured question IDs and sanitized answer bodies | Searchable accordion, unique deep links and full answers. Preserve all questions. |
| Ordered editorial/scientific media | Not established by inspected top-level seed entry | Existing media owner validates source, rights and identity; use approved explanatory assets or create appropriate media without replacing identified structures with artwork. |
| `gaps`; ten annotations for DSIP | Operator reconciliation rather than public diagnostic dump | Task each actionable gap in the existing data issue; public absence is summarized only where it changes understanding. |

## 4. Reconciliation and compatibility acceptance

1. Data owner identifies the official existing exporter revision/output and records its schema version, timestamp, checksum and intended publication set. Retain this seed's hash only as the dated inspected baseline.
2. Compare the imported database with the same source product/database export, as requested by the owner. Browser comparison is visual evidence only. Reconcile identity, locale, null/zero, quantities/units, ordered content, structure payload/version, citations, blends, media and publication state field by field.
3. Record a machine-readable difference report: product identity, field path, source/destination digest or safe value, transformation, intended exclusion, applied/kept/refused/draft result and owning existing issue. Do not expose confidential source content in public reports.
4. Ensure idempotent import retains deliberate operator edits and does not silently truncate source content. The inspected WIP text writer skips bodies over a limit; the data owner must report every rejected/truncated/omitted field instead of allowing a visually "complete" empty region. Confirm atomicity/error behavior against approved 006 before integration.
5. Verify persisted records through the real public API and final widget; reject raw JSON/SDF/Markdown rendering, duplicate locale output, commerce/source-name leakage or divergent citations. Validate blend and sparse-record cases in addition to DSIP.
6. Run import/reimport and public read acceptance against an isolated real-stack environment. Never rerun an automatic seed on another agent's running API/database. Publish evidence under XNU-48/49/50 and attach the compatible contract/head to XNU-52.

The UI is ready to implement a widget only when its applicable approved specification, typed mapping, validated source data, complete reference states and tests are ready. Missing quantitative data does not prevent readable prose, but it cannot be filled with invented graph points. The existing exporter is the input path throughout.
