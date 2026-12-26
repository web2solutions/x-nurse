# Spec 036: Jenkins verification

- **Status:** Draft
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-26
- **Last updated:** 2026-12-26
- **Related:** 010 (toolchain), 019 (hosted catalog seed), 024 (complete verification), 026 (two providers), 027 (smarter testing), 035 (own server), constitution III and XII, decision 0056, XNU-367, XNU-355, XNU-346

> The owner decided on 2026-12-26 to install Jenkins and to stop using CircleCI and GitHub
> Actions. This spec names the tools because replacing them is the request. Lines marked
> `[PROPOSAL]` are defaults the owner has not confirmed yet.

> On hold since 2026-12-26: the owner said that verification stays as it is, because there is
> no machine for Jenkins. GitHub Actions stays the active provider. Do not implement.

## 1. Problem

Verification depends on two outside providers, their credit, and a mechanism that switches
between them. The owner wants one provider under their own control. The present pipeline
uses about 102 machine-minutes for one commit, on machines larger than the product server
of spec 035, and the repository is public, so anyone can propose code to it.

## 2. Goals

- Every commit that needs verification today is verified by Jenkins, with the same gates.
- A pull request still shows whether each gate passed.
- Code under test never reaches the product server, its database, or its secrets.
- CircleCI and GitHub Actions are removed, with their secrets, after Jenkins is proven.

## 3. Non-goals

- Removing, weakening, or skipping an existing gate or test.
- Moving the repository, its pull requests, or its reviews out of GitHub.
- Running a second provider in reserve after the change.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Holds the Jenkins machine and approves releases | One place to see a run and to ask for a release |
| Agent or developer | Opens and merges pull requests | The result of each gate on the commit, and its log on failure |
| Outside contributor | Proposes code from a fork | A run only after a maintainer allows it |

## 5. User scenarios

### Scenario 1: A pull request

1. A commit is pushed to a pull request.
2. Jenkins runs every gate and writes each result on the commit.
3. The pull request is merged only when all of them are green.

### Scenario 2: A release

1. The owner asks Jenkins to release a commit of `main`.
2. Jenkins confirms the gates of that commit and runs the release of spec 035.

### Scenario 3: The change of provider

1. Jenkins runs beside the present provider on the same commits.
2. The results are compared, and the differences are resolved.
3. The owner approves, and the two providers are removed in one change.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Jenkins runs the gates that run today: checks, coverage order, verification, main and isolated browser suites, the empty catalog suite, and the security baseline, on real PostgreSQL 16. | Must |
| FR-002 | Each gate reports its result on the commit in GitHub under a stable name. | Must |
| FR-003 | Jenkins and its workers run apart from the product server. | Must |
| FR-004 | Code from a fork runs only after a maintainer allows that commit, and without secrets. | Must |
| FR-005 | The pipeline and the Jenkins configuration are kept in the repository. | Must |
| FR-006 | The other duties of the present pipelines continue: the `main` source rule, the `dev` synchronisation, the promotion check, and the README status. | Must |
| FR-007 | Jenkins runs the release of spec 035, only when the owner asks. | Must |
| FR-008 | CircleCI and GitHub Actions are removed only after Jenkins has proven the same results. | Must |

### Acceptance criteria

- **AC-001.1** — Given one commit, when Jenkins and the present provider verify it, then both
  run the same number of tests in each gate and reach the same result.
- **AC-002.1** — Given a pull request with a failing test, when Jenkins finishes, then the
  commit shows the failing gate and the pull request cannot be merged.
- **AC-002.2** — Given Jenkins is stopped, when a commit is pushed, then the pull request
  stays without a result and is not treated as green.
- **AC-003.1** — Given a running worker, when it tries to open the product server or its
  database, then the connection is refused.
- **AC-004.1** — Given a pull request from a fork, when it is opened, then nothing runs until
  a maintainer allows that commit.
- **AC-004.2** — Given an allowed run from a fork, when it lists its environment, then there
  is no secret in it.
- **AC-005.1** — Given an empty machine, when the setup of the repository runs, then Jenkins
  has the same jobs, without changes made by hand.
- **AC-006.1** — Given a merge of `dev` into `main`, when the gates pass, then `dev` receives
  that commit.
- **AC-006.2** — Given a pull request to `main` from a branch other than `dev`, when it is
  opened, then its source check fails.
- **AC-007.1** — Given an agent or a pull request run, when it tries to start a release, then
  Jenkins refuses.
- **AC-008.1** — Given ten commits in a row where both providers agree, when the owner
  approves, then the files, variables, and secrets of CircleCI and GitHub Actions are
  removed. [PROPOSAL: ten commits.]

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | A complete verification takes at most 60 minutes. [PROPOSAL] | Time of the ten comparison runs |
| NFR-002 | The Jenkins page is not reachable from the internet. | Outside port test |
| NFR-003 | Every run starts from a clean workspace and its own database. | Two runs at once do not affect each other |
| NFR-004 | Jenkins and its plugins have pinned versions and are updated at least monthly. | Setup check |
| NFR-005 | No secret appears in a log. | Existing log checks |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Gate | A group of checks that must pass before a merge |
| Worker | The machine, or part of it, that runs the code under test |
| Active provider | The provider whose results decide a merge. There is one at a time |

## 9. Health data and privacy

- **Data involved:** none. Tests use invented accounts. No worker receives a copy of a
  product database.
- **Who can see it:** maintainers see the logs. The result shown on GitHub is public.
- **Retention and deletion:** logs and test reports are deleted after 30 days.

## 10. Edge cases and errors

- **The worker is stopped during a run.** The gate reports a failure, never a success.
- **Two commits of the same pull request.** The older run is cancelled.
- **The disk fills up.** Old workspaces, images, and reports have fixed limits.
- **Jenkins has a security notice.** The page is closed to the internet, so the update can be
  made without stopping the product.
- **Work of other agents on the present pipelines.** They are told in Linear. The present
  provider keeps deciding merges until AC-008.1.

## 11. Open questions

Each one has a default that applies when the owner approves the spec without changing it.

- [PROPOSAL: Jenkins gets a machine of its own with at least 8 vCPUs and 16 GB. This is a
  second monthly cost. The alternative is the owner's Mac as the worker, at no cost, but
  verification stops while it sleeps and it competes with daily work.]
- [PROPOSAL: Jenkins asks GitHub for new commits every minute, instead of receiving calls,
  so that it needs no public address.]
- [PROPOSAL: the limits of NFR-001 and AC-008.1.]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-26 | Created from the owner's decision to use Jenkins only | Claude Code for Eduardo Almeida |
| 2026-12-26 | Put on hold by the owner: no machine for Jenkins | Claude Code for Eduardo Almeida |
