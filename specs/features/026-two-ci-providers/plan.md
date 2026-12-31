# Plan 026: Two verification providers and a current README

- **Spec:** [spec.md](spec.md) (Implementing)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved the plan of this feature on 2026-12-24 |
| II. Spec is source of truth | Pass | 010, 019 and 024 are amended in the same change |
| III. Testable requirements | Pass | Every criterion has an automated test; the live switch is listed in section 7 |
| IV. Traceability | Pass | Tests carry the qualified IDs |
| V. Explicit uncertainty | Pass | The cost on GitHub Actions is stated as not measured |
| VI. Health data is sensitive | N/A | Test records and issue counts only |
| VII. Simplicity | Pass | One variable, one switch module, shared scripts |
| VIII. Decisions are recorded | Pass | 0042 |
| IX. Public artifacts stay neutral | Pass | Name guard |

## 2. Approach

Both providers call the scripts of `.circleci/`. `provider.sh` maps the variables of each
provider to neutral names, so a script does not know which provider runs it. `test-suite.sh` is
the exception: CircleCI has its own test-suite runner (spec 027), which GitHub Actions does not
have. On GitHub Actions the script discovers the same files, deals them out to the workers in turn
and calls the programs that `test-suites.yml` names. A test compares the two. A repeated job gets
the same share, so its receipt stays complete without the saved slice of decision 0045.

CircleCI starts with a decision job (`config.yml`) that continues into `pipeline.yml`. While the
switch is off the decision needs no toolchain and no request. On `main`, while GitHub Actions is active, it
waits up to four minutes to see a job of that commit start. It returns to CircleCI only when
GitHub refused every starting job. On other branches the job has no credential, so CircleCI
verifies the commit.

GitHub Actions skips its verification jobs unless `CI_PROVIDER` is `actions`. A failed CircleCI
status starts `ci-provider.yml`, which asks CircleCI for the recorded reason. Only
a reason that ends in `no-credits-available` moves the variable and starts the verification.

`RequiredGate` holds the one definition of a verified commit. The deploy workflow and the merge
rule both call it through `bun run ci:gate`. The deploy adds `--hosted`, which also asks for
`hosted-catalog-seed` from the same provider (019/FR-009).

A verification stops at its first failure (FR-011) at three levels. The suite: the browser runner
passes `--max-failures=1` and a coverage shard passes `--bail=1`. Playwright counts a failure only
after the last retry, so an unstable test stops nothing. The job: `fail-fast` stops the other slices.
On GitHub Actions, `keep-e2e-status.sh` also ends the isolated job at the first failed suite. The
run: one `stop-after-*` job for each verification job calls `gh run cancel` when that job, or a job
that it needs, failed. Those jobs check out nothing and hold only `actions: write`. The full local
commands do not pass these options. CircleCI stops only the suite (027/AC-010.5).

While CircleCI is active, the decision job also chooses the browser jobs (FR-016, decision 0087).
`choose-jobs.sh` runs `tools/affected/src/scope.ts`, and `continue.sh` passes `product` and `panel` to
`pipeline.yml`. Any failure leaves both `true`. A job that is left out publishes no status, so the commit
of such a branch is not verified. CircleCI ignores a dependency that a filter left out, so `e2e` and
`dev-verified` carry filters of their own.

The README board is drawn as SVG from Linear. A script builds a commit that contains only the
image and pushes it to `readme-status`, without a checkout.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `pipeline.yml`, `ci.yml`, `provider.sh`, `test-suite.sh` | `provider-parity.test.ts`, `provider-scripts.test.ts` |
| FR-002, FR-007 | `config.yml`, `decide-provider.sh`, `continue.sh`, job conditions | `provider-scripts.test.ts`, `provider-parity.test.ts`, `cli.test.ts` |
| FR-003, FR-004, FR-005 | `ProviderSwitch`, `CircleCiJobs`, `ci-provider.yml` | `cli.test.ts` with recorded answers |
| FR-006 | `RequiredGate`, `deploy-vercel.yml`, `AGENTS.md` | `cli.test.ts`, `deploy-provider-gate.test.ts` |
| FR-008 | `README.md` | `readme.test.ts` |
| FR-009, FR-010 | `LinearStatus`, `StatusBoard`, `publish-status.sh`, `readme-status.yml` | `board.test.ts` |
| FR-011 | `SmarterBrowser`, `TestCommand`, `keep-e2e-status.sh`, `fail-fast` and the `stop-after-*` jobs of `ci.yml` | `smarter-browser.test.ts` with real Playwright, `selection.test.ts`, `provider-parity.test.ts`, `circleci-parity.test.ts`; runs with a failure made on purpose |
| NFR-001 | Keys go through the environment and standard input | Sentinel credentials in the tests above; `bun run secrets` |
| NFR-002 | Pinned actions, `permissions` per job | `provider-parity.test.ts` |
| NFR-003 | 16 looks, 15 seconds apart | `cli.test.ts` |
| NFR-004 | `config.yml` names the context only for `main`; each job with a credential names its environment; the branch limits enforce it | `provider-scripts.test.ts`, `provider-parity.test.ts`; owner's configuration |
| NFR-005 | No `pull_request` trigger; `main-source.yml` checks out nothing; `GitHubRepository` drops runs of forks | `provider-parity.test.ts`, `cli.test.ts`, `deploy-provider-gate.test.ts`; CircleCI setting |

## 4. Data model

Not applicable.

## 5. Interfaces and contracts

- `CI_PROVIDER`: absent (switch off), `circleci` or `actions`. Any other value is an error.
- `bun run ci:gate <full-sha>` prints `circleci`, `actions` or `none`.
- `bun run readme:linear <file>` writes the board. It writes nothing when Linear fails.

## 6. Security and privacy

| Credential | Where | Used for |
| --- | --- | --- |
| `CIRCLECI_READ_TOKEN` | GitHub environment `x-nurse-ci-provider` | Read why a CircleCI job failed |
| `XNU_CI_PROVIDER_TOKEN` | GitHub environment and CircleCI context `x-nurse-ci-provider` | Read runs, write the variable |
| `LINEAR_API_KEY` | GitHub environment `x-nurse-readme-status` | Count issues |
| Hosted catalog and dev sync credentials | GitHub environments restricted to `main` | The two `main`-only jobs |

The switch and the board run the copy of their workflow on the default branch. The CircleCI
decision job receives its credential only on `main`. A branch can change `config.yml` and name the
context, so the file alone is not a control. The context must carry this expression restriction:

```text
pipeline.git.branch == "main" and not job.ssh.enabled
```

Every GitHub environment above allows deployments from `main` only. None of these values is a
repository secret, because any pushed branch can read those.

The token is limited to this repository, with Actions read and Variables write only.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A real switch cannot be proven before a credit ends | Recorded answers of both refusals in the tests; the switch stays off by default |
| GitHub does not let the limited token read the billing annotation | Recognize the recorded shape; match the text when it is readable |
| The two files drift apart | The parity test removes and changes every command on each side and must fail |
| A repeated refusal loops | One verification per commit; a refused run counts as one |
| A branch reads a credential through a changed workflow | Credentials live in GitHub environments and a CircleCI context that only `main` can use; each token has the least access it can have |
| A stopped run is taken for a verified commit | `RequiredGate` counts only the conclusion `success` |
| The cost on GitHub Actions is unknown | The README says so; the first run replaces the sentence |

## 8. Decisions

[0042](../../decisions/0042-two-ci-providers.md), which amends
[0022](../../decisions/0022-circleci-continuous-integration.md).

## 9. Rollout

1. Merge to `dev` with the switch off. CircleCI verifies as before.
2. Promote `dev` to `main`. Before that, a status event starts nothing (spec section 11).
3. The owner adds the credentials to the environments and to the CircleCI context.
4. A change sets the `provider-switch` default to `true` and reaches `main`. The variable does
   not exist yet, so the decision on `main` answers CircleCI. This order matters: with the
   variable at `actions` and the parameter still `false`, both providers would run the catalog
   refresh and the `dev` sync for one commit.
5. The owner enables the `CI` workflow. A manual run proves the mirror and measures its cost.
6. The owner creates the variable `CI_PROVIDER` with the value `circleci`. The switch is on.

To roll back, delete the variable `CI_PROVIDER` first and then set `provider-switch` to `false`.

## Protection of main

Keep the trusted source check credential-free. On pushes to dev, run the existing provider gate with read-only permissions against the exact commit. Require both checks on main, with resolved conversations, merge commits only and no bypass. Never combine providers. Bound waiting and fail on timeout. Recheck the head at promotion.

[Ruleset 30530849](https://github.com/web2solutions/x-nurse/rules/30530849)
targets main without bypass actors. Require the GitHub Actions checks
`only-dev` and `dev-verified`, strict base currency, resolved conversations
and merge commits. The ruleset blocks deletion and non-fast-forward updates.
Independent latest-head review remains an explicit merge condition under
AGENTS section 8. It is not an approval count in the ruleset. A provider
timeout or failure requires a fresh complete provider result and a rerun of
`dev-verified` on that commit. Do not bypass or remove a required check.
Verify both contexts again during the next owner-authorized promotion.

With decision 0087 the owner does these steps, after the pull request 381 reached `main`:

1. Make the repository private, reactivate the CircleCI webhook, and set `CI_PROVIDER` to `circleci`.
2. After the first run of `dev` with these jobs, change the ruleset of `main`: require
   `ci/circleci: only-dev` and `ci/circleci: dev-verified` in place of the two GitHub Actions checks.
3. Confirm that GitHub enforces the ruleset on the private repository of the current plan.
