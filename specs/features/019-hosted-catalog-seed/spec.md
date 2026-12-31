# Spec 019: Hosted catalog seed

- **Status:** Implementing
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-30
- **Related:** 006 (seed and catalog import), 008 (nutrition), 017 (ketogenic foods), 010 (toolchain), decisions 0002, 0022, 0031, 0035, 0041 and 0054, XNU-214, XNU-289, XNU-315, XNU-348

> The owner asked on 2026-12-19 that whenever the seed files change on `main`, CI/CD must
> update the remote database. Spec 006 already says the owner runs the seed against
> production and that production receives the catalog only. This slice makes that refresh
> automatic after `main` is green. It adds no new catalog content.
>
> Amendment 2026-12-25 (XNU-348). After the exact-twin collapse of 008/FR-011, the public
> food list shows one row per surviving food. The public count is that surviving row
> count. The surviving food keeps a confirmed glycemic index and that index's source
> rank. If both twins have a confirmed glycemic index and those values agree, the
> surviving food keeps that shared number and its source rank. If those agreeing
> confirmed indexes have different source ranks, the higher source rank stays. If both
> twins have a confirmed glycemic index and those values disagree, the field stays
> empty until an operator confirms one value. That hold is not filled by a later
> source or by a later exact twin with an unconfirmed index. If neither is confirmed,
> the surviving food takes the glycemic index of 023/FR-003 and that index's source
> rank. The owner approved this amendment on 2026-12-25. Implementation and acceptance are tracked under XNU-358.

## 1. Problem

The hosted site reads the remote database. Publishing a new `main` commit updates the
code, but it does not write catalog rows. Spec 017 added 218 foods to the committed seed,
and the hosted food list stayed at 233 until someone ran the seed by hand. The next seed
change would repeat that gap.

## 2. Goals

- After `main` is green, if the committed seed inputs changed since the last successful
  remote refresh, the remote database that serves the hosted site receives the same
  catalog the seed command writes.
- The first green `main` run after approval refreshes that remote catalog even when the
  commit itself changes no seed file.
- A failed remote refresh is retried on the next green `main`, even when that later
  commit changes no seed file.
- The refresh applies pending migrations first, then the seed.
- Production still creates no test account and no demo health row.
- A seed change that fails leaves the previous catalog readable and fails the pipeline.

## 3. Non-goals

- Changing what the seed imports. Specs 006, 008, 015, and 017 still own that.
- Creating demo accounts, operators, or health records on the remote database.
- Deploying the site, the apps, or the API. That remains a separate publish step.
- Running the remote seed from a pull request, from `dev`, or from a laptop as the
  standing path.
- Running this job on two providers for one commit. The active provider of spec 026 runs it.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Approves `main` and the hosted catalog | The hosted site shows the committed catalog after a seed change lands on `main` |
| Engineer | Lands a seed change | The pipeline reports whether the remote refresh ran, skipped, or failed |

## 5. User scenarios

### Scenario 1: A seed file changes on main

1. A commit on `main` changes a committed seed input.
2. The required checks of that commit succeed.
3. The pipeline migrates the remote database and runs the seed with production rules.
4. The hosted food list shows the new foods.

### Scenario 2: Main changes without a seed change

1. A successful remote refresh is already recorded, and its seed inputs still match.
2. A later commit on `main` changes only application code.
3. The required checks succeed.
4. The remote seed job does not write the catalog.

### Scenario 3: The remote seed fails

1. A seed change on `main` is green.
2. The remote database refuses the migration or the seed.
3. The pipeline fails. The hosted site keeps serving the catalog it already had.
4. The next green `main` retries the remote refresh, even when that commit changes no
   seed file.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | When `main` is green and a committed seed input changed since the last successful remote refresh, the pipeline must migrate the remote database and run the seed against it. | Must |
| FR-002 | The remote seed must use the production rule of 006/FR-014 and 006/FR-023: catalog only, no test account, and no demo health row. | Must |
| FR-003 | When `main` is green, a successful remote refresh is recorded, and no committed seed input changed since that refresh, the pipeline must not write the remote catalog. A failed previous refresh is not a skip: the next green `main` retries. When no successful remote refresh is recorded, the first green `main` run migrates and seeds the remote database even when that commit changes no seed file. | Must |
| FR-004 | The remote refresh must run only on `main`, and only after the same required checks that already gate `main`. | Must |
| FR-005 | A missing remote credential, a failed migration, or a failed seed must fail the job and must not print the credential. | Must |
| FR-006 | After a successful remote seed, the hosted public food list must be able to show the new rows within the site's existing refresh bound. After the exact-twin collapse of 008/FR-011, the public list length is the surviving public food row count. The surviving food keeps a confirmed glycemic index and that index's source rank. If both twins have a confirmed glycemic index and those values agree, the surviving food keeps that shared number and its source rank. If those agreeing confirmed indexes have different source ranks, the higher source rank stays. If both twins have a confirmed glycemic index and those values disagree, the field stays empty until an operator confirms one value. That empty field is a hold: a later source or a later exact twin with an unconfirmed glycemic index does not fill it. If neither is confirmed, the surviving food takes the glycemic index of 023/FR-003 and that index's source rank. | Must |
| FR-007 | A `DATABASE_URL` or `MIGRATION_DATABASE_URL` whose host is `localhost`, `127.0.0.1`, or `::1` is not the remote database. The job must fail and must not print the URL. | Must |
| FR-008 | The remote refresh must reach the hosted database from the CI runner. When the direct database host is not reachable from that runner, the credentials may name the hosted connection pooler in session mode. When the API login name carries a tenant suffix, the role created or updated is the part before that suffix. | Must |
| FR-009 | The hosted applications are published only after the remote refresh job succeeded for the same `main` commit. A failed or missing refresh publishes nothing. | Must |
| FR-010 | A migration added by a change must sort after every migration already on `origin/dev`, so a new database and the hosted one apply them in the same order. A check fails otherwise, and also fails when `origin/dev` cannot be read. | Must |
| FR-011 | The pipeline must not migrate or seed the remote database unless the owner turned the refresh on. It is off by default, and only the exact value `on` of `HOSTED_DATABASE_REFRESH` turns it on. FR-001, FR-003 and FR-006 apply only while it is on. While it is off, FR-009 publishes nothing, even when another provider has an earlier successful refresh of the same commit. The deploy reads the switch from the repository variable, whichever provider ran the refresh. | Must |
| FR-012 | The pipeline must not publish the hosted applications unless the owner turned the deploy on. It is off by default, and only the exact value `on` of the repository variable `VERCEL_DEPLOY` turns it on. FR-009 still applies while it is on. | Must |
| FR-013 | No CI/CD pipeline loads the seeds. The release on the server loads them after the migrations and before the new version is in use, only when the data, the tool that loads it, or an importer differs from what that database last loaded. The release copies the data first. A load that stopped leaves the version in use as it was, and the next release loads again. The administrator can load them at any time with one command. The seeds reach this repository already validated. | Must |

**Committed seed inputs** are the files `bun run seed` reads, plus the migration inputs
that publish catalog values those files need.

Files the seed command reads:

- `tools/seed/data/compounds.json`
- `tools/seed/data/foods.json`
- `tools/seed/data/keto-foods.json`
- `tools/seed/data/pharmacopoeia-items.json`
- `tools/seed/data/scientific-names.json`
- `tools/seed/data/supplement-names.json`
- `tools/seed/data/glycemic-indices.json`
- `tools/seed/data/ingredient-names.json`
- `tools/seed/data/food-diets.json`
- `tools/seed/data/diets.json`
- `tools/seed/data/diet-recipes.json`
- `tools/seed/data/diet-menus.json`
- `seed/sarms-supplies.json`
- `seed/stacks.json`
- `seed/peptide-guide.json`
- `seed/peptide-guide-insights.json`
- `seed/offered-vial-mg.json`
- `seed/glossary-import.json`

The seed command also writes the three reference peptide cards from
`tools/seed/src/peptide-cards.ts`. A change to that file is a seed-input change.

Migration inputs, applied before the seed:

- `packages/adapters/migrations/`
- `packages/adapters/data/food-corrections.json`
- `packages/adapters/data/keto-food-sources.json`
- `packages/adapters/data/sr-legacy-empty-fills.json`
- `packages/adapters/data/sourced-nutrient-fills.json`
- `packages/adapters/data/sourced-nutrient-fills-2.json`
- `packages/adapters/data/exercises.json`

`tools/seed/data/demo-programs.json` is not a committed seed input. The production seed
skips the demo writes that read it (006/FR-023).

The remote job runs the full `bun run seed` with `GUIDE_SEED` unset. Nothing reads
`GUIDE_SEED` since 035/T-035: the seed always imports the guides, and the API never does.

The public food list identifies a food by its catalog id. Spec 008/FR-011 collapses an
exact twin: two rows with the same normalized Portuguese name and the same nutrient
numbers, null equal to null, become one food, and the surviving food keeps every source
id. That collapse also runs on foods already stored as separate rows, and on a later keto
import. Glycemic index is not one of the nutrient numbers used to decide an exact twin.
The surviving food keeps a glycemic index an operator confirmed, and it keeps that
index's source rank. When both twins have a confirmed glycemic index and those values
agree, the surviving food keeps that shared number and its source rank. When those
agreeing confirmed indexes have different source ranks, the higher source rank stays.
When both twins have a confirmed glycemic index and those values disagree, the field
stays empty until an operator confirms one value. That empty field is a hold: a later
source or a later exact twin with an unconfirmed glycemic index does not fill it.
When neither twin has a confirmed glycemic index, the surviving food takes the
glycemic index of 023/FR-003 and that index's source rank. A pair that shares a Portuguese
name and differs in any nutrient stays two foods and stays marked. The committed files
hold 451 source rows and 448 distinct Portuguese names:
Vieira, Lula, and Óleo de Linhaça each appear twice, and those three pairs are already in
the original 233. When those three pairs are exact twins, each pair collapses to one food.
After that collapse, the public list length is the number of surviving public food rows
after the 023 exclusion, not the number of distinct names.
A leftover dual-import pharmacopoeia food row stays for diary history and does not count.

The remote database is the hosted Postgres that serves `x-coach.app`. The owner confirmed
that on 2026-12-19.

The first run after this spec is approved refreshes the remote catalog even when that
commit itself does not change a seed file, so the hosted site receives the seed already on
`main`. The owner confirmed that on 2026-12-19, and confirmed the committed seed input
list in this section. On 2026-12-22 the list was reconciled with every file the current
`bun run seed` command reads.

Before migrate, the job downloads the public hosted-database CA `prod-ca-2021.crt`,
checks its pinned SHA-256, refuses a file that is not PEM, and deletes the temporary CA
when the job exits.

### Acceptance criteria

- **AC-001.1** — Given a green `main` commit that changes `tools/seed/data/keto-foods.json`,
  when the remote refresh finishes, then a real database seeded by that refresh lists those
  foods on the public food list, each by catalog id.
- **AC-002.1** — Given that remote refresh, when it finishes, then it created no
  `@x-nurse.test` account and none of the demo health rows of 006/FR-023.
- **AC-003.1** — Given a recorded successful remote refresh whose seed inputs still match,
  and a later green `main` commit that changes no committed seed input, when the pipeline
  finishes, then the remote seed job wrote nothing.
- **AC-003.2** — Given a failed remote refresh, when the next `main` commit is green and
  changes no committed seed input, then the remote refresh runs again.
- **AC-003.3** — Given no successful remote refresh is recorded, when the first green
  `main` commit after approval finishes, then the remote refresh migrated and seeded the
  hosted `x-coach.app` database, even when that commit changes no seed file.
- **AC-004.1** — Given a pull request or a `dev` pipeline, when it finishes, then the remote
  seed job did not run.
- **AC-005.1** — Given a missing remote database credential, when the remote refresh starts,
  then the job fails and the log contains no connection secret.
- **AC-005.2** — Given a downloaded hosted CA whose SHA-256 does not match the pin, or a
  downloaded file that is not PEM, when the remote refresh starts, then the job fails
  before migrate and the temporary CA file is gone.
- **AC-006.1** — Given a successful remote seed of a new food, when the public food list of
  that real database is read, then that food is listed by catalog id. The hosted list read
  after the site refresh bound is the release proof of the same food.
- **AC-006.2** — Given the committed seed after the exact-twin collapse, when the public
  food list of that real database is read, then each exact twin appears once, a same-name
  pair with different nutrients appears twice and is marked, and the list length equals
  the surviving public food row count.
- **AC-006.3** — Given two exact twins under 008/FR-011 and one twin with an operator-confirmed glycemic index, when they collapse, then the surviving food keeps that confirmed index and that index's source rank. A confirmed community value keeps the community label. A confirmed published-table or peer-reviewed value keeps the community label absent. Given two exact twins whose confirmed glycemic indexes agree, when they collapse, then the surviving food keeps that shared number and its source rank. Given those agreeing confirmed indexes with different source ranks, when they collapse, then the higher source rank stays. Given two exact twins whose confirmed glycemic indexes disagree, when they collapse, then the field stays empty until an operator confirms one value. Given that hold, when a later source declares a glycemic index, or a later exact twin with an unconfirmed glycemic index collapses into that food, then the field stays empty. Given two exact twins and neither glycemic index confirmed, when they collapse, then the surviving food takes the glycemic index of 023/FR-003 and that index's source rank.
- **AC-007.1** — Given a `DATABASE_URL` or `MIGRATION_DATABASE_URL` whose host is
  `localhost`, `127.0.0.1`, or `::1`, when the remote refresh starts, then the job fails
  and the log contains no connection URL.
- **AC-008.1** — Given a `DATABASE_URL` whose user is the API role plus a tenant suffix,
  when migrate runs, then the ensured login role is the API role without that suffix.
- **AC-009.1** — Given a `main` commit whose required checks passed, when the remote refresh
  has not succeeded, then the deploy gate answers no; when it succeeds, the gate answers yes.
- **AC-010.1** — Given a new migration named before the newest one on `origin/dev`, when the
  architecture check runs, then it fails and names the file.
- **AC-011.1** — Given that the owner did not turn the refresh on, when `main` is green, then no
  migration and no seed runs against the remote database, and no hosted application is published.
  An earlier success of the other provider on the same commit does not change that.
- **AC-012.1** — Given that the owner did not turn the deploy on, when every gate and the refresh
  succeed on `main`, then no hosted application is published.
- **AC-013.1** — Given a merge into `main` whose gates passed, and whose seeds differ
  from the ones that the database of the server last loaded, when the server takes the version, then the data
  is copied, the migrations run, the seeds are loaded, and only then the new version is in use.
- **AC-013.2** — Given a version with the same seeds, when the server takes it, then no seed runs, and the
  rows of the catalog and of the demo accounts stay as they were.
- **AC-013.3** — Given a version in use, when the administrator runs `sudo xnurse-release seed`, then the
  data is copied, the seeds of that version are loaded, and the public pages are made again.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The remote database owner credential and the API credential live only in the CI secret store. They are not written to the repository, the job log, or a build artifact. | Review of the job script and a log scan |
| NFR-002 | The remote refresh is idempotent: a second run with the same seed inputs creates and changes nothing the seed itself would not change. | Second run report |
| NFR-003 | The active provider of spec 026, CircleCI or GitHub Actions, is the runner. Both use the same script. | Parity test of 026/AC-001.1 |
| NFR-004 | The hosted CA download is pinned by SHA-256, must be PEM, and the temporary file is deleted when the job exits. | Script test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Committed seed input | A repository file the seed command or a catalog migration reads |
| Last successful remote refresh | The recorded `main` commit whose remote migrate and seed both finished |
| Remote database | The hosted Postgres that serves `x-coach.app` and that the published API reads |
| Remote refresh | Migrate that database, then run the seed with production rules |
| Hosted site | The published public site that lists the remote catalog |
| Public food identity | The catalog id of a surviving food row after the exact-twin collapse of 008/FR-011. A shared Portuguese name is not that identity. An exact twin is one public food. A same-name pair with different nutrients stays two public foods |

## 9. Health data and privacy

- **Data involved:** Shared catalog rows. The remote refresh must not write member health
  records, demo profiles, or test accounts.
- **Who can see it:** The same public and operator roles that already read the catalog.
- **Retention and deletion:** Same as the catalog. A later seed does not delete a food the
  operator retired unless the seed command already does that.

## 10. Edge cases and errors

- A newer `main` commit exists while the job starts: the stale job skips, as the existing
  `main` sync job already does.
- The previous remote refresh failed: the next green `main` retries, even when that commit
  changes no seed file. The skip in FR-003 applies only after a recorded success.
- No successful remote refresh is recorded yet: the first green `main` run refreshes the
  remote catalog, even when that commit changes no seed file. A missing success is not
  treated as a skip.
- The seed file is unreadable: the seed fails before writing, and the job fails.
- The remote database is unreachable: the job fails and prints no credential.
- A database URL names `localhost`, `127.0.0.1`, or `::1`: the job fails and prints no URL.
- The CI runner cannot open the direct database host: the credentials name the hosted
  pooler in session mode, and migrate still ensures the API role without the tenant suffix.
- The hosted CA download is missing, not PEM, or does not match the pinned SHA-256: the
  job fails before migrate and deletes the temporary CA file.
- Two `main` pipelines overlap: the later commit wins; the stale job skips.
- The site cache still holds the previous list: the hosted page may lag by the existing
  refresh bound, then shows the new rows.
- Two public foods share a Portuguese name and differ in any nutrient: the list still shows both catalog ids, and the pair stays marked.
- Two public foods are exact twins: the list shows one surviving food, and both source ids resolve to it. Twins already stored, and twins from a later keto import, collapse the same way. The surviving food keeps a confirmed glycemic index and that index's source rank. If both are confirmed and agree, the surviving food keeps that shared number and its source rank. If those agreeing confirmed indexes have different source ranks, the higher source rank stays. If both are confirmed and disagree, the field stays empty until an operator confirms one value. That hold is not filled by a later source or by a later exact twin with an unconfirmed index. If neither is confirmed, 023/FR-003 applies and the surviving food keeps that index's source rank.

## 11. Open questions

None. On 2026-12-19 the owner confirmed the remote database is the hosted `x-coach.app`
database, that the first run after approval refreshes even when that commit changes no
seed file, and the committed seed input list in section 6. The 2026-12-25 amendment
sets the public count after the exact-twin collapse: one row per surviving food. The
surviving food keeps a confirmed glycemic index and that index's source rank.
Agreeing confirmed indexes keep that shared number and its source rank; a rank
mismatch keeps the higher source rank. Disagreeing confirmed indexes leave a
hold that a later source or a later unconfirmed twin does not fill. Unconfirmed
twins follow 023/FR-003 and keep that index's source rank. The owner approved
this amendment on 2026-12-25.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner's request that a seed change on `main` must update the remote database. Status In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Review: skip only after a recorded successful refresh; retry a failed refresh; keep the first-run question open; name the seed and migration inputs; count public foods by catalog id. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner: the remote database is the hosted `x-coach.app` database. Spec stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Owner: first run after approval refreshes even when that commit changes no seed file; section 6 seed-input list confirmed. Spec Approved. | Grok Build for Eduardo Almeida |
| 2026-12-19 | Implementation started: CircleCI hosted-catalog-seed job, decision 0031. Status Implementing. T-005 waits for the first green `main` run. | Grok Build for Eduardo Almeida |
| 2026-12-22 | Reconciled the committed seed-input list with the files `bun run seed` reads. Added loopback refusal (FR-007) and the pinned hosted CA check (NFR-004). Status stays Implementing. T-005 stays open. | Grok Build for Eduardo Almeida |
| 2026-12-23 | The first hosted refresh reached the direct database host over IPv6 and the CI runner refused that connection. Added FR-008: the job may use the hosted pooler in session mode, and a tenant suffix on the API login name is not part of the role. Status stays Implementing. T-005 stays open. | Grok Build for Eduardo Almeida |
| 2026-12-24 | First green `main` pipeline on `a6ae3934` recorded hosted-catalog-seed job 1862: migrate and seed exited 0, and the public food list returned 728 catalog rows. T-005 and T-008 close. Status Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-313: T-001 and T-002 now cover NFR-001; T-009 covers NFR-002 with the existing second-run seed reports. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-313 review: T-003 covers AC-002.1 with the public-list test; T-009 cites the second-run food count and unchanged compound rows; NFR-001 cites the job-script review. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-313 follow-up: T-001 cites skip, retry, and `APP_ENV=production`; T-002 records the job 1862 log scan; AC-002.1 counts every 006/FR-023 demo health table; T-009 asserts second-run diet, recipe, guide, and glossary counts. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | XNU-313 follow-up: AC-002.1 also counts `scheduled_doses`; T-009 keeps diet and recipe counts on the seed CLI and cites the guide and glossary second-run import tests. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Public list length follows the 023 exclusion. A leftover dual-import pharmacopoeia food row stays for diary history and does not count. Status stays Done. | Grok Build for Eduardo Almeida |
| 2026-12-24 | Owner amended NFR-003 and the runner line of section 3: the active provider of spec 026 runs the refresh (XNU-325, decision 0042). | Claude Code for Eduardo Almeida |
| 2026-12-24 | Onboarding audit (XNU-315), resolved at the owner's request: publish after the refresh (FR-009) and an order check for new migrations (FR-010), decision 0041. Status stays Done. | Claude Code for Eduardo Almeida |
| 2026-12-25 | Amendment (XNU-348): after the exact-twin collapse of 008/FR-011, the public list shows one row per surviving food, and the public count is that surviving row count. Status In Review until the owner approves. Product implementation has not started. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Review of pull request 315: FR-006 names the surviving public food row count. The collapse also runs on foods already stored and on a later keto import. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: exact-twin collapse keeps a confirmed glycemic index. Disagreeing confirmed indexes leave the field empty. Unconfirmed twins follow 023/FR-003. AC-006.3 covers that case. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Bugbot on pull request 315: exact-twin collapse keeps a confirmed glycemic index's source rank. Disagreeing confirmed indexes leave a hold that a later source or a later unconfirmed twin does not fill. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | Re-review of pull request 315: exact-twin collapse keeps agreeing confirmed glycemic indexes, with that shared number and its source rank. A rank mismatch keeps the higher source rank. Status stays In Review. | Grok Build for Eduardo Almeida |
| 2026-12-25 | The owner approved the 2026-12-25 amendment. Status stays Done. Amendment Approved. Product implementation has not started. | Cursor for Eduardo Almeida |
| 2026-12-25 | Independent review of pull request 315: the landed Done delivery stays. The 2026-12-25 amendment stays Approved. | Cursor for Eduardo Almeida |
| 2026-12-25 | XNU-358 implements the approved amendment. Preserve earlier deliveries and require new acceptance evidence before closure. | Codex |
| 2026-12-26 | The owner asked to disable the automatic change of the hosted database in CI. Added FR-011 and AC-011.1, off by default, decision 0054. The owner then asked the same for the automatic deploy: FR-012 and AC-012.1. | Claude Code for Eduardo Almeida |
| 2026-12-26 | Review of pull request 327 (XNU-403, XNU-404): the deploy compares both switches exactly, and each provider authorizes a deploy only with its own refresh. FR-011 and AC-011.1 say so. | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-013: the owner decided that CI/CD does not seed the database on a merge to `main`. The product is not officially in production, and the data of clients and users is test data (decision 0086, XNU-561) | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-013 amended: the owner asked that the deploy on the server loads the seeds when it is necessary, so that its data stays up to date. The pipeline still does not (XNU-561) | Claude Code for Eduardo Almeida |
