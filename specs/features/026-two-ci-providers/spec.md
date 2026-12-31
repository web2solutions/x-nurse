# Spec 026: Two verification providers and a current README

- **Status:** Implementing (approved by Eduardo Almeida on 2026-12-24)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-24
- **Last updated:** 2026-12-24
- **Related:** 010/FR-008, 019/NFR-003, 024/FR-004; decisions 0022, 0039 and 0042; Linear XNU-325, XNU-326

## 1. Problem

Verification depends on one provider with a monthly credit. CircleCI ran out of credit on
2026-12-16 and every job was refused before it started. GitHub Actions refused jobs for
billing on 2026-12-14. Each time, pull requests waited although the other provider could
have verified them.

The README is the entry page of the project. Its task board was generated on 2026-12-13 and
its description of verification no longer matches the repository.

## 2. Goals

- When the credit of one provider ends, the other verifies the same commit with the same gates.
- A gate is never green because a provider could not run.
- The README describes the project as it is, and its task board follows every commit on `main`.

## 3. Non-goals

- Running both providers for the same commit as a routine.
- Buying credit, changing a plan, or creating secrets, contexts or repository settings.
- Reducing or changing any existing gate.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Pays for and configures the providers | Verification that continues, and a clear list of what only they can configure |
| Agent or developer | Opens and merges pull requests | One rule that says when a commit is verified |
| Reader | Opens the repository | A README that is true today |

## 5. User scenarios

### Scenario 1: The CircleCI credit ends

1. A commit is pushed and CircleCI refuses its jobs because there is no credit.
2. The refusal is confirmed with CircleCI and GitHub Actions becomes the active provider.
3. The same commit is verified by GitHub Actions.

### Scenario 2: The GitHub Actions credit ends

1. A commit is pushed while GitHub Actions is active, and GitHub refuses its jobs.
2. On `main`, the CircleCI decision job sees the refusal, makes CircleCI active and runs the
   pipeline. On any other branch CircleCI verifies the commit without a decision.

### Scenario 3: Read the README

1. A reader opens the repository and sees the task board of the latest `main` commit, with
   the time it was generated.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Both providers must carry the same verification jobs, partitions, commands and `main`-only jobs. A check must fail when either provider loses one the other has. | Must |
| FR-002 | One repository variable names the active provider. The inactive provider runs no verification job and publishes no green gate. One exception: on a branch other than `main`, CircleCI cannot know the active provider (NFR-004) and verifies the commit. | Must |
| FR-003 | Verification moves from CircleCI to GitHub Actions only when CircleCI confirms that a job of that commit was refused for lack of credit. A failed test, an unreadable answer or an API error never moves it. The same commit is then verified by GitHub Actions. | Must |
| FR-004 | While GitHub Actions is active, a push to `main` runs one CircleCI decision job on its smallest executor. It moves verification back only when GitHub refused to start the jobs of that commit, and then runs the full pipeline. | Must |
| FR-005 | When both providers are out of credit, nothing becomes green and nothing retries by itself. The next push after a renewal resumes. | Must |
| FR-006 | A commit is verified only when `checks`, `e2e` and `zap-baseline` all succeeded on the same provider for that commit. A skipped or missing gate is not a success. The merge rule uses this definition. The hosted deploy uses it too, and also needs `hosted-catalog-seed` from the same provider (019/FR-009). | Must |
| FR-007 | Until the owner turns the switch on, it is off and CircleCI verifies every push as before. | Must |
| FR-008 | The README must match the code and the specs. | Must |
| FR-009 | The README shows the task board as an image kept on the branch `readme-status`. Every new commit on `main` refreshes it. It names its generation time and commit and is legible on light and dark pages. | Must |
| FR-010 | Refreshing the board writes nothing but the image, and never to `main` or `dev`. When the task service fails, the previous image stays and the refresh job fails. | Must |
| FR-011 | A verification stops at the first failure. A suite ends at the first test that still fails after its retries, a failed slice stops the other slices of its job, and a failed job stops the rest of the run. The failed job stays visible as failed, and a stopped run is never green (FR-006). Exception: CircleCI stops only the suite, because its jobs hold no credential that can stop a run. | Must |
| FR-012 | On GitHub Actions, a branch other than `dev` and `main` runs only the browser jobs that its changed files can break: the product, the panel of the server, both, or none. Static checks, unit tests, and coverage always run. `dev` and `main` run every job, except for FR-015. When the choice is in doubt, every job runs. A run of such a branch never verifies a commit (FR-006). | Must |
| FR-013 | The panel laboratory has two modes. A branch proves the functions. `dev` and `main` also prove the load, the time of the searches, the budget of the page, and the page open for ten minutes, and their evidence names the mode. | Must |
| FR-014 | The verification does not test the integrity of the committed seeds. Those tests stay in the repository and run with their own commands, ready for the pipeline that will validate the seeds. The source that only they prove, the seed tool and the export that it reads, leaves the 99% line gate with them. Every other test stays, also the tests of the importers and of the screens that read a catalog. | Must |
| FR-015 | On GitHub Actions, a commit of `main` or `dev` that is a merge of a commit of `dev`, with exactly the same files, is not verified again when GitHub Actions already passed every gate of that commit of `dev`. That result counts as its verification (FR-006). In doubt, everything runs. CircleCI has no such choice and verifies the commit. | Must |
| FR-016 | Decision 0087: while CircleCI is active, it chooses the browser jobs of a branch other than `dev` and `main` by the same rule as FR-012, with the same code. `dev` and `main` run every job. When the choice is in doubt, every job runs. The paid features of Smarter Testing stay off. | Must |
| FR-017 | Decision 0087: a promotion to `main` must not depend on a provider that the private repository cannot use. The two checks that `main` requires, `only-dev` and `dev-verified`, come from CircleCI. The owner changes the ruleset; no pipeline and no agent changes it. | Must |

### Acceptance criteria

- **AC-001.1** — Given both pipelines, when their jobs, partitions, dependencies and commands
  are compared, then they agree; and when one job or command is removed from either side,
  then the comparison fails.
- **AC-002.1** — Given CircleCI active, when a branch is pushed, then the GitHub Actions
  verification jobs are skipped.
- **AC-002.2** — Given GitHub Actions active and able to run, when `main` is pushed, then
  CircleCI runs only the decision job.
- **AC-003.1** — Given a CircleCI job refused with a reason that ends in `no-credits-available`,
  when its failed status arrives, then GitHub Actions becomes active and verifies that commit.
- **AC-003.2** — Given a CircleCI job that failed for another reason, or an API error, when
  its status arrives, then the active provider does not change and nothing is started.
- **AC-003.3** — Given several refused jobs of one commit, when their statuses arrive, then
  one verification of that commit is started.
- **AC-004.1** — Given GitHub Actions active, when GitHub refused every starting job of the
  commit, then CircleCI becomes active and runs the full pipeline.
- **AC-004.2** — Given GitHub Actions active, when a job of the commit started, or the
  answer cannot be read, then the active provider does not change.
- **AC-005.1** — Given a commit whose GitHub Actions jobs were refused, when another CircleCI
  refusal arrives for it, then no new verification is started.
- **AC-006.1** — Given gates split between providers, skipped, missing or failed, when the
  commit is evaluated, then it is not verified; given all three green on one provider, then it is.
- **AC-006.2** — Given a run that the pull request of a fork started, when its commit is
  evaluated, then its gates do not count and do not hide the run of this repository.
- **AC-007.1** — Given no active-provider variable or no credential, when a branch is pushed,
  then CircleCI runs the full pipeline and no status starts a switch.
- **AC-008.1** — Given the README, when its commands, paths and versions are compared with the
  repository, then each exists.
- **AC-009.1** — Given issues in several states, when the board is drawn, then it shows each
  state with its count, the total, the generation time and the commit, in both color schemes.
- **AC-010.1** — Given the task service answers with an error, when the refresh runs, then it
  fails and no image is written.
- **AC-010.2** — Given an existing board branch, when a new image is published, then the branch
  holds only the image and `main` and `dev` do not change.
- **AC-011.1** — Given a verification on GitHub Actions, when a test fails after its retries, then
  its suite runs no other test, the other jobs of the run are cancelled, and the run is not green.
- **AC-011.2** — Given a test that fails once and passes in its retry, when the suite runs, then
  nothing is stopped.
- **AC-012.1** — Given a branch that changes only the panel, only the product, or only documents, when
  it is pushed, then only the browser jobs of that area run.
- **AC-012.2** — Given a file that both use, a file of an unknown place, a failed comparison with `dev`,
  or the branches `dev` and `main`, when the jobs are chosen, then every job that may break runs.
- **AC-012.3** — Given a branch with the same commit as `dev`, when the commit is evaluated, then only
  the run of `dev` or `main` counts.
- **AC-013.1** — Given `dev` or `main`, when the panel laboratory ends without one of the measures of
  load and performance, then it fails.
- **AC-014.1** — Given a push, when its unit and browser suites are listed, then no test of the seeds is
  in them, and every other test is.
- **AC-014.2** — Given the seed commands, when they run, then they run every test of the seeds and no other.
- **AC-015.1** — Given a promotion whose files equal a commit of `dev` with every gate green, when `main`
  receives it, then no gate runs again, `dev` is synchronized, and the package of the release is built.
- **AC-015.2** — Given other files, a commit that is not a merge of two, a gate of `dev` that is red,
- **AC-016.1** — Given CircleCI active and a branch that changes only the panel, only the product, or only
  documents, when it is pushed, then only the browser jobs of that area run.
- **AC-016.2** — Given `dev`, `main`, a shared or unknown file, or a failed comparison, when CircleCI chooses,
  then every job runs.
- **AC-016.3** — Given a branch whose browser jobs were left out, when its commit is evaluated, then it is not
  verified.
- **AC-017.1** — Given a commit of `dev` without all three gates, when `dev-verified` runs on CircleCI, then it
  does not succeed.
  skipped or missing, a failure of the commit itself, an answer that fails, a run that a person started,
  or the hosted refresh turned on, when the commit is evaluated, then the proof of `dev` is not used.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Credentials never appear in a log, a command line or the repository. | Tests with a sentinel credential; secret scan |
| NFR-002 | Third-party steps are pinned to a commit and each job has only the permissions it uses. | Workflow check |
| NFR-003 | While GitHub Actions is active, the CircleCI decision on `main` spends at most 6 minutes of its smallest executor per push. | Bounded wait, tested |
| NFR-004 | The credentials of the switch and of the board reach only jobs of `main`, on both providers. A pushed branch cannot read them, even when it changes a pipeline file. | Configuration test; the branch limit on the CircleCI context and on the GitHub environments |
| NFR-005 | Code of a fork never runs with a credential of this repository, and no workflow runs it with a trusted event. The rule holds whether the repository is public or private (amended by decision 0087). | Workflow check; CircleCI does not build pull requests of forks |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Provider | CircleCI or GitHub Actions |
| Active provider | The provider that verifies commits, named by the variable `CI_PROVIDER` |
| Gate | One of `checks`, `e2e`, `zap-baseline` |
| Refusal | A provider answer that it will not start a job because no credit is available |

## 9. Health data and privacy

Not applicable. Verification uses disposable test records. The board shows issue counts per
state, never titles or people.

## 10. Edge cases and errors

- The GitHub credit ends in the middle of a verification: the commit stays unverified. The
  next push, or a new CircleCI pipeline for the branch, moves verification back.
- The branch moved before the refusal arrived: the older commit is not verified again.
- The GitHub Actions verification workflow is disabled: the switch refuses to move and fails.
- A provider change makes the hosted catalog refresh run once more, because each provider
  keeps its own success record. The refresh is repeatable (019/FR-003).

- GitHub Actions is active and CircleCI has credit again: a branch is verified by both until
  `main` returns to CircleCI. This spends credit twice and never makes a gate green wrongly.
- `sync-dev` fails after the three gates are green: the hosted deploy still runs. When
  `hosted-catalog-seed` fails or did not run, the commit stays verified and the hosted deploy
  waits, because the hosted schema moves before the hosted code (019/FR-009, decision 0041).

## 11. Resolved defaults

- The switch is off until the owner creates the variable, the secrets and the context. The
  variable comes last, after `provider-switch` is `true` on `main` (plan section 9).
- After a promotion `main` and `dev` point to one commit, and GitHub Actions runs once for each
  branch. The newest run of either branch may verify the commit; gates of two runs never add up.
- GitHub starts a workflow for a commit status only from the default branch. The move from CircleCI
  to GitHub Actions therefore does nothing until `ci-provider.yml` is on `main`.
- CircleCI recorded the reason `free-plan-no-credits-available` on 2026-12-16. On 2026-12-24,
  on a paid plan, it recorded `performance-plan-no-credits-available`. The end of the reason
  decides; an unknown reason moves nothing.
- GitHub does not let a repository-limited token read the billing annotation. The refusal is
  then recognized by its recorded shape: every starting job failed without a runner and
  without a step. When the annotation is readable, its text must also match.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-24 | Created from the plan the owner approved; the approval covers this spec | Claude Code for Eduardo Almeida |
| 2026-12-24 | Review of the pull request: the provider credential is limited to `main` (NFR-004, FR-002, FR-004, AC-002.2) and a job after the gates no longer stops the deploy. Default chosen by the author; the owner may reverse it | Claude Code for Eduardo Almeida |
| 2026-12-24 | Second review: the gate reads the newest run of each branch, because the `dev` sync starts a second run of the same commit; an unrelated status no longer cancels a waiting deploy; the variable is created last | Claude Code for Eduardo Almeida |
| 2026-12-25 | Spec 027 reached `dev` first. Both providers run its named suites through `.circleci/test-suite.sh`, and `pipeline.yml` carries its cache and rerun steps | Claude Code for Eduardo Almeida |
| 2026-12-25 | The owner made the repository public and asked for safety against pull requests of forks: AC-006.2 and NFR-005 | Claude Code for Eduardo Almeida |
| 2026-12-25 | Merge with XNU-315: the hosted deploy also waits for `hosted-catalog-seed` of the same provider (019/FR-009), so only `sync-dev` no longer stops it. Safe default chosen by the author; the owner may reverse it | Claude Code for Eduardo Almeida |
| 2026-12-27 | The owner asked that a failure stops the verification at once: FR-011, AC-011.1, AC-011.2 (XNU-446). Default chosen by the author: retries stay, so an unstable test alone stops nothing | Claude Code for Eduardo Almeida |
| 2026-12-29 | FR-012 and FR-013: a pull request tests only what it changes, and everything runs on `dev` before production, asked by the owner (decision 0081, XNU-548) | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-014 and FR-015: the owner decided that the verification does not test the seeds, whose tests stay in the repository, and that `main` does not repeat what `dev` already tested (decision 0086, XNU-561, XNU-562) | Claude Code for Eduardo Almeida |
| 2026-12-31 | Approved by the owner: the repository becomes private and CircleCI verifies it again, with the selection of FR-012 (FR-016, FR-017, NFR-005, decision 0087, XNU-569) | Claude Code for Eduardo Almeida |
| 2026-12-31 | First CircleCI run after the reactivation (XNU-569): the complete-slice check leaves the seed tests out, as the discovery does (FR-014), and the hosted refresh job is left out while it is off, as on GitHub Actions (019/FR-011) | Claude Code for Eduardo Almeida |
