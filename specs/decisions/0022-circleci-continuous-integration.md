# 0022: CircleCI continuous integration

- **Status:** Accepted, amended by [0042](0042-two-ci-providers.md)
- **Date:** 2026-12-12
- **Deciders:** Eduardo Almeida
- **Related specs:** 010/FR-005–008, 010/NFR-001–004; Linear XNU-161 and XNU-160

## Context

The owner instructed the team to retire GitHub Actions after the Bun tooling work and
configure CircleCI. The connected CircleCI project already receives pull request events,
but the repository has no pipeline configuration. The application must retain Node.js
production execution and every existing verification gate.

## Decision

Use CircleCI for the existing checks and end-to-end jobs. Complete the Bun implementation
first, then configure and prove the replacement pipeline in the same atomic delivery PR.
Retain the Actions workflow until the CircleCI jobs pass on the candidate source. Remove
the retired workflow only after that proof and verify the final CircleCI-only commit.

Pin toolchains and execution images; install frozen dependencies with the canonical Bun
installer. Preserve lint, every typing configuration, native tests, exhaustive raw 99%
coverage, architecture, name/secret guards, audit, builds, runtime evidence and all real
Postgres browser contexts. Provision three isolated databases and Mailpit for browser
verification. Never expose private name patterns or cache credentials, databases or state.

## Consequences

The provider changes; product behavior, runtime boundaries and acceptance scope do not.
CircleCI configuration validation and a parity check protect the gate inventory. Pipeline
results must be green and independently reviewed before merge. Existing branch protection
is inspected before cutover; required contexts, if configured, must follow the new jobs.
Missing permissions or secret values are explicit provisioning failures, never a passing
skip. The existing fail-closed guard remains active while provisioning is corrected.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep Actions as the permanent provider | Conflicts with the owner's explicit provider decision |
| Disable Actions before CircleCI runs | Leaves an unverified delivery gap |
| Reduce checks during migration | Violates the approved specification's quality requirements |
