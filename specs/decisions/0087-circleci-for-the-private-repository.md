# 0087: CircleCI verifies the private repository

- **Status:** Accepted
- **Date:** 2026-12-31
- **Deciders:** Eduardo Almeida
- **Related specs:** 026-two-ci-providers, 027-circleci-smarter-testing, 035-own-server (XNU-569)

## Context

On 2026-12-31 the owner decided that the repository is private and that CircleCI is the CI and CD. A pull
request to `dev` runs a selection of the tests, and what goes to `main` runs everything.

- GitHub Actions refused jobs for billing after the repository became private.
- `CI_PROVIDER` is `actions`, and the CircleCI webhook has been inactive since 2026-12-25.
- The ruleset of `main` requires `only-dev` and `dev-verified`, both from the GitHub Actions application.
- CircleCI ran every job on every branch (decision 0081, point 6).
- One complete CircleCI run used 1,741 to 1,867 credits on 2026-12-25. The week before this decision had at
  least 490 pushes that ran CI, 82 of them on `dev` and 11 on `main`.

## Decision

1. CircleCI is the active provider again. This reverses the owner decision of 2026-12-25 to use only
   GitHub Actions.
2. CircleCI chooses the browser jobs with `tools/affected/src/scope.ts`, the rule that GitHub Actions uses.
   The setup job passes the choice to the pipeline. Static checks, unit tests, and coverage always run.
3. The paid features of Smarter Testing stay off: no test impact analysis and no dynamic test splitting.
4. `only-dev` and `dev-verified` become CircleCI jobs.
5. CircleCI builds and signs the package of the release, and the server downloads it with a read-only
   token. That is a separate change of spec 035, with its own approval.

## Consequences

- Every run now costs credits, and the free credits of a public project end. A branch that leaves browser
  jobs out costs less. Every run of `dev` and `main` costs about 1,800 credits.
- CircleCI has no reuse of the proof of `dev` (026/FR-015), so a promotion runs everything again.
- The automatic move to GitHub Actions (026/FR-003) stays. While GitHub refuses jobs for billing, it ends
  with no green gate, which is safe (026/FR-005).

| Risk | Mitigation |
| --- | --- |
| A branch changes the pipeline and names a passing job `only-dev` (GitHub ran the old check from `main`, so a branch could not) | `main` still takes only a pull request; the review of a pipeline change is required before it reaches `dev` |
| GitHub does not enforce rulesets on a private repository of the current plan | Confirm it after the change of visibility; until then the hooks and the agents uphold AGENTS.md section 5 |
| The credits end | Nothing becomes green (026/FR-005) |
| The repository turns private before the pull request 381 reaches `main` | Turn it private only after that promotion |

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| CircleCI test impact analysis | Paid for each test file, needs a new analysis for Bun, and covers the browser tests poorly |
| Keep the two checks on GitHub Actions | It needs the billing of GitHub paid, and `dev-verified` waits on a runner for up to 45 minutes |
| Stay public | The owner wants the code private |
