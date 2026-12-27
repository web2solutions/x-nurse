# 0056: Jenkins is the only verification provider

- **Status:** Proposed
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida
- **Related specs:** 036-jenkins, 035-own-server, 026-two-ci-providers, 027-smarter-testing. When accepted and proven, it supersedes 0022 and 0042, and the CircleCI clauses of 0044, 0045, 0046, and 0048.

## Context

CircleCI and GitHub Actions run the same pipeline, and a switch chooses between them when
credit ends. On 2026-12-26 the owner decided to install Jenkins and to stop using both.

A complete run on GitHub Actions (51971113689) used about 102 machine-minutes in twelve
jobs, up to eight at a time. The product server of spec 035 has 2 vCPUs and 2 GB, which
cannot run Jenkins, browsers, and PostgreSQL beside the product. The repository is public.
A worker runs code that a pull request brings, so a worker on the product server would put
health data and secrets within reach of that code.

## Decision

- **Machine.** Jenkins runs on a machine of its own, never on the product server. The
  product server accepts from it only the release key, which can only start a release.
- **Pipeline.** A `Jenkinsfile` calls the scripts the two present pipelines already call.
  The logic stays in the repository scripts.
- **Isolation.** Each gate runs in a disposable container with its own PostgreSQL 16. The
  Jenkins controller runs no build.
- **Configuration.** Jenkins Configuration as Code and a pinned plugin list are committed.
- **GitHub.** Jenkins polls for commits and writes commit statuses with a GitHub App limited
  to this repository. The page is reached through SSH.
- **Forks.** They do not run by default, and never receive a credential.
- **Change of provider.** GitHub Actions stays active until ten commits agree. One change
  then makes the Jenkins results required and removes `.circleci/`, `.github/workflows/`,
  the provider switch, and their secrets.

## Consequences

- There is no credit limit and no provider switch.
- The owner's team updates and repairs Jenkins. While it is down, nothing merges.
- With one machine, fewer jobs run at the same time, so a run takes longer than today.
- The timing and rerun features of CircleCI (027) end. The split by recorded time stays in
  the repository scripts.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Jenkins on the product server | There is not enough memory, and code under test would run beside health data. |
| Keep one present provider in reserve | The owner decided to stop using both. |
| The owner's Mac as the only worker | It sleeps and is shared with daily work. It stays an option without extra cost. |
| Remove the present providers first | Merges would have no gate until Jenkins is ready. |
