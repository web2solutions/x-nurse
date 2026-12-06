# 0007: x-coach name and domain extension

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 003-backoffice, 005-public-site, 006-seed-and-catalog-import, 007-weight-training, 008-nutrition

## Context

The owner extended the product on 2026-12-06. The product name becomes x-coach and the public host becomes x-coach.app. The domain already specified (catalog, inventory, reconstitution, protocols, doses, orders, progress) stays. Two areas are added: complete weight-training management, and complete nutrition management.

Nutrition follows the food model already implemented in the x-synth application: a shared food catalog with bilingual names and per-100 g nutrients, a daily target from metabolism and a goal, and a dated food diary. The owner required that food database to be imported and improved, not copied and left as it is. The private project memory records the benchmark used for weight training. Constitution IX forbids naming that benchmark in a versioned file. On 2026-12-06 the owner added that workout programs are extracted from that benchmark, and that further program sources will be added later.

The owner accepted this decision on 2026-12-06, including the choices written in this file. It is not a spec. No code or Linear issue is created from it until specs 007 and 008 exist and are Approved.

## Decision

### Name and host

- The product name is x-coach. The production public host is x-coach.app.
- The repository, the npm scope, the Linear team key `XNU`, and the package names stay as they are until a dedicated rename task after this decision is Accepted. New feature specs use the product name x-coach. They do not rename packages in the same change as behavior.
- The constitution is amended to the new product name only in that same accepted change. Principle IX stays: versioned files do not name an external benchmark.

### What stays

Specs 001, 002, 003, 005, and 006, and decisions 0001 through 0006, stay in force. Milestones M1 through M6 are not rearranged to absorb training or nutrition. The layout, the three web apps, the hexagonal core, and OWASP ASVS 4.0.3 Level 2 stay as decision 0005 states them.

### Weight training

Training is new domain behavior for a signed-in member. It is not an import of the x-synth workout log. That log stores only a type, a duration, and calories, and it lives in the browser.

A member owns routines and sessions. The shared catalog owns programs.

- A program is a template: a name, an ordered list of days, and on each day an ordered list of exercises with a target set count, a rep range, and an optional rest. It carries a source key and that source's external id. The member starts a program by copying it into their own routine. The copy does not stay linked, so a later change to the catalog does not rewrite a routine already started.
- A routine is that member's own ordered list of exercises. Each exercise line has a target set count, a rep range, and an optional rest. The member can also build a routine without starting a program.
- A session is either a draft or completed. A completed session is an ordered list of exercises, each with ordered sets. A set stores the load in kilograms, the reps, the set kind (work, warm-up, drop, failure), an optional RPE from 1 to 10, and the superset group when the set is grouped with others.
- The set being logged shows that member's previous completed set for the same exercise. That display is the member's own history. It is not a prescribed load.
- An exercise is either in the shared library or private to the member. A library exercise has one primary muscle and one equipment class. A custom exercise that has no primary muscle is excluded from the muscle-volume chart.
- Volume for a muscle is the count of completed work sets whose exercise names that muscle as primary. Warm-up sets are not counted.
- A personal record is the member's own best load, best reps at a load, or best estimated one-rep max. The estimate is the Epley formula, labeled estimated, and it is never used to set the next load.
- After a completed session, the product may suggest the next working load for that exercise from that member's own history. The suggestion becomes the routine's target only when the member accepts it. It does not fill the next session, and it does not write a session by itself. The Epley estimate is not that suggestion.
- The bar weight starts at 10 kg and is a member preference the member can change. The rest duration and the plate breakdown are fields of the session. They are stored on the server with that session. They are not kept only on the device.
- Body weight logged from training writes the existing weight record (one per member per local day). It does not create a second weight store.

A member may publish one completed session to a feed. Publishing is off unless the member turns it on for that session. The post does not include load, rest, plates, meals, or measurements. Only followers that member has accepted can see the post. A comment is short text with no attachment. A reaction is allowed. Comments and reactions are visible only to those accepted followers. There is no public count that ranks members.

Out of scope: a leaderboard, and any write of the next load that the member did not accept. An imported program is a template the member copies. It is not an algorithm that chooses the member's next load.

### Nutrition

The shared food catalog matches the x-synth Food Items table.

- Names in Portuguese and English.
- Per 100 g: calories, protein, carbohydrate, fat, collagen, vitamins A, C, E, K, D, B1, B2, B3, B5, B6, B9, and B12, and the minerals iron, zinc, manganese, magnesium, calcium, phosphorus, potassium, sodium, selenium, and copper.
- Per 100 g amino acids: leucine, isoleucine, valine, threonine, lysine, methionine, phenylalanine, tryptophan, histidine, tyrosine, glycine, arginine, and citrulline.
- Category: Carnes, Laticínios, Grãos, Frutas, Vegetais, Leguminosas, Oleaginosas, Óleos e Gorduras, Bebidas, Doces, Frutos do Mar, Outros, Suplementos.
- Serving unit `g`, `scoop`, or `unit`, plus the serving size in grams.

The canonical eaten quantity is grams. A display unit (g, oz, lb, scoop, unit) is presentation. A scoop or unit entry is rejected until the food has a serving size in grams.

A diary entry belongs to one member and one local day. It copies the scaled nutrients at save time so a later catalog edit does not rewrite history. Amino acids and collagen are stored as detail. They are not added on top of protein.

The daily target is computed, not prescribed.

- Basal metabolic rate uses the Mifflin-St Jeor equation and only when `biologicalSex` is `male` or `female`. For `other`, or when sex, age, height, or weight is missing, the target is absent and the screen says which input is missing. No number is invented.
- The activity factor is a nutrition setting. The default map from the existing profile enum is sedentary 1.2, moderate 1.55, active 1.725, athlete 1.9. The member can change the factor. The profile enum is not rewritten to match the five-step scale of x-synth.
- The goal is a nutrition setting, separate from the free-text profile goals: lose fat (−500 kcal, 2.2 g protein per kg, 25% fat), maintain (0 kcal, 1.8 g per kg, 30% fat), or gain muscle (+300 kcal, 2.0 g per kg, 25% fat). The member can edit the adjustment, the protein rate, and the fat share. Carbohydrate grams are what remains. If that remainder is negative, stored carbohydrate is 0 and the target is marked inconsistent.
- Body fat shows every formula whose inputs exist. None replaces the others, and none invents a number. The formulas are a manual value; the U.S. Navy formula (height, neck, and waist, plus hip for female); the Deurenberg formula from BMI, age, and sex; the Jackson-Pollock 3-site formula (male: chest, abdomen, and thigh; female: triceps, suprailiac, and thigh; both with age); and the Jackson-Pollock 7-site formula (chest, midaxillary, triceps, subscapular, abdomen, suprailiac, and thigh, with age, and with the sex-specific equation). For `other`, Navy, Deurenberg, and Jackson-Pollock are absent. A formula with a missing input is absent. Lean mass is shown for each formula that has a result, and only when weight also exists. Each result is labeled with its formula.
- Weight, height, sex, and date of birth stay on the profile and the weight record. Waist, neck, hip, and the skinfold sites those formulas need are one measurement record per member per local day.

The food catalog is global. A food whose category is Suplementos is a nutrient row for the diary. It is not a product in the supplement catalog, and this plan does not link the two.

### Where the behavior lives

- `apps/web`: the program catalog, routines, the open session, history, the food diary, the daily target, and measurements.
- `apps/backoffice-web`: retire a shared program or exercise, and create, edit, and retire shared foods. For every imported catalog field, show where it was extracted from, the consistency analysis, and any conflict. An operator cannot read a member's sessions, diary, or measurements.
- `apps/site` has a page for a shared food, a library exercise, and a published program. Until launch, those pages show every kind of value the record holds, including a conflict, a default, and an estimate, each labeled, so the process and the screens can be reviewed. They send `noindex` and they are not in the sitemap. At launch the same pages show only values an operator has confirmed. A page does not name a benchmark or a reference peptide app, does not show a raw source page, and does not show media. A program page is the title and the structure only. The customer app still does not show the backoffice consistency analysis.
- The same use-case classes serve the later mobile adapter. No browser-only rule.

### Persistence and privacy

Sessions, sets, diary entries, nutrition settings, and measurements are server records. They are health data under constitution VI and decision 0005.

- A member reads and writes only their own training and nutrition records. An adult member may choose to share their diary and their sessions with the group owner. The default is not shared. A member who has not chosen to share stays hidden from the owner. The feed is a separate choice and follows the feed rules above. It does not share the diary.
- A member without an account has no training log and no nutrition log. Nobody logs those for them in this decision.
- Nothing from these records is written to `localStorage`, IndexedDB, or the service-worker cache. A session draft is a server record. An abandoned draft older than 24 hours is deleted by the jobs route and is excluded from history and records.
- Application logs do not contain meal names, nutrients, loads, rest, plates, or measurements.
- Account deletion and the member data export include these records.
- The diary day and the session day use the group time zone, not the UTC date.

### Data extractor

Development-time extraction is one pipeline with three roles. A role may be its own process. Only one role judges a fact. The pipeline runs during development, not inside the API, the site, the customer app, the backoffice, or as a production job. It does not open the product database. The product import applies the one change set. An operator-confirmed value is still not replaced.

- A collector reads a source and writes evidence: the opaque source key, the class, the locator, and the text span. It does not resolve identity and it does not choose a working value. Collectors are Python. Another language is allowed only for a collector whose library does not exist in Python, and that collector still writes the same evidence records. It does not write a change set.
- The trainable extractor is Python. It proposes a structured fact only when the proposal quotes a span of the evidence that states the fact. It is trained on the operator's confirmations and rejections. A proposal with no span is rejected. A fact the evidence does not state stays a gap. The model version is stored on the proposal.
- The resolver is Python and the only writer of the change set: rows to insert, update, or retire. It resolves identity, aggregates, keeps every matched citation, flags conflicts, computes the cycle estimate, and applies the name guard. It refuses a result that fails the identity match or that mixes two different facts. It does not drop a citation because the sources disagree.

A new model version does not emit a change set until it is checked on compounds it was not trained on. The check fails when a span is not in the evidence, or when the proposal fills a fact the evidence does not state. Food numbers are not a training target: a zero is never filled by the model. Cycle arithmetic is not a model. An uncertain identity is not merged by the model. The model may attach a suggested match to that gap, and the resolver leaves the pair unmerged. Training records that enter this repository are the label and the span. The corpus stays outside, and the name guard rejects a training record that names a benchmark or a reference peptide app.

A fact is compared only after the sources are matched to the same peptide, exercise, or program. A failed match is a gap. It is not filled with a nearby record.

The change set contains one compound per resolved identity. A catalog page, a PubChem record, a PubMed study, or a community page attaches to that compound. It does not insert a second compound. The product import upserts by that identity. A later source updates the same compound. An operator-confirmed compound is not split and is not replaced.

Two records are the same compound only when they share a PubChem CID, the same CAS number, or the same InChIKey. A normalized name or a listed alias attaches to that compound when one of those keys already matches, or when the names normalize to the same name and no chemistry key contradicts it. Normalization changes case, whitespace, and hyphens. It does not treat a shared stem as identity: testosterone and testosterone enanthate stay two compounds when their keys differ.

A stack, a blend, and a comparison are not compounds. They reference compound identities. They do not create one. A record that might be the same compound, but shares no chemistry key and no exact normalized name, is not inserted and is not merged. The change set flags it. When the x-synth catalog snapshot already has that identity, the change set updates it and does not add a parallel compound.

A fact whose matched sources disagree is not merged. Each source value is kept, with an opaque source key, and the fact is flagged. A fact whose matched sources agree becomes one working value, and the change set records which keys agreed. No source wins by being first or by being newer. The working value does not hide the other values.

The backoffice shows that record. On each imported field of a compound, a food, a program, and an exercise, the operator sees every contributing value, not only the working one. Each value shows its class, its opaque source key, and the import time. A PubChem value also shows the CID. A scientific publication shows its title, journal, year, and public identifier. An x-synth value says it came from the imported snapshot. A reference peptide app is not named and has no address; the class and the opaque key are how the operator tells those sources apart. A key is not derived from a host name. The name guard rejects a key or a label that names a benchmark or a reference peptide app.

The same screen is the consistency analysis. It separates four outcomes. Agreement: the keys that produced the working value. Conflict: the same fact, the same unit, and the same kind, with different values, shown side by side. Gap: a failed identity match, a missing cycle input, or a food portion that was filled with the default. Distinct facts: plasma half-life and tissue duration are not shown as a conflict. A list, not only the open record, collects every open conflict, gap, and uncertain identity pair.

Confirming a value sets the working value. The other values stay visible and marked not chosen. A later import does not replace a confirmed value and does not remove the citations. The customer app does not show this analysis. The operator still cannot open a member's log.

The application lives outside this repository. The change set that enters the repository has no catalog-host name, no catalog-host address, and no raw page. A PubChem citation is named by its public identifier. A scientific publication is named by its title, journal, year, and public identifier. A citation taken from a reference peptide app carries its class and the extracted fact only. It does not carry that app's name, address, or a title that names it. An outside community page that is not one of those apps may keep its title. The confidential-name guard rejects the change set if any string names a benchmark or a reference peptide app. The ordered list of those apps lives in private project memory, not in this file.

x-synth is not read by this pipeline. Its tables, including the food table and the catalog of spec 006, are read through MCP during development. That read produces a snapshot. The product import applies the snapshot. The resolver may take the snapshot as one input when another source has the same fact. No role calls x-synth.

The peptide guide, which the x-synth ERP builds today by reading outside sites, moves into this same application.

- The main prose of a peptide comes from one catalog host, one page per slug. Further catalog hosts contribute a page per slug, a database card, or a table pair plus an encyclopedia. Reference peptide apps are not mentioned in this repository, the change set, the product, or a commit message. A host the owner adds later is another unnamed input of this same application.
- One further catalog host was added on 2026-12-06. The change set may take a compound's mechanism, half-life, route, dose range, and cycle length; a comparison's pair; and, from that host's stacks section, the stack records below. It does not take blog or account pages, ranked recommendation lists, affiliate blocks, or vendor offers. Looksmaxxing is not a product area: a compound filed there still contributes only the compound facts, not the instruction to run a stack. The product does not name that host.
- That stacks section was checked the same day. Its index listed 32 stack pages under six goal headings. A stack page states a cycle length, one or more phases with week spans, and, for each compound, a dose range, a frequency, a route, and a note. Those facts are aggregated. Each compound line attaches to the resolved compound as a community citation and stays even when another source disagrees. The stack is one grouping of those lines. It is not a compound. A line that fails the identity match is a gap on that stack, not a new compound. A goal heading page is an index, not a stack.
- The same pages also publish an editorial risk label, a score out of ten, an outcome illustration, a vendor block, and instructions to run the stack. None of those is imported. The illustration is not a measured result. A dose taken from a stack does not become the cycle level unless an operator confirms it, and it never becomes a member's dose or a protocol assigned to them.
- A half-life is compared only after the unit and the kind are the same. Plasma half-life and tissue duration are different facts. A dose range from this host is a cited note in the aggregate. It stays even when the other hosts disagree. It does not replace those other citations, and it does not become a member's dose.
- Its calculators are not the product's calculators. A formula that disagrees with a formula this product already specifies is flagged and not applied.
- PubChem and PubMed are always included. They are not a fallback, and a disagreement does not leave them out. PubChem contributes the chemical identity and any half-life it states. PubMed, through the eutils API, contributes every study matched to that peptide. Each matched scientific publication is itself a data source: a fact the public record states, including half-life, dose range, route, duration, or mechanism, enters the aggregate under that publication, even when it disagrees with the other sources. A fact the public record does not state is not invented. The publication is still mentioned. Each citation keeps its class: chemistry record, scientific publication, catalog page, or community report. A community report, including a biohacker report, is included and labeled community. It is not labeled as a scientific publication, and it is not dropped because a paper disagrees.
- The peptide record is that aggregate. The product mentions every matched citation. A scientific publication is mentioned by its title, journal, year, and public identifier, on the member-facing record and in the backoffice, including when its fact agrees with another source. Other citations of the same class, unit, and kind that agree may be shown once, with the keys that agreed. The backoffice still lists every value. No source is omitted for disagreeing. A dose stated by a publication does not become the cycle level unless an operator confirms it, and it never becomes a member's dose.
- A citation stores the identifier, the title, the year, the class, and the extracted fact. A scientific publication also stores the journal. It does not store the article body. Facts are taken from the public record only.
- DuckDuckGo's HTML results find outside pages about that peptide, including community and biohacker pages. Those pages differ per peptide. Each matched page joins the aggregate as a community citation, even when it diverges. The search is not followed into further links. The page is not copied. The note carries the informational notice required by constitution VI, and it never becomes a member's dose.

Each compound carries a cycle estimate, computed the same way x-synth computes one. The stored cycle-cost text is not imported. It is recomputed from the working dose, the frequency, the duration, the vial, and a reference unit price. The working dose is a protocol row or the common dose. A dose stated by a publication or a stack becomes that working dose only after an operator confirms it. A cited dose is not, by itself, a calculator input, and it never becomes a member's dose. The row is an estimate. It carries the constitution VI notice. It does not set a member's dose, it is not an offer, and it does not create an order or a checkout.

A level comes from a protocol row that has a numeric dose. When no such row exists, one Standard level is taken from the common dose and the frequency, and only when that dose parses. Levels are not averaged. Each level that can be computed becomes one row: the level name, the dose, the frequency, the day span, the vial size, the amount of substance, the vial count, the reference unit price, and the total. Rows that compute to the same numbers may be shown once.

The day span is read from the cycle text. A week is 7 days. A month is 30 days. A range stays a range. The amount of substance is the dose times the times per day times the days, in micrograms, with the low and the high ends kept apart. A milligram is 1000 micrograms. Daily is once. Twice daily is twice. Three times daily is three times. Every other day is one half. Weekly is one seventh, and twice weekly is two sevenths. A percent dose is not computed. An IU dose is converted only for somatropin and HGH 191, at 3 IU per mg, and for oxytocin, at 600 IU per mg. Any other IU dose is not converted.

The vial count is the amount divided by the vial content, rounded up. One listed vial size is that size. Several listed sizes are not added together. The reconstitution table supplies the content only when it is within 8% of the nominal mass. Otherwise the nominal mass is used. A level with no duration, no parsed dose, no parsed frequency, or no vial size is omitted and reported. A level that needs more than 800 vials is rejected and reported. No default length and no default price are invented.

The reference unit price is the selling price of that vial size on the x-synth snapshot, stored with currency USD, because that screen labels the figure US$. The variant code, the supplier, the stock, and the organization are not stored. When ten or more vials are needed and a second, lower reference price is present, that price is used for that end of the range and the row says which price was used. One price is used for every count when no second price exists. An operator-confirmed reference price survives the next import. A blend that has its own vial size gets its own estimate. The estimates of its components are not added on top.

The same arithmetic may be rerun for a vial the member already holds, and for a price the member typed. That result stays on the member. It is not written back to the compound.

### Catalog import

The food import applies the MCP snapshot of every Food Items row and upserts by that row's stable id, not by name. Each food keeps the imported numbers as an original snapshot. The values the diary and the screens use start equal to that snapshot and then receive only the improvements below. A later import refreshes the snapshot. It does not replace a value an operator has confirmed. The import does not call a model.

Checked on 2026-12-06, that table had 233 foods. 229 had no serving unit and no serving size. Three Portuguese names occurred twice: two pairs were the same numbers twice, and one pair was the same food with two English names. One row failed the calorie check below. Micronutrient zeros were common, including vitamin C on 161 rows, and a zero there is often true.

The improvement pass does only the following.

- Two rows with the same normalized Portuguese name and the same nutrient numbers collapse into one food. A second English name on that pair is kept as an alias. Rows that share a name and differ in any nutrient stay separate and are flagged.
- When the serving unit and the serving size are both empty, the working values become unit `g` and 100 g, marked as a default. The original snapshot stays empty. The default is not a measured portion, and it is not a scoop.
- A negative nutrient is cleared on the working value, marked as a gap, and reported. The original snapshot keeps the negative number.
- When calories differ from `4*protein + 4*carbohydrate + 9*fat` by more than 20% and more than 30 kcal, the food is imported, flagged, and left on the original numbers. It is not dropped. An operator accepts a correction. The seed does not invent one.

A null nutrient may be filled later by an operator, or by an estimate the operator asks for. A zero is not a null and is never filled. An estimate is stored apart from the original, labeled estimate, and shown as an estimate. It must match the schema, stay inside a published range, and pass the calorie check. Suplementos is a legal category. An unknown category is stored as Outros and flagged. Filling a null is a separate operator action, specified in spec 008. Until that action exists, nulls stay null and the operator types the number.

A customer does not add a shared food. An operator does. Confirmed working values survive the next import. The diary still copies the working nutrients at save time, so a later improvement does not rewrite a meal already logged.

Workout programs come from the training benchmark. Further sources are more collectors of the same pipeline and the same change set, each with its own source key. They do not get a second resolver.

The program change set is produced by the resolver. It carries, for each program, the source key, the external id, the title, the day labels, and for each exercise the name, the set count, the rep range, and the optional rest. It does not carry images, video, biographies, or long descriptions. A program that is another person's logged session, or a social post, is rejected. Only a published template is imported.

The import upserts by source key and external id. A program an operator has edited is not overwritten. Retiring a program hides it from the catalog. Routines already copied stay. An exercise named by a program is created in the shared library when the normalized name is new. The row stores the name and, when the file has them, the primary muscle and the equipment. It stores no media. An exercise with no primary muscle stays out of the muscle-volume chart until an operator sets one. The confidential-name guard rejects the file if any string names the benchmark. Video demonstration stays out of scope until the owner supplies media this product has the right to ship.

A member does not publish a routine back into the shared catalog.

### Delivery order

1. The owner accepted this decision on 2026-12-06, including the amendments in this file.
2. Spec 007 (weight training, including the program change set) and spec 008 (nutrition) are written, with acceptance criteria, and are In Review. They wait for the owner's approval. Spec 006 gains the food snapshot only inside that approval, and its import does not connect to x-synth. Accepting this decision also amends spec 006 FR-005: the computed cycle estimate is stored, and the raw cycle-cost text, variants, stock, markups, supplier, and organization are still not stored. The member's own rerun of that estimate, and the citations on the member-facing record, are 001/FR-050 and 001/FR-051. The public product page follows them in 005/FR-025. Spec 003 gains the backoffice provenance and conflict view for catalog records. The pipeline stays outside the repository. x-synth is read through MCP.
3. After those specs are Approved, the work is two new milestones, after M6 in sequence and able to start once M1 has the application package and the database roles: training, then nutrition. The rename task is its own issue and does not ride inside either milestone.
4. Linear issues are opened at step 3, in team `XNU`. They are not opened before specs 007 and 008 are Approved.

## Findings and mitigations

| Finding | Mitigation in this decision |
| --- | --- |
| x-synth keeps the diary and the workout log only in the browser, so a lost device loses the record and another device never sees it | Server records only. No health data in browser storage. The draft session is a server row with a 24-hour lifetime |
| The x-synth workout log has no exercise, set, rep, or load | Training is a new model. Those rows are not imported |
| A model-filled nutrient can be wrong and then becomes a health record | The import does not call a model. A zero is kept, because it is often true. Only a null can become an estimate, and only when an operator asks, with the range check, the calorie check, and an estimate label. The original snapshot is kept. History copies the working nutrients at save time |
| The enrichment category list in x-synth omits Suplementos | Suplementos is a legal category. An unknown category becomes Outros and is flagged |
| Amino acids and collagen look like extra protein | They are detail. They are not added to the protein total |
| Carbohydrate math can go negative | Carbohydrate is clamped to 0 and the target is marked inconsistent |
| Scoop and unit quantities have no mass | The entry is rejected until the serving size in grams exists. Grams are canonical |
| x-synth dates the diary in UTC, so the day flips for a negative offset | The group time zone decides the local day |
| The Navy, Deurenberg, Jackson-Pollock, and Mifflin equations do not cover every sex value, and the profile allows `other` | No rate and no body-fat number unless the inputs that formula needs are present. `other` does not get mapped to `male`. Each body-fat formula is absent when its own inputs are missing |
| Treating one body-fat formula as the truth, or using Deurenberg to fill a missing skinfold or a missing Navy measurement | Every formula that has its inputs is shown and labeled. None replaces the others. None invents a number |
| Profile activity levels do not match the five x-synth factors | Nutrition keeps its own factor. The profile enum is unchanged. The default map is fixed above |
| Profile goals are free text | The calorie goal is a separate nutrition setting with editable numbers |
| Weight already has a record per member per day | Training and nutrition write that record. They do not add a weight table |
| A group owner can see another adult's health data if logs are household-scoped | Logs stay member-scoped. The owner sees an adult's diary or sessions only when that adult turns sharing on. The default is off |
| A member without an account includes a dependent who may be a child | No training log and no nutrition log for a member without an account |
| Showing the next load is a prescription | Constitution VI. The previous set is history. A suggested next load becomes a routine target only when the member accepts it. It does not write a session. The Epley estimate never sets the next load. A program is a template the member copies, with the same informational notice as the rest of the product |
| A public food, exercise, or program page would index copied or unverified material | The pages exist before launch so the process and the screens can be reviewed. The owner required them to be reachable without an account, which reverses a login gate. They send `noindex` and they are not in the sitemap. Until launch they show every kind of value, labeled. At launch they show only operator-confirmed values. No benchmark name, no reference-app name, no raw page, and no media. A program page is title and structure only. Turning the launch switch on or off requires the password again and writes an audit record |
| A feed comment or a follow request would be abused, or a directory would list members | The author deletes any comment on their post. A follow starts only from a code the author shares, and a revoked person needs a new code. Comments are escaped plain text. Follow requests and comments use the existing rate limits. There is no member search and no ranking count |
| A feed post or a comment would publish a load, a meal, or a measurement | The member publishes one completed session at a time. The post omits load, rest, plates, meals, and measurements. Only accepted followers see the post, the short text comment, and the reaction. There is no ranking count |
| Copying the benchmark's videos, descriptions, or another person's workout takes content this product does not own, and can take someone's training log | The import keeps title and structure only. No media and no long text. Logged sessions and social posts are rejected. The extractor and the raw export stay outside the repository. The name guard rejects the benchmark's name |
| A later program source would need a new model | One importer. A new source is a new source key |
| Re-importing programs would clobber an operator edit, and retiring one would delete a member's plan | Upsert by source key and external id. Operator-edited programs are left alone. A started routine is a detached copy |
| Personal records compared across members leak health data | Records and volume use only that member's history. No leaderboard. The feed does not carry a record |
| Rest and plate data kept only on the device would be lost, and storing them in the browser would break constitution VI | Both are fields of the server session. Export and account deletion include them. Application logs do not |
| An abandoned gym session would distort history | Drafts are excluded from history and deleted after 24 hours |
| A catalog edit would rewrite past meals | The diary stores the scaled snapshot |
| Re-seed would clobber an operator edit, and upsert by name would merge two different foods or keep exact duplicates | Upsert by the x-synth row id. Confirmed working values are left alone. Exact twins collapse. Same name with different nutrients stays as two foods and is flagged |
| A food that fails the calorie check would disappear, and 229 foods have no portion | The food is imported and flagged. Empty portion becomes 100 g, marked as a default, so the diary can log it. The original empty portion stays in the snapshot |
| Filling every zero micronutrient would invent nutrients that are truly zero | The improvement never replaces a zero. It only fills a null, and only through the operator estimate action |
| Operators editing foods could read customer diaries | The backoffice reaches the shared catalog only |
| Meal and load lines in logs become a health-data leak | Those fields are not logged |
| Renaming the repository, the scope, and Linear in the same change as the features breaks the current milestones | The product name and host are decided here. The rename is a separate issue after acceptance |
| Opening Linear issues before the new specs are Approved builds a backlog nobody approved | Issues wait until specs 007 and 008 are Approved |
| Naming the training benchmark in the repository breaks constitution IX | The name stays in private project memory. This file states the behavior. The pipeline stays outside the repository, and the change set is rejected if it contains the name |
| An extractor that writes the product database can leave a partial load and would ship source credentials into production | The resolver emits a change set and does not open the product database. It is not a production job. The product import applies the set |
| Two sources disagreeing, with one silently winning, would hide a bad value | Disagreement keeps every source value and flags the fact. Agreement is the only automatic working value. The backoffice shows every value, the keys that agreed, and the conflict beside the working value |
| A client for x-synth inside the pipeline would duplicate the MCP read and drift from it | x-synth has no collector. MCP produces its snapshot. The resolver may consume that snapshot and does not call x-synth |
| Two roles each choosing a working value would disagree, and a model would invent a fact the page does not state | Only the resolver writes the change set. A proposal without a span in the evidence is rejected. Food numbers, cycle arithmetic, and identity merges are not training targets |
| Comparing two pages that are not the same peptide would invent a consistent fact | Sources are matched on identity first. A failed match is a gap, not a merge |
| The same compound on another host, or under another slug, would be exported twice | One compound per resolved identity, upserted on that identity. A source attaches. It does not insert a twin. A stack, a blend, and a comparison do not create a compound |
| Merging on a shared name stem would collapse two substances, and an uncertain pair would be merged anyway | PubChem CID, CAS, or InChIKey decides. A shared stem is not identity. No shared key and no exact normalized name means the pair is flagged and left unmerged |
| Keeping only the value the catalog hosts agree on would hide PubChem, PubMed, and community reports | PubChem and PubMed are always in the aggregate, and so is a matched community report. Disagreement does not remove a citation. Each citation keeps its class |
| A community or biohacker report shown next to a trial would be read as a clinical study, or as a dose to take | The class is stored and shown. Community is not labeled as a scientific publication. No citation sets a member's dose |
| Copying papers and pages to "include every study" would store text this product does not own | A scientific publication is mentioned by title, journal, year, and public identifier. The body is not stored. A fact is taken only from the public record |
| A matched paper would be only a bibliography line, so the fact it states never enters the check | The publication is a data source. A fact it states is kept under that publication, even when it diverges. A fact it does not state is not invented, and the publication is still mentioned |
| A paper's dose would silently become the cycle estimate | The cycle level changes only when an operator confirms that dose. The publication stays mentioned either way |
| A search result about dose would become a prescription, or a crawl of the whole web | DuckDuckGo finds pages about that peptide and stops. No further links. Each matched page is a community citation in the aggregate. It does not set a member's dose |
| Naming a reference peptide app would publish the guide pipeline | None of those apps is mentioned in the repository, the change set, the product, or a commit message. The list stays in private project memory. The name guard rejects the change set. PubChem and PubMed stay, named by their public identifiers |
| A catalog host publishes affiliate offers, ranked lists, and instructions to run a stack | Those blocks are not imported. Dose text stays a cited note in the aggregate. Looksmaxxing is not a product area. The host is not named |
| A stack page mixes the dose table with a risk grade, a score, an outcome picture, and a vendor offer | The cycle length, phases, dose range, frequency, route, and note are aggregated as community citations. The grade, the score, the picture, and the vendor block are not imported |
| Importing a stack as a plan, or creating a compound from a line that does not match, would assign a protocol or duplicate a substance | The stack is a grouping, not a compound and not an assigned protocol. A line attaches only after identity match. A failed match stays a gap on that stack. A stack dose becomes the cycle level only when an operator confirms it |
| Plasma half-life and tissue duration would be compared as one number | The kind is part of the fact. Different kinds are not merged |
| Importing the whole site would pull an unrelated blog and a macro formula that replaces the nutrition target | `/pages/` is excluded. A calculator that disagrees with a formula already specified is flagged and not applied |
| Copying the stored cycle-cost text would import shop codes and present a price as an offer | The estimate is computed. The stored text is not imported. No variant, stock, markup, supplier, or organization is stored. The figure is labeled an estimate and is not an offer |
| A missing duration, or an unparsed dose, would be filled with a default cycle | That level is omitted and reported. No default length and no invented price |
| Adding every listed vial size, or trusting a reconstitution total far from the label, would invent a quantity | One listed size is used. Several sizes are not summed. Reconstitution content is used only within 8% of the nominal mass. A level that needs more than 800 vials is rejected |
| A blend total that also adds its components would count the same substance twice | A blend with its own vial is estimated alone. Component estimates are not added on top |
| The cycle figure would be read as the member's dose or as a checkout price | Constitution VI. It does not set a dose, create an order, or open a checkout |
| Naming a source in the backoffice so the operator can see where a value came from would publish a reference peptide app | The field shows the class, an opaque key that is not a host name, and a public identifier only for PubChem or PubMed. x-synth is named as the imported snapshot. The name guard rejects a key that names a reference app |
| A confirmed value would erase the conflicting citations, so the analysis disappears | Confirmation sets the working value. The other values stay visible and marked not chosen. A later import does not remove them |

## Consequences

- Spec 002 does not grow this behavior except the rate limits and the re-authentication those specs already require. Spec 004 grows only by the schemas of the new stored records, written before those records are persisted. Accepting this decision amends spec 006 for the computed cycle estimate, spec 003 for the provenance view, spec 001 for the member cycle estimate and the citations, and spec 005 for the public citation list. Specs 007 and 008 carry training, nutrition, the feed, and the public food, exercise, and program pages, so the current milestones stay reviewable.
- The customer app gains two areas that are health data, with the same deletion, export, and encryption duties as the dose history.
- The food import adds the MCP snapshot to spec 006 when 008 is approved. It does not connect the running product to x-synth. Each food keeps the imported numbers beside the working values, so an improvement can be reviewed without losing the source number. The peptide change is the computed cycle estimate only.
- The peptide guide, the program catalog, and any later source are one pipeline run in development. The product only applies its change set. A collector may be a separate process, and another language only when Python lacks the library. A second resolver is rejected: two judges would normalize the same fact twice and disagree.
- Public food, exercise, and program pages exist before launch and are not indexed. Search-engine coverage of those catalogs waits until launch, and then only operator-confirmed values are on the page.
- Program import makes the training catalog depend on a private extractor. A source can be added later without a domain change. The first source is still one external catalog, so a takedown is a retire action, not a schema change.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Import the x-synth workout log and extend it | It has no set, rep, or load, and it is stored only on the device |
| Keep the diary in the browser, as x-synth does | A health record that exists on one device fails constitution VI and decision 0005 |
| Let a customer create a shared food by name and fill it with a model | A wrong estimate would enter the catalog every member uses |
| Copy the x-synth food table and leave it unchanged | The owner required it to be improved. As checked on 2026-12-06, 229 of 233 foods had no portion, and three names were duplicated |
| Replace zeros and mismatched calories with a model during the seed | A zero is often the right value, and a silent correction destroys the imported number |
| Use Deurenberg whenever a skinfold or a Navy measurement is missing | The owner required every common formula, each only when its own inputs exist. Deurenberg does not fill a gap in another formula |
| Fold training and nutrition into M1 | It delays the foundation and mixes unapproved behavior into approved specs |
| Rename the repository now | It collides with the open milestones and does not, by itself, deliver the new behavior |
| Keep food and program pages off the public site until a later spec | The owner required the pages now, before launch, for review. Indexing stays off until launch, and launch shows only confirmed values |
| Leave the feed, comments, and the next-load suggestion out of this decision | The owner required the feed and a load suggestion. The post omits health numbers, followers are accepted, and the suggestion does not write a session |
| Keep the rest timer and the plate calculator on the device only, and start the bar at 20 kg | The owner required both aids to be stored with the session, and the bar to start at 10 kg. The member can change the bar weight. The stored fields are server records, included in export and deletion, and absent from application logs |
| Write a short original program list instead of importing | The owner required the programs to be extracted from the benchmark, with other sources added later |
| Keep a member's routine linked to the catalog program | A catalog edit or a takedown would rewrite or delete training the member already started |
| Let the pipeline connect to the product database | A partial write would be hard to replay, and source credentials would sit next to production |
| Write a client for x-synth inside the pipeline | The owner required that app to be read through MCP |
| One Rust application for the whole job | The owner required a trainable extractor. The training libraries are Python |
| One model that also resolves conflicts and identity | A model must not choose the working value, fill a food number, or merge an uncertain pair |
| A different language for every source site | That splits the judge. Another language is only a collector that lacks a Python library, and it writes evidence, not a change set |
| Copy a reference peptide app whole, including stacks as plans to run | The import keeps facts and cited ranges in the aggregate, not the instruction to run a stack, and it does not mention the app |
| Import the stacks section as member protocols | The pages tell the reader to run the stack. The cited table is aggregated. The instruction, the risk grade, the score, and the vendor block are not |
| Use PubChem and PubMed only when the catalog hosts have no half-life | The owner required every matched study to be mentioned, including when it diverges, and including community reports |
| Keep a scientific publication as an identifier with no extracted facts | The owner required publications to be a data source and to be mentioned |
| One compound row per source page | The owner required the export to guarantee the same compound is not duplicated |
| Leave cycle cost out, as spec 006 FR-005 requires | The owner required each compound to carry the same cycle estimate as x-synth: quantity and cost |
| Show reference peptide app names in the backoffice so provenance is obvious | The owner required those apps not to be mentioned. Provenance is the class, the opaque key, and the public identifier where one exists |
