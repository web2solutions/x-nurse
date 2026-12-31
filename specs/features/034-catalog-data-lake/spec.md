# Spec 034: Catalog data lake

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-25
- **Last updated:** 2026-12-27
- **Related:** [constitution](../../constitution.md) VI, VII, IX, XIII; [decision 0007](../../decisions/0007-x-coach-domain-extension.md); [decision 0053](../../decisions/0053-catalog-data-lake.md); [006 Seed](../006-seed-and-catalog-import/spec.md); [008 Nutrition](../008-nutrition/spec.md); [019 Hosted catalog seed](../019-hosted-catalog-seed/spec.md); [003 Backoffice](../003-backoffice/spec.md); [XNU-352](https://linear.app/jumentix/issue/XNU-352)

> Owner answers of 2026-12-25 closed every `[NEEDS CLARIFICATION]` and `[PROPOSAL]`.

## 1. Problem

The product already holds a real catalog: compounds, foods, guides, stacks, diets, exercises, and programs. That catalog is loaded from committed files. Quality work is scattered: thousands of guide gaps, almost no glycemic indices, empty names, clones, and recipe rows that are templates. Agents and collectors have no single place to read evidence, propose a correction, or add a sourced fact.

The owner wants a data lake of the data the domains already produced, running on the owner's Mac, used by agents and collectors to raise quality and add facts, used to train product bots, and used as the catalog source in place of editing those files by hand. Customer records are in scope for training and for better results for that customer, and only with that customer's consent.

## 2. Goals

- One lake holds every catalog fact the local product database and the committed seed files already have, plus later evidence from collectors.
- Collectors write evidence. They do not choose a working value.
- One resolver judges identity, conflict, and the change set.
- A fact without a quoted span stays a gap. A food zero is never filled. A number is never invented.
- Quality agents may improve the lake and may resolve a conflict in the lake when the resolution quotes evidence. They do not publish to the product.
- Customer health enters the lake only with that customer's lake opt-in, stays sealed, and is deleted when the customer withdraws consent or deletes the account.
- Demo customer rows may enter the first load and are removed after the lake exists.
- A product bot that serves one member may use that member's identified consented records. A shared training model uses catalog rows and, with consent, de-identified customer features.
- The local seed reads the promoted lake snapshot. Continuous integration and the hosted database apply a promoted artifact and do not depend on the Mac being awake.
- The first quality pass reports every open gap, conflict, and empty sourced field.

## 3. Non-goals

- Replacing the product database. The API still owns the live catalog the site and the apps read.
- A crawler or agent writing the product database.
- Publishing a customer dose from a cited range.
- Training a bot on a customer who has not consented.
- Training a shared model on identified health rows.
- Copying the hosted production database onto the Mac in this spec.
- Keeping fake demo customer rows after the first lake load is proven.
- Naming a benchmark or a reference peptide app in the lake, the change set, or this repository.
- Running the lake as a hosted multi-tenant service.
- Logging in to a source, or collecting an account page.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | One load of current local data, a quality report, and a promoted snapshot the seed can apply |
| Collector agent | Gathers public evidence | Write a run of evidence and stop |
| Quality agent | Reads the lake | Improve a record and resolve a lake conflict when the resolution quotes a span; never publish |
| Resolver | The only judge of a fact | Identity, conflict, gap, change set |
| Catalog editor | Operator | Confirm a working value; a later load does not replace it |
| Member | Signed-in customer | Lake opt-in, withdraw, and have lake copies deleted |
| Product bot | Assistant inside the product | Serve one member from that member's consented records; a shared model trains only on allowed catalog rows and de-identified features |

## 5. User scenarios

### Scenario 1: First load

1. The owner starts a lake load on the Mac.
2. The lake reads every committed catalog seed input and the catalog tables of the local product database.
3. Demo customer rows from that local database are copied into a sealed demo zone.
4. The hosted production database is not read.
5. The load writes a report: counts, gaps, conflicts, empty sourced fields.
6. A second load with the same inputs creates no duplicate.

### Scenario 2: Collector adds evidence

1. A collector reads a public page on an accepted host.
2. It may follow a further public link on an accepted host. It respects crawl rules, throttles, and does not log in.
3. It stores the opaque source key, the class, the locator, and the span. It does not store the raw page.
4. The resolver attaches the evidence to one identity or records a gap.
5. Disagreeing sources stay side by side until a quality agent resolves the conflict in the lake or an operator confirms a value. None wins by being newer.

### Scenario 3: Member consents

1. A signed-in member turns on the lake opt-in. The opt-in is off until then.
2. That member's health records may enter the sealed customer zone.
3. A bot that serves that member may use those records to improve that member's results.
4. The member turns consent off. The lake deletes that member's customer-zone rows.

### Scenario 4: Local seed reads the lake

1. A promoted snapshot exists and its checksum matches the manifest.
2. The local seed applies that snapshot.
3. Continuous integration still seeds from the promoted artifact recorded for the pipeline, not from a live Mac directory.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The lake runs on the owner's Mac. It does not serve the product API. The product database remains the live catalog. | Must |
| FR-002 | The first load ingests every committed catalog seed input of 019 and the catalog records of the local product database, including provenance rows. Demo customer rows of that local database are ingested into a sealed demo zone. The hosted production database is not read. | Must |
| FR-003 | After the first load is proven, fake demo customer rows are removed from the lake. Catalog rows stay. | Must |
| FR-004 | A collector writes evidence only: opaque source key, class, locator, and span. It does not resolve identity and does not choose a working value. It does not store a raw page, a host name of a reference app, or a secret. | Must |
| FR-005 | Collection reads public pages only, respects the site's crawl rules, throttles per host, caches a response, and sets a timeout. It does not log in. It does not collect an account page. It may follow a further public link only when the destination host is already an accepted collection host. A host that is not accepted is a gap. The accepted-host list stays in private project memory. | Must |
| FR-006 | The extractor proposes a fact only with a span that is present in the evidence. No span means a gap. A food number is not a training target. A zero is never filled. | Must |
| FR-007 | One resolver writes the silver zone and the change set. It resolves identity, keeps every citation, flags a conflict, records a gap, and applies the name guard. An uncertain identity is not merged. | Must |
| FR-008 | Two records are the same compound only under the identity rule of decision 0007. A failed match is a gap. | Must |
| FR-009 | Sources that disagree keep every value and flag the fact. Sources that agree become one working value. No source wins by being first or newer. | Must |
| FR-010 | An operator-confirmed value is not replaced by a later load. The other values stay visible. | Must |
| FR-011 | Sources that agree become a working value without a second click. A conflict stays flagged until a quality agent resolves it in the lake under FR-022 or an operator confirms a value. After launch the public page shows only operator-confirmed values. An agent-resolved lake value is labeled agent-resolved and is not, by itself, a public confirmed value. | Must |
| FR-012 | Customer health enters the lake only when that customer has turned on the lake opt-in. The opt-in is a new choice, separate from Coach consent and from professional access. It is off by default. Withdrawal deletes that customer's lake rows. Account deletion deletes them. | Must |
| FR-013 | A crawler, a catalog collector, and a catalog quality agent never read the customer zone. A product bot reads a customer's identified lake rows only to serve that same customer, and only while consent is in force. | Must |
| FR-014 | A product bot that serves one member may use that member's identified consented records. A shared training model may use gold catalog values, silver catalog values whose conflict is labeled as conflict, and de-identified features of customers who consented. It does not treat a conflict as a fact. It does not train on a customer who has not consented. It does not train on identified health rows. | Must |
| FR-015 | Each run writes its own immutable directory. A run without a complete manifest is quarantine and is not read by the next zone. | Must |
| FR-016 | Agents read lake files. A read engine may query a promoted snapshot in process and read-only. A shared writable database file is refused. | Must |
| FR-017 | Jobs may be scheduled while the Mac is awake. Sleep leaves an incomplete run in quarantine. The job is idempotent. | Must |
| FR-018 | The local seed reads the promoted lake snapshot. Continuous integration and the hosted refresh of spec 019 apply a promoted artifact and do not open a live directory on the Mac. | Must |
| FR-019 | The first quality report lists every open gap, conflict, uncertain identity, and empty sourced field, including the peptide-guide gaps, missing glycemic indices, and empty scientific names. A missing source leaves the field empty. | Must |
| FR-020 | The name guard rejects a lake artifact that names a benchmark or a reference peptide app. | Must |
| FR-021 | A later manipulation job may use another language only when the plan names that job and the reason. Extraction, the span gate, and the resolver of this spec are not those jobs. | Must |
| FR-022 | A quality agent may improve a lake record and may resolve a conflict in the lake only when the resolution quotes a span that is present in the evidence. The resolution keeps every citation, records the agent and the span, and does not invent a number. The agent does not write the product database. An operator-confirmed value stays. | Must |
| FR-024 | All catalog data enters the lake and `dev`, validated or not. Validation comes later, by an operator in the backoffice. A seed input without a promoted release is listed and does not stop the local seed or continuous integration. The hosted database takes only the promoted release (FR-018). Customer data still enters only under FR-012. | Must |
| FR-025 | The lake export takes every catalog row of the local product database, including draft, published, and archived rows of the public catalog. Each exported row keeps every catalog field and the lifecycle or publication state the product already stores. Working copies of glossary terms, guide articles, and news enter with that state, and every publication snapshot enters as its own catalog family. Blend components, half-life drafts, and comparison pairs of public catalog products also enter. A group-visibility product and its formula rows, publication snapshots, and recommendations are customer composition, not catalog, and stay out of the catalog export and out of `customer.sealed`. `customer.sealed` holds only `lake_member_projection` rows of members who opted in under FR-012. Public pages still show only operator-confirmed values (FR-011). Customer data still enters only under FR-012. The hosted seed still applies only a promoted artifact (FR-018). | Must |

### Acceptance criteria

- **AC-001.1** — Given the product API is running, when the lake loads, then the API still reads the product database and the lake opens no product write.
- **AC-002.1** — Given the committed catalog seed inputs and the local product database, when the first load finishes, then each catalog family in those inputs is present in the lake and the report lists the counts.
- **AC-002.2** — Given demo customer rows in the local database, when the first load finishes, then those rows are in the sealed demo zone and a catalog collector cannot read them.
- **AC-002.3** — Given a hosted production database, when the first load runs, then the lake does not read that database.
- **AC-003.1** — Given a proven first load, when demo removal runs, then fake demo customer rows are gone and catalog counts are unchanged.
- **AC-004.1** — Given a collector run, when evidence is stored, then each row has source key, class, locator, and span, and the raw page is absent.
- **AC-005.1** — Given a host whose crawl rules forbid the page, when the collector runs, then the page is a gap and no evidence row is written for it.
- **AC-005.2** — Given a public link from a matched page to another accepted host, when the collector runs, then that page may be collected under the same crawl rules.
- **AC-005.3** — Given a link to a host that is not accepted, or to an account page, when the collector runs, then the page is a gap and no evidence row is written for it.
- **AC-006.1** — Given a proposal whose span is absent from the evidence, when the extractor runs, then the proposal is refused and the field stays a gap.
- **AC-006.2** — Given a food vitamin of 0, when extraction and a later fill run, then the stored value is still 0.
- **AC-007.1** — Given two sources for one compound that disagree on half-life, when the resolver runs, then both values remain and the fact is flagged.
- **AC-008.1** — Given two names with no shared chemistry key, when the resolver runs, then the pair stays unmerged and is flagged.
- **AC-010.1** — Given an operator-confirmed value, when a later load brings a different value, then the confirmed value stays.
- **AC-011.1** — Given a conflict that a quality agent resolved in the lake, when the public page is read after launch, then the page still shows only an operator-confirmed value, or the field stays unpublished.
- **AC-012.1** — Given a member who has not turned on the lake opt-in, when the lake load runs, then that member's health rows are absent.
- **AC-012.2** — Given a member who opted in and later withdraws, when withdrawal finishes, then that member's customer-zone rows are gone.
- **AC-012.3** — Given a member who consented to a Coach and has not turned on the lake opt-in, when the lake load runs, then that member's health rows are absent.
- **AC-013.1** — Given a catalog collector, when it reads the lake, then the customer zone is refused.
- **AC-014.1** — Given a silver conflict, when a training set is built, then the conflict is labeled conflict and is not emitted as a gold fact.
- **AC-014.2** — Given two consenting members, when a shared training set is built, then the set contains no identified health row.
- **AC-015.1** — Given a run whose manifest is not complete, when the resolver starts, then that run is ignored.
- **AC-017.1** — Given a job interrupted before the manifest is complete, when the Mac wakes, then the incomplete run is quarantine and the previous complete run is unchanged.
- **AC-018.1** — Given a promoted snapshot, when the local seed runs, then it applies that snapshot. Given continuous integration, when the hosted seed runs, then it does not read a live Mac directory.
- **AC-024.1** — Given a seed input or a migration that no release covers, when the local seed or continuous integration checks the catalog, then it names the input and continues. When the hosted seed checks the same files, then it refuses before any write.
- **AC-019.1** — Given the first quality report, when it is read, then every open gap, conflict, and empty sourced field is listed, and no missing number has been invented.
- **AC-020.1** — Given a change set that names a forbidden reference, when the guard runs, then the change set is refused.
- **AC-022.1** — Given a quality agent resolution whose span is absent from the evidence, when the resolver runs, then the resolution is refused and the conflict stays flagged.
- **AC-022.2** — Given a quality agent resolution with a present span, when the resolver runs, then every citation stays, the lake value is labeled agent-resolved, and the product database is unchanged.
- **AC-025.1** — Given a draft product and a published product in the local database, when the lake export runs, then both rows are present and the draft row keeps lifecycle `draft`.
- **AC-025.2** — Given a glossary term whose working copy differs from its publication, when the lake export runs, then the working copy and its state are present, and the publication snapshot is present in the publications family.
- **AC-025.3** — Given a group-visibility product with a formula quantity, a publication snapshot, and a recommendation, when the lake export runs, then that product and those rows are absent from the catalog JSONL and from `customer.sealed`.
- **AC-025.4** — Given a public catalog product with a half-life, a blend component, a half-life draft, a news item, a comparison pair, a citation chemical key, and an import-profile dose, when the lake export runs, then each of those rows is present, and `products.jsonl` includes the stored half-life.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Customer-zone rows are sealed at rest and in transit on the Mac. | A raw lake read shows no plaintext health field |
| NFR-002 | Lake jobs bind no public port. | Port scan of the lake process |
| NFR-003 | An incomplete write does not replace a complete run. | Kill a run mid-write; previous complete run still reads |
| NFR-004 | The lake directory is copied by the Mac backup. A restore drill reads one promoted snapshot. | Recorded restore |
| NFR-005 | Secrets stay in the environment. A missing secret stops the run before any fetch. | Log and artifact scan |
| NFR-006 | Collection stays on accepted hosts, honors crawl rules, and does not log in. | A refused host and a login wall write no evidence |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Lake | The catalog and consented-customer store on the owner's Mac |
| Bronze | Evidence from a load or a collector |
| Silver | Resolved identities, citations, conflicts, and gaps |
| Gold | Working catalog values ready for promotion |
| Customer zone | Sealed health rows of members who turned on the lake opt-in |
| Demo zone | Sealed fake demo customer rows, removed after the first load is proven |
| Run | One immutable write with a manifest and a checksum |
| Promotion | The snapshot the local seed may apply |
| Lake opt-in | The member's separate choice for lake use of that member's records |
| Agent-resolved | A lake conflict closed by a quality agent with a quoted span; not a public confirmed value |

## 9. Health data and privacy

- **Data involved:** catalog data is not personal. Customer-zone data is health data under constitution VI: diary, doses, measurements, labs, photos, profile fields, and the same classes the product already stores. This spec reads those classes from the local product database only.
- **Who can see it:** the member; a product bot serving that member while consent is in force; the owner for deletion and restore. Catalog agents and crawlers cannot. A professional grant in the product does not open the lake. A shared training model sees only de-identified features.
- **Protection:** sealed at rest; lake opt-in off by default; no health field in lake logs.
- **Retention and deletion:** withdrawal and account deletion remove the customer-zone rows. Demo-zone rows are removed after the first load is proven. Catalog rows follow catalog retirement, not member deletion.

## 10. Edge cases and errors

- The Mac sleeps mid-run: the incomplete run is quarantine.
- A seed input is missing: the load fails and writes no gold.
- Consent is missing: customer rows stay out.
- Two collectors write at once: each run has its own directory.
- The local seed checksum does not match: the seed refuses and writes nothing.
- A community page disagrees with a publication: both citations stay; the class stays community.
- A glycemic index has no source for that food and that preparation: the field stays empty.
- A followed link leaves the accepted-host list: the page is a gap.
- A quality agent tries to resolve a conflict with no span: the conflict stays flagged.
- An agent-resolved value meets a later operator confirmation: the confirmed value wins.

## 11. Open questions

Owner answers of 2026-12-25, recorded as given:

- Customer data is used to train and to deliver better results for that customer, with consent.
- The first load takes the local product database and the committed seed files, including demo data. Fake demo customer data is removed afterwards. Hosted production is not copied onto the Mac in this spec.
- The lake lives with the extraction repository, outside the product.
- The resolver is ported in the extraction language of decision 0053.
- The extractor stays a span and holdout gate in that same language.
- The seed reads the lake. Continuous integration and the hosted seed apply a promoted artifact.
- Collection includes the accepted public sources and may follow further public links on accepted hosts, with crawl rules, throttle, no login, and no account page.
- Jobs run on a schedule while the Mac is awake.
- Bots may use silver values when the conflict is labeled.
- Agents may query promoted files through a read-only in-process engine.
- The first quality pass covers every open gap.
- Publish gate: sources that agree become a working value; a conflict may be resolved by a quality agent in the lake; after launch the public page shows only operator-confirmed values.
- Lake consent is a new opt-in, off by default.
- A shared training model uses catalog rows and de-identified consented features. Identified records serve only that same customer.
- Decision 0053 is accepted.
- The owner asked to continue step by step to the final code. The owner subsequently approved this spec.

No `[NEEDS CLARIFICATION]` or `[PROPOSAL]` remains. Approval was granted in the Codex conversation.

## 12. Findings and mitigations

| Finding | Mitigation |
| --- | --- |
| Copying hosted production health data onto the Mac would put live member records on a laptop | First load uses the local database and committed seed files. Hosted copy is out of this spec |
| An agent-resolved conflict could leak onto a public page as if an operator had confirmed it | FR-011 and AC-011.1: after launch the public page shows only operator-confirmed values |
| Existing Coach or professional consent does not mention lake training | FR-012: a new lake opt-in, off until the member turns it on |
| Following links can leave the matched page and collect unrelated or private pages | FR-005: accepted hosts only, crawl rules, throttle, no login, no account page |
| A shared model trained on identified health rows would mix members | FR-014: identified rows serve only that member; a shared model uses catalog rows and de-identified features |
| Continuous integration cannot open a live directory on the Mac | FR-018: CI and the hosted seed apply a promoted artifact |
| Spec 031 exists on another worktree and is missing from this checkout | This spec keeps number 034. The index lists 031 from that worktree. A later rebase on `origin/dev` confirms the number |
| Silver resolved only four families, Go skipped chemistry identity, collect did not follow a link, gold copied seed JSON, consented rows never left the product, export kept published rows only, empty families were unexplained, and the plan stayed Draft | XNU-443 closes those gaps against FR-002, FR-005, FR-007, FR-008, FR-012, FR-018, and FR-025. FR-024 already lists an unpromoted seed input and continues outside the hosted seed |
| Exporting every products row would put group formula quantities in plaintext catalog JSONL, and dropping the publication snapshot would hide the published editorial text when the working copy differs | FR-025 and AC-025.2–3: group-visibility products, their snapshots, and their recommendations stay out of the catalog export and out of `customer.sealed`; working copies and publication snapshots both enter |
| A column subset of `products` and omitted catalog tables would drop half-life, news, blend links, half-life drafts, and comparison pairs | FR-025 and AC-025.4: dump the full public catalog product row and those families. `food_catalog_links` stays out because it is member data |
| A column subset of citations, field values, and import profiles would drop chemical keys, PubChem CIDs, import times, doses, and scores | FR-025 and AC-025.4: dump every stored column of those public catalog rows |

## 13. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-25 | Created from the owner wizard of 2026-12-25 | Cursor for Eduardo Almeida |
| 2026-12-25 | Owner closed the remaining questions. Status In Review. Decision 0053 accepted | Cursor for Eduardo Almeida |
| 2026-12-25 | Eduardo approved 034 and transferred XNU-352 to Codex. Local assistants must be fine-tuned before use. Retrieval is limited to evidence in the read-only catalog. | Codex |
| 2026-12-26 | FR-024 and AC-024.1. The owner decided that all data enters `dev` and the lake without validation, which happens later in the backoffice (XNU-427) | Claude Code for Eduardo Almeida |
| 2026-12-26 | FR-025 and AC-025.1–2. Owner asked to close the XNU-442 findings. All catalog rows enter the lake with state. Public pages stay on confirmed values. | Cursor for Eduardo Almeida |
| 2026-12-27 | FR-025 and AC-025.2–3. Group formula rows stay out of the catalog export. Publication snapshots stay beside working copies. | Cursor for Eduardo Almeida |
| 2026-12-27 | FR-025 and AC-025.4. Full public product rows enter, with news, blend components, half-life drafts, and comparison pairs. | Cursor for Eduardo Almeida |
| 2026-12-27 | FR-025 and AC-025.4. Citations, field values, and import profiles dump every stored catalog column. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner asked to fix every remaining review finding before merge. FR-025 stays. Group composition stays out of both dumps. | Grok for Eduardo Almeida |
| 2026-12-27 | Eduardo approved the current FR-025 and AC-025.1–4. Public catalog rows enter with every field and state. Group composition stays out of the catalog export and out of `customer.sealed`. `customer.sealed` holds only `lake_member_projection` of members who opted in under FR-012. | Eduardo Almeida |

## Local catalog retrieval (owner request, 2026-12-25)

- FR-023. Agents can query verified catalog evidence by text or exact key. Return source locators, uncertainty and disagreement. Exclude customer records and never change publishing status. Local generation may classify retrieved name evidence only after evaluation and only when supported by the cited values.
- AC-023.1. An unknown term returns no claim, a disputed result includes all alternatives and a tampered snapshot fails closed.
- AC-023.2. Evaluate the adjusted Qwen locally on held-out names including near matches and missing evidence. Discard any unsupported response.
