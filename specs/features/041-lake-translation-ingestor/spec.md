# Spec 041: Lake translation ingestor

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-28
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [034](../034-catalog-data-lake/spec.md); [039](../039-lake-gap-crawlers/spec.md); [005](../005-public-site/spec.md) FR-023; [032](../032-language-en-pt/spec.md); [decision 0053](../../decisions/0053-catalog-data-lake.md); [decision 0071](../../decisions/0071-lake-qwen-data-enhancement.md); Linear XNU-476

> Owner request of 2026-12-27: an ingestor must complete translation gaps. Untranslated catalog data is in scope, whether the missing or untranslated side is English or Portuguese. Spec 032 is the language selector of the site and the customer area. Spec 039 fills glycemic-index gaps. Spec 040 is already used by professional domain clinics on another worktree. This spec is 041. The owner then wrote: use Qwen; this is the first continuous catalog-data enhancement job that uses Qwen. The owner then wrote: train a Qwen for this. The owner then wrote: a Go service will manipulate Qwen, scan the data, and close gaps, and it must be able to start and stop. The owner then wrote: that service must be controlled and managed in the UI. The owner then wrote "aprovado" on 2026-12-27.

## 1. Problem

The catalog already stores many texts in two languages, and the public site refuses to publish a product, article, or glossary term that has a text in one language only (005/FR-023). The committed seed still holds untranslated catalog data.

The glossary import has 35 terms. Each term and each definition is Portuguese. The English term and the English definition are absent.

The exercise library has 152 exercises. Each name is Portuguese and English. The steps, tips, and mistakes are Portuguese only.

The compound seed has 72 records. On 71 of them the Portuguese category name is the same English text as the English category name.

The peptide guide holds 4,472 text pairs. 13 pairs have Portuguese and no English. 5 pairs have English and no Portuguese. 1,850 pairs are empty on both sides. An empty pair is a content gap, not a translation gap.

Food names in the seed of 233 foods and 214 ketogenic foods already have both names. Those rows are not translation gaps.

Today no lake job reads these gaps and writes the missing language. Spec 039 crawls a missing glycemic index. It does not translate.

## 2. Goals

- A translation ingestor reads a lake export and lists every translation gap.
- A translation gap is catalog text that exists in one language and is missing in the other, or catalog text whose Portuguese field still holds the English text.
- The ingestor writes a pending finding for each gap. The finding proposes the missing language. It does not write the product database.
- The finding keeps the source text that already exists. The proposed translation does not replace that source text.
- A judge flags each new finding and does not approve it and does not reject it.
- A person approves or rejects each finding on the lake console.
- A Go service scans the lake export, calls local Qwen, and writes a pending finding for each translation gap it can propose.
- The owner starts and stops that service from the lake console. The console shows progress, remaining gaps, findings, and whether Qwen is ready.
- The product catalog stays unchanged in this spec.
- Translation is the first continuous catalog-data enhancement job. That job, and later enhancement jobs that need a model, use local Qwen on the Mac.
- The Qwen used for this job is fine-tuned on catalog English and Portuguese pairs before the live run.

## 3. Non-goals

- The language selector of spec 032.
- Translating text a person typed: notes, diary entries, assessment answers, recipes written by an operator.
- Filling a field that is empty in both languages.
- Translating a scientific name, a slug, a number, a unit, or a citation title that is the published source title.
- Writing the product database, publishing a page, or promoting a release.
- A hosted translation service.
- A translator that is not local Qwen.
- Reading the customer zone.
- Batch approval.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | Start and stop the Go translation service from the console, watch progress, and see remaining gaps |
| Catalog editor | Operator | Approve or reject each proposed translation |
| Translation ingestor | Go lake service | Scan the export, call local Qwen, write pending findings, and stop when the console asks |
| Finding judge | Flags a finding | No approval and no rejection |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: glossary term with Portuguese only

1. The export holds glossary term `aminoacido` with Portuguese term and definition, and with no English term and no English definition.
2. The owner starts the Go translation service from the console.
3. The run writes pending findings for the missing English term and the missing English definition.
4. Each finding keeps the Portuguese source text.
5. The judge flags each finding. The finding stays pending.
6. The editor approves one finding on the console.
7. That finding becomes lake evidence. The product glossary stays unchanged.

### Scenario 2: guide text with English only

1. A peptide-guide text has English and no Portuguese.
2. The ingestor writes a pending finding that proposes the Portuguese text.
3. The English source text stays on the finding.

### Scenario 3: Portuguese field that still holds English

1. A compound category has the same English text in the English field and in the Portuguese field.
2. The ingestor treats the Portuguese field as untranslated.
3. The finding proposes a Portuguese category name. The English field stays.

### Scenario 4: both languages empty

1. A guide text is empty in English and empty in Portuguese.
2. The ingestor writes no translation finding for that pair.
3. The quality report may still list the empty field. This spec does not invent the missing content.

### Scenario 5: reject without a reason

1. The editor tries to reject a translation finding and leaves the reason empty.
2. The console refuses. The finding stays pending.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A translation ingestor reads catalog translation gaps from a lake export and writes findings. It does not write the product database, does not publish, and does not store a secret. | Must |
| FR-002 | A translation gap is a catalog text field that has usable text in one language and no usable text in the other, or a Portuguese field whose text is the same as the English field of that record. A field empty in both languages is not a translation gap. | Must |
| FR-003 | The first families are glossary terms and definitions, exercise steps, tips and mistakes, peptide-guide texts, compound category names, and food category names. A later family uses the same finding path. | Must |
| FR-004 | Each finding names the record, the field, the source language, the target language, the source text, and the proposed translation. The source text is the text already in the export. The finding is born `pending`. | Must |
| FR-005 | The ingestor does not overwrite a target field that already holds a different translation. It does not invent content for a field empty in both languages. A scientific name, a slug, a number, and a unit are not translated. | Must |
| FR-006 | A finding judge scores each pending translation finding. It records a flag: `accept-candidate`, `flagged`, or `hold`. It does not approve the finding and it does not reject the finding. The finding stays `pending` until a person decides. | Must |
| FR-007 | A signed-in owner or catalog editor approves or rejects each pending translation finding on the lake console. Rejection requires a reason. Approval records the person and the time. A rejected finding does not become evidence. An approved finding becomes lake evidence. The product catalog does not change. | Must |
| FR-008 | The lake console starts the translation ingestor with a named Portuguese button on the loaded export. The console shows the translation findings on their own Tradução tab, not beside food findings. The console, the ingestor, and the judge stay separate processes. | Must |
| FR-013 | A Go lake service scans the loaded export for translation gaps, calls local Qwen, and writes a pending finding for each gap it can propose. The console starts that service and stops it. Stop keeps findings already written and does not stop the console. Stopping the console does not stop the service. While the service works, the console shows the current record, records done, records queued, findings written, and gaps recorded. Those numbers update on the open screen. The console also shows remaining translation gaps, the findings, and whether the trained Qwen is ready. A second start is refused while the service is working. Every write asks for confirmation. | Must |
| FR-014 | Before the live translation run, local Qwen is fine-tuned on catalog English and Portuguese pairs already in the lake. Training uses no customer record. Weights stay on the Mac and do not enter the repository. A held-out catalog pair is used to check the trained model. The console refuses to start translation when that trained model is missing. | Must |
| FR-009 | The ingestor, the judge, and the console never read the customer zone. | Must |
| FR-010 | Each translation run writes its own immutable directory. A run without a complete manifest is quarantine. A second run with the same inputs does not duplicate a finding that already has a decision. | Must |
| FR-011 | When the ingestor cannot propose a translation, the target stays empty and the run records a gap with a reason. | Must |
| FR-012 | The translation ingestor proposes the missing language with local Qwen on the Mac. The lake process does not load the model. It calls the local Qwen service on loopback. A later catalog-data enhancement job that needs a model uses that same local Qwen path. A code model and a review model are refused for translation. If local Qwen is not available, the run refuses to start. The finding stays `pending` until a person decides. | Must |

### Acceptance criteria

- **AC-001.1** — Given a lake export whose glossary term has Portuguese and no English, when a translation run finishes, then a pending finding names that term, the field, the Portuguese source text, and a proposed English text, and the product glossary is unchanged.
- **AC-002.1** — Given a guide text that has English and no Portuguese, when the ingestor runs, then a pending finding proposes the Portuguese text and keeps the English source text.
- **AC-002.2** — Given a compound category whose Portuguese field holds the same English text as the English field, when the ingestor runs, then a pending finding proposes a Portuguese category name.
- **AC-002.3** — Given a guide text empty in both languages, when the ingestor runs, then no translation finding is written for that pair.
- **AC-003.1** — Given the exercise library in the export, when the ingestor runs, then a Portuguese step with no English step becomes a pending finding.
- **AC-004.1** — Given a finished translation run, when a finding is read, then it has record id, field, source language, target language, source text, proposed translation, and state `pending`.
- **AC-005.1** — Given a glossary term that already has a different English term, when the ingestor runs, then that English term is not replaced.
- **AC-006.1** — Given a pending translation finding, when the judge runs, then the finding stays `pending` and the judge writes no approval and no rejection.
- **AC-007.1** — Given a pending translation finding, when the editor approves it on the console, then the state is `approved` and lake evidence exists.
- **AC-007.2** — Given a pending translation finding, when the editor rejects it with a reason, then the state is `rejected` and no evidence row exists.
- **AC-007.3** — Given a pending translation finding, when the editor rejects it with an empty reason, then the console refuses and the state stays `pending`.
- **AC-008.1** — Given a signed-in console with a loaded export, when the editor starts translation from that export, then the button names that action, the ingestor runs as its own process, and the console stays usable.
- **AC-009.1** — Given a customer-zone directory beside the lake, when the ingestor runs, then that directory is not read.
- **AC-010.1** — Given a translation run that already decided a finding, when the same inputs run again, then that decided finding is not written again.
- **AC-011.1** — Given a gap for which no translation is proposed, when the run finishes, then the target stays empty and the run records a gap with a reason.
- **AC-012.1** — Given local Qwen is available, when a translation run proposes a missing language, then the proposal comes from that local Qwen service and the finding stays `pending`.
- **AC-012.2** — Given local Qwen is not available, when the owner starts translation, then the console refuses and no translation run starts.
- **AC-012.3** — Given only a code model or a review model, when the owner starts translation, then the console refuses.
- **AC-013.1** — Given a signed-in console with a loaded export and no translation working, when the editor confirms start, then a separate Go service starts, the console answers at once, and the scan is not run inside the console process.
- **AC-013.2** — Given that service still working, when the editor confirms stop, then the service stops, findings already written stay, the console stays up, and the screen says no translation is working.
- **AC-013.3** — Given a service that has scanned records and written findings, when the editor watches the console, then the screen names the current record and shows records done, records queued, findings written, and gaps recorded, and those numbers change without a manual refresh.
- **AC-013.4** — Given a signed-in console, when the editor opens the panel, then start and stop of the translation service are distinct named Portuguese buttons, and the screen shows remaining translation gaps and whether the trained Qwen is ready.
- **AC-013.5** — Given a translation service that is working, when the editor tries to start it again, then the console refuses.
- **AC-013.6** — Given a pending translation finding, when the editor opens the finding list or that finding, then the screen shows the family, the record name, the source text, and the proposed translation.
- **AC-013.7** — Given an exercise whose steps are Portuguese only, when the editor opens that exercise on data, then the Portuguese steps are visible.
- **AC-014.1** — Given catalog pairs held out from training, when the trained Qwen is checked, then the check uses those held-out pairs and writes no customer record.
- **AC-014.2** — Given the trained translation model is missing, when the owner starts translation, then the console refuses.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The console pages of this spec meet WCAG 2.1 AA and use the Laboratório escuro tokens. | Keyboard, contrast, and name checks on the real pages |
| NFR-002 | The ingestor binds no public port and opens no product database. | Start refuses a non-loopback address; the process holds no product database credential |
| NFR-003 | The name guard rejects a finding, a judgment, or a decision that names a forbidden reference. | Guard test |
| NFR-004 | A translation run stays inside the lake process budget of two threads and 384 MiB. | Process limits already set by the lake command |
| NFR-005 | Continuous integration uses a local fixture. It does not call Qwen and does not call a hosted translation service. | CI job |
| NFR-006 | A write on the console asks for confirmation. Identity comes from the local session. | Console test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Translation gap | Catalog text present in one language and missing in the other, or a Portuguese field that still holds the English text |
| Source text | The catalog text that already exists and is being translated |
| Proposed translation | The text the ingestor offers for the missing or untranslated language |
| Finding | One pending proposal for one record, field, and target language |
| Judgment | The judge's flag on a finding; not a decision |
| Decision | A person's approval or rejection of a finding |
| Evidence | An approved finding the lake may keep; not a product write |

Finding fields: finding id, record id, family, field, source language, target language, source text, proposed translation, state, judgment.

Gap reasons: `no-proposal`, `both-empty`, `already-translated`, `guard`.

States: `pending`, `approved`, `rejected`.

Languages: `en`, `pt`.

## 9. Health data and privacy

- **Data involved:** catalog texts already in the lake export. No customer record.
- **Who can see it:** the owner and a catalog editor on the local console.
- **Retention and deletion:** findings stay in the immutable run directory. The customer zone is not read.

## 10. Edge cases and errors

- A food name that already has Portuguese and English is left alone.
- A scientific name is left alone.
- A citation title stays the published title.
- An operator-confirmed translation stays. A later run does not replace it.
- A finding whose proposed translation matches a forbidden name is refused by the guard.
- Stopping the console does not stop a translation run. Stopping the run does not stop the console.

## 11. Open questions

None. Owner defaults of 2026-12-27:

- The ingestor writes pending lake findings. It does not write the product database. A person approves or rejects each finding, as in spec 039.
- The proposed translation may be produced from the source text already in the export. It is not a published fact until a person approves the finding.
- A Portuguese field whose text equals the English field is untranslated, even when the Portuguese field is not empty.
- A field empty in both languages stays a content gap. This ingestor does not fill it.
- The first families are glossary, exercise instructions, peptide-guide texts, compound category names, and food category names.
- Translation runs on the Mac as a lake worker. No hosted translation service.
- Use Qwen. This is the first continuous catalog-data enhancement job that uses Qwen. Local Qwen on the Mac is the translator. The finding stays pending until a person decides.
- The owner wrote "aprovado" for this spec and for the console UX plan.

## 12. Findings and mitigations

| Finding | Mitigation |
| --- | --- |
| Spec 032 switches the language of the screens and does not fill missing catalog text | This spec fills catalog translation gaps. Spec 032 stays the selector |
| Spec 039 fills glycemic-index gaps and does not translate | Translation is a separate ingestor and a separate finding family |
| A generated translation could be published as if it were a sourced fact | FR-007: approval writes lake evidence only. The product catalog stays unchanged |
| Copying English into the Portuguese field hides the gap | FR-002: equal English and Portuguese text is a translation gap |
| Filling a field empty in both languages would invent content | FR-005 and AC-002.3: both empty is not a translation gap |
| A lake job that wrote the product database would break 034 | FR-001 and FR-007: no product write |
| Spec 040 is already used on another worktree | This spec is 041 |
| The Mac currently holds Qwen code and review models, not a general Qwen | FR-012 and AC-012.3: translation refuses those models. The live run uses a general local Qwen. The lake process stays inside 384 MiB and calls Qwen on loopback |
| A Qwen proposal could be treated as a published catalog fact | FR-007 and FR-012: the finding stays pending until a person decides. The product catalog stays unchanged |
| A Go scan that the owner cannot start, stop, or watch would hide the enhancement job | FR-013: the console starts and stops the Go service and shows live progress, remaining gaps, and Qwen readiness |
| An untrained Qwen would propose catalog translations without a catalog check | FR-014: fine-tune on catalog pairs, hold out a check set, refuse start when the trained model is missing |

## 13. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created from the owner request of 2026-12-27. Awaiting owner approval. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner answered the open question: a free translation service, or Qwen if possible, or a cheap efficient model. Default recorded: local model on the Mac. Spec stays In Review. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner wrote: use Qwen; this is the first continuous catalog-data enhancement job that uses Qwen. FR-012 added. Spec stays In Review. | Cursor for Eduardo Almeida |
| 2026-12-27 | Owner wrote: train a Qwen; a Go service scans data and closes gaps, with start and stop; the UI controls and manages that service. FR-013 and FR-014 added. Spec stays In Review. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprovado". Status Implementing. AC-013.6 and AC-013.7 added. | Eduardo Almeida |
| 2026-12-28 | Spec 046: translation findings live on Tradução, not beside food findings. FR-008 amended. | Cursor for Eduardo Almeida |
