# 0081: A branch tests what it changes, and `dev` tests everything before production

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 010-development-toolchain, 026 (provider and gates), 040-server-panel

## Context

The owner finds the verification of a pull request too expensive. The measures below come from the runs of
2026-12-26 to 2026-12-29.

| Measure | Value |
| --- | --- |
| Wait for one complete run | 23 to 26 minutes |
| Machine time of one complete run | 126 and 149 minutes, in two runs |
| Product in the browser (`e2e-main`, four machines, and `e2e-isolated`) | 78 and 95 minutes of that time |
| Unit tests and coverage (`verification`) | 24 and 29 minutes |
| Panel laboratory (`panel-e2e`) | 13 minutes |
| Security scan (`zap-baseline`) | 10 minutes |

The load and performance part of the panel laboratory is only about 3 minutes (an estimate). The browser tests of the
product are most of the time, also for a branch that does not touch the product. The owner decided on 2026-12-29 to test
only what changed.

## Decision

1. On GitHub Actions, a job named `scope` compares a branch with its start on `dev` and chooses the browser jobs.

   | The branch changes | Browser jobs |
   | --- | --- |
   | Only documents | None |
   | Only the owner's server, its panel, or the shared kit | The panel laboratory |
   | Only the product | The product in the browser and the security scan |
   | The lockfile, the pipeline, or the tools of the pipeline | All |

2. Static checks, every unit test, and the coverage gate run on every branch. They are the cheap part, and the gate of 99%
   needs all of them.
3. The panel laboratory has a functional mode for a branch. The complete mode adds the load ordered by the job, the time of
   the search in one million requests, the budget of the page and of the agent, and the page open for ten minutes.
4. `dev` and `main` run every job in the complete mode. Only their run verifies a commit for production.
5. Any doubt runs everything: an unknown file, a comparison that fails, a branch without a name.
6. CircleCI has no job that can choose, so it runs everything while it is the active provider.

## Consequences

- A branch of the panel no longer pays for about 90 to 105 minutes of machine time of the product.
- A change of shared code, such as `packages/domain`, still runs the whole product. That is the proof that the owner asked
  about, and it stays.
- A slow page, or a break between areas that the table does not see, is found on `dev` and not in the branch.

| Risk | Mitigation |
| --- | --- |
| A break enters `dev` | `dev` runs everything, and a red `dev` cannot go to `main` |
| Nobody sees that `dev` is red | The author of the merge follows the run of `dev` and corrects it |
| The run of a branch is taken for the one of `dev`, with the same commit | The gate counts only the runs of `dev` and `main` |
| The functional mode is taken for the complete one | The complete mode fails without the lines of its four measures |
| A new folder is in no area | It counts as product |

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Reuse on `dev` the result of an identical branch | The branch no longer runs everything, so `dev` has something new to prove |
| Choose each browser test file by the application that it opens | 80 of 194 files do not name their application. It would save about a third and weaken the exact inventory of the browser gate |
| Choose the unit tests too | The coverage gate needs all of them |
| Remove tests, or raise their limits | Production would lose the proof |
