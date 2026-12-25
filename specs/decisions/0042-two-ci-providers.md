# 0042: CircleCI and GitHub Actions cover for each other

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida
- **Related specs:** 026; 010/FR-008, 019/NFR-003, 024/FR-004. Amends decisions 0022 and 0031

## Context

Decision 0022 made CircleCI the only provider. Its free credit ended on 2026-12-16. GitHub
Actions refused jobs for billing on 2026-12-14. The owner wants each provider to work until
its credit ends and the other to take over.

## Decision

Both providers carry the same pipeline. `.circleci/pipeline.yml` and
`.github/workflows/ci.yml` call the same scripts; `.circleci/provider.sh` gives them neutral
variable names, and a parity test compares the two files.

The repository variable `CI_PROVIDER` names the active provider. When it does not exist the
switch is off and CircleCI is active.

- **CircleCI to Actions.** `.github/workflows/ci-provider.yml` reacts to a failed CircleCI
  status, asks the CircleCI API for the reason, and moves only on a
  reason that ends in `no-credits-available`.
- **Actions to CircleCI.** Actions cannot start a job without credit, so CircleCI looks, on
  `main` only.
  `.circleci/config.yml` is a setup configuration with one small decision job. It continues
  into the full pipeline when CircleCI is active, or when GitHub refused the commit's jobs.

The gate is `checks`, `e2e` and `zap-baseline` green on one provider for one commit.
`tools/ci-provider` holds the rule for the deploy workflow, the agents and the tests.

## Consequences

- A red pipeline never moves the provider, and a provider that cannot run is never green.
- Every CircleCI pipeline starts with a short decision job, and the project must allow setup
  configurations. This is the default for CircleCI projects created after 2023-12-01.
- A setup job cannot be rerun after it continued. Rerun the main workflow, or push.
- The decision job needs a context. A job that names a missing context fails, so the pipeline
  parameter `provider-switch` stays `false` until the owner has created the context. It must be
  `true` on `main` before the variable `CI_PROVIDER` exists; otherwise both providers could run
  the `main`-only jobs of one commit.
- Each provider keeps its own record of the hosted catalog refresh (decision 0031). The first
  `main` run after a change of provider refreshes once more, which is safe.
- The decision job runs the code of the pushed commit, so its credential is limited to `main`: by
  the workflow condition, and by the context restriction
  `pipeline.git.branch == "main" and not job.ssh.enabled`. The restriction is the control,
  because a branch can change the workflow file. While Actions is active, CircleCI therefore
  verifies other branches as well when it has credit.
- GitHub Actions has no per-file timing split and a standard runner is smaller than the
  CircleCI `large` machine. Its slices are balanced by count and may take longer.
- On GitHub, a repository secret is readable by a workflow of any pushed branch. The credentials
  therefore live in environments that allow only `main`: `x-nurse-ci-provider`,
  `x-nurse-readme-status`, `x-nurse-hosted-catalog` and `x-nurse-dev-sync`. The jobs fail closed
  without them. A plan without environments for private repositories would lose this limit.
- The repository is public since 2026-12-25. The pull request of a fork can run its own copy of
  `ci.yml` and report every gate as green, so the gate counts only runs that a push or a manual
  start of this repository created. No workflow has a `pull_request` trigger, and CircleCI does
  not build pull requests of forks. A maintainer verifies such a contribution by reading it and
  pushing it to a branch of this repository.
- A fine-grained GitHub token cannot read check annotations. The refusal is recognized by the
  recorded shape of the jobs. A wrong match costs one CircleCI run and never a green gate.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Run both providers on every push | Spends both credits at once |
| Switch on any failure | A red test would move verification and hide the failure |
| A classic GitHub token that can read annotations | Its scope reaches every repository of the account |
| A CircleCI job on the normal configuration that cancels the rest | The large executors would already be starting |
| Give the decision credential to every branch | A pushed branch could read it |
| Run the decision script of `main` on every branch | The branch also controls the pipeline file that calls the script |
| Commit the task board to `main` or `dev` | The owner refused automated commits there |
