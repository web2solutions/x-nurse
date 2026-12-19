# Spec 019: Hosted catalog seed

- **Status:** In Review
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-19
- **Last updated:** 2026-12-19
- **Related:** 006 (seed and catalog import), 017 (ketogenic foods), 010 (toolchain), decision 0022, XNU-214

> The owner asked on 2026-12-19 that whenever the seed files change on `main`, CI/CD must
> update the remote database. Spec 006 already says the owner runs the seed against
> production and that production receives the catalog only. This slice makes that refresh
> automatic after `main` is green. It adds no new catalog content.

## 1. Problem

The hosted site reads the remote database. Publishing a new `main` commit updates the
code, but it does not write catalog rows. Spec 017 added 218 foods to the committed seed,
and the hosted food list stayed at 233 until someone ran the seed by hand. The next seed
change would repeat that gap.

## 2. Goals

- After `main` is green, if the committed seed inputs changed, the remote database that
  serves the hosted site receives the same catalog the seed command writes.
- The refresh applies pending migrations first, then the seed.
- Production still creates no test account.
- A seed change that fails leaves the previous catalog readable and fails the pipeline.

## 3. Non-goals

- Changing what the seed imports. Specs 006, 008, 015, and 017 still own that.
- Creating demo accounts, operators, or health records on the remote database.
- Deploying the site, the apps, or the API. That remains a separate publish step.
- Running the remote seed from a pull request, from `dev`, or from a laptop as the
  standing path.
- GitHub Actions. CircleCI is the only runner for this job.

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

1. A commit on `main` changes only application code.
2. The required checks succeed.
3. The remote seed job does not write the catalog.

### Scenario 3: The remote seed fails

1. A seed change on `main` is green.
2. The remote database refuses the migration or the seed.
3. The pipeline fails. The hosted site keeps serving the catalog it already had.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | When `main` is green and a committed seed input changed since the previous successful remote refresh, the pipeline must migrate the remote database and run the seed against it. | Must |
| FR-002 | The remote seed must use the production rule of 006/FR-014 and 006/FR-023: catalog only, no test account. | Must |
| FR-003 | When `main` is green and no committed seed input changed, the pipeline must not write the remote catalog. | Must |
| FR-004 | The remote refresh must run only on `main`, and only after the same required checks that already gate `main`. | Must |
| FR-005 | A missing remote credential, a failed migration, or a failed seed must fail the job and must not print the credential. | Must |
| FR-006 | After a successful remote seed, the hosted public food list must be able to show the new rows within the site's existing refresh bound. | Must |

**Committed seed inputs** are the files the seed command reads, plus the migrations that
publish catalog values those files need:

- `tools/seed/data/compounds.json`
- `tools/seed/data/foods.json`
- `tools/seed/data/keto-foods.json`
- `seed/sarms-supplies.json`
- `seed/stacks.json`
- `seed/peptide-guide.json`
- `seed/peptide-guide-insights.json`
- `seed/glossary-import.json`
- `seed/offered-vial-mg.json`
- `packages/adapters/data/food-corrections.json`
- `packages/adapters/data/keto-food-sources.json`
- `packages/adapters/data/exercises.json`
- `packages/adapters/migrations/`

[PROPOSAL: the remote database is the one that serves the hosted site the owner opened,
including `x-coach.app`.]

[PROPOSAL: the first run after this spec lands refreshes the remote catalog even when that
commit itself does not change a seed file, so the hosted site receives the seed already on
`main`.]

### Acceptance criteria

- **AC-001.1** — Given a green `main` commit that changes `tools/seed/data/keto-foods.json`,
  when the remote refresh finishes, then the remote public food list contains those foods.
- **AC-002.1** — Given that remote refresh, when it finishes, then it created no
  `@x-nurse.test` account.
- **AC-003.1** — Given a green `main` commit that changes no committed seed input, when the
  pipeline finishes, then the remote seed job wrote nothing.
- **AC-004.1** — Given a pull request or a `dev` pipeline, when it finishes, then the remote
  seed job did not run.
- **AC-005.1** — Given a missing remote database credential, when the remote refresh starts,
  then the job fails and the log contains no connection secret.
- **AC-006.1** — Given a successful remote seed of a new food, when the hosted food list is
  read after the site refresh bound, then that food is listed.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The remote database owner credential and the API credential live only in the CI secret store. They are not written to the repository, the job log, or a build artifact. | Review of the job script and a log scan |
| NFR-002 | The remote refresh is idempotent: a second run with the same seed inputs creates and changes nothing the seed itself would not change. | Second run report |
| NFR-003 | CircleCI is the runner. No new GitHub Actions workflow is added. | Diff review |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Committed seed input | A repository file the seed command or a catalog migration reads |
| Remote database | The hosted Postgres that the published API reads |
| Remote refresh | Migrate that database, then run the seed with production rules |
| Hosted site | The published public site that lists the remote catalog |

## 9. Health data and privacy

- **Data involved:** Shared catalog rows. The remote refresh must not write member health
  records, demo profiles, or test accounts.
- **Who can see it:** The same public and operator roles that already read the catalog.
- **Retention and deletion:** Same as the catalog. A later seed does not delete a food the
  operator retired unless the seed command already does that.

## 10. Edge cases and errors

- A newer `main` commit exists while the job starts: the stale job skips, as the existing
  `main` sync job already does.
- The seed file is unreadable: the seed fails before writing, and the job fails.
- The remote database is unreachable: the job fails and prints no credential.
- Two `main` pipelines overlap: the later commit wins; the stale job skips.
- The site cache still holds the previous list: the hosted page may lag by the existing
  refresh bound, then shows the new rows.

## 11. Open questions

- [NEEDS CLARIFICATION: confirm the remote database is the hosted `x-coach.app` database.]
- [NEEDS CLARIFICATION: confirm the first run after approval must refresh even when that
  commit does not change a seed file.]
- [NEEDS CLARIFICATION: confirm the committed seed input list in section 6.]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-19 | Created from the owner's request that a seed change on `main` must update the remote database. Status In Review. | Grok Build for Eduardo Almeida |
