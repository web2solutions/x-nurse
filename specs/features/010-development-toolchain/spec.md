# Spec 010: Faster development and verification

- **Status:** Implementing (approved by Eduardo Almeida on 2026-12-12)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-11
- **Last updated:** 2026-12-28
- **Related:** 001/NFR-006; 002/NFR-007; constitution XII; decisions 0001, 0005, 0018 and 0021 and 0049; Linear XNU-160, XNU-223, XNU-224, XNU-361

## 1. Problem

Developers and agents repeatedly install dependencies, start local services and run quality
gates. The owner requests a faster development toolchain while using Bun in production and retaining all existing quality and security guarantees.

## 2. Goals

- One reproducible toolchain for installation, development, tests and engineering commands.
- Faster feedback, with measured comparisons against the same source and workload.
- Equivalent automated verification, database isolation and production compatibility.
- Deliver the complete migration in one reviewed pull request.

## 3. Non-goals

- Product behavior, UI, API contracts, database schema or catalog changes.
- Changing frameworks, password algorithms or persistence adapters.
- Unrelated dependency upgrades, deleting tests or weakening quality gates.

## 4. Users and roles

| Role | Description | Need |
| --- | --- | --- |
| Developer or agent | Works in an isolated checkout | Fast, deterministic commands and clear failures |
| Reviewer | Verifies the migration | Comparable reports and complete acceptance evidence |
| Release operator | Runs the production application | Bun compatibility on hosted and self-managed deployments |

## 5. User scenarios

### Scenario 1: Develop and verify

1. Install the pinned development toolchain and frozen dependencies in a fresh checkout.
2. Start the local application and receive feedback while editing.
3. Run a focused test, then the complete pre-push and CI gates.
4. Inspect reports that identify the tool versions, tested source and measured durations.

### Scenario 2: Release the application

1. Produce the application using the development toolchain.
2. Start its production entry points in the production runtime.
3. Drive the actual application through browser tests against an isolated real database.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Installation must reproduce the resolved dependency graph, workspace boundaries and approved dependency security policy. | Must |
| FR-002 | All first-party JavaScript/TypeScript engineering commands and their JavaScript child tools must execute in the selected development runtime. | Must |
| FR-003 | The complete existing unit/integration suite and architecture checks must execute natively in that runtime, retaining assertions, isolation and failure behavior. | Must |
| FR-004 | Complete verification must retain the production-source coverage scope named by spec 024 and the global 99% line gate; omitted source files must not create a passing report. Spec 024 adds the product front ends and keeps the prototype front ends. | Must |
| FR-005 | Browser verification must retain real screens, API and database reads/writes, including normal, empty-catalog and guide-seed suites. | Must |
| FR-006 | Production entry points, application processes in CI and the hosted API must run on Bun without a Node executable. Verify the pinned toolchain locally and in CI and the supported matching Bun minor on Vercel. | Must |
| FR-007 | Developers must have fast focused/watch commands and a complete release gate, with comparable timing evidence. | Must |
| FR-008 | Hooks, CI, current instructions and operational documentation must use the canonical commands consistently. The required gate runs on the active provider, CircleCI or GitHub Actions, as spec 026 defines it. GitHub Actions may also run auxiliary automation. | Must |

### Acceptance criteria

- **AC-001.1** — Given a fresh checkout with the pinned toolchain, when frozen installation
  runs twice, then manifests/lockfile are unchanged and both installs resolve the same graph.
- **AC-001.2** — Given a changed dependency, unapproved lifecycle script or lost security
  override, when the installation/security gate runs, then it fails with an actionable error.
- **AC-002.1** — Given the command inventory, when installation, development, lint, typing,
  build, database, import, seed, audit and hook commands execute, then first-party and
  JavaScript child-tool execution uses the selected runtime; undeclared fallback fails.
- **AC-002.2** — Given a failed child or interrupt, when a command terminates, then its exit
  status is propagated and its own descendants are closed without stopping another checkout.
- **AC-003.1** — Given the baseline test manifest, when the native complete suite runs, then
  every existing case is accounted for, no new skips or retries hide failures, and database,
  architecture, CLI and snapshot assertions pass.
- **AC-004.1** — Given the current coverage scope and exclusions, when coverage is generated,
  then the complete source inventory is reconciled and global covered/executable lines are
  at least 99%, without rounding a failing result upward.
- **AC-004.2** — Given an unimported executable source file, a missing/malformed report, or
  a report below 99%, when the coverage gate runs, then it fails. Type-only files are
  identified explicitly rather than counted as covered executable code.
- **AC-005.1** — Given dedicated database instances and ports, when all three browser suites
  run through the selected test toolchain, then real application operations pass and no test
  records enter the shared development database.
- **AC-006.1** — Given production artifacts and dependencies, when Node is absent and production entry points start on Bun, then browser-driven authenticated persistence,
  public rendering and existing security scenarios pass against real database services.
- **AC-006.2** — The release verifies the hosted function configuration and Bun runtime.
  Browser checks and ZAP target Bun. A missing or unexpected runtime fails closed.
- **AC-007.1** — Given a chosen test or changed source, when focused/watch feedback runs,
  then the affected tests execute; complete CI verification on `dev` remains mandatory before
  production (026/FR-012). Spec 024
  keeps lint, typecheck, guard and secrets on pre-push and moves the 99% coverage gate to
  CI only.
- **AC-007.2** — Given comparable baseline and migrated runs, when performance is reported,
  then source, versions, hardware, cache state, concurrency, case count, durations and peak
  memory are recorded, with no claim based on unequal workloads.
- **AC-007.3** — On GitHub Actions a source-only branch with valid prior measurements from
  dev prioritizes affected tests. Missing or invalid history preserves full discovery. Both
  workers use the same order. No coverage result is reused.
- **AC-008.1** — Given a fresh agent/developer checkout, when documented setup, hooks and CI
  execute, then the same pinned commands and gates are used and production remains compatible.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Quality and security must not regress. | Same cases/source scope, 99% lines, strict typing, architecture, audit, secret/name guards and actual production browser proof |
| NFR-002 | Parallel work must remain isolated. | Bounded test workers, dedicated databases/ports, no server reuse, no edits to another checkout |
| NFR-003 | Improve development feedback measurably. | at least 20% lower median warm focused-test duration on the same representative subset without coverage; report full-suite gain separately; full verification median no more than 5% slower, measured as in the plan |
| NFR-004 | Migration must be atomic and reversible. | One PR, one canonical lockfile, no schema/data migration; rollback restores the previous toolchain together |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Development runtime | The owner's selected engine for engineering commands |
| Production runtime | Bun, as specified in decision 0049 |
| Complete gate | All currently required tests and quality/security checks |
| Coverage scope | The exact production-source inclusion/exclusion policy at migration baseline |

## 9. Health data and privacy

- **Data involved:** Disposable test accounts and test health records only; no new product data.
- **Who can see it:** Existing test/development operators under current access controls.
- **Retention and deletion:** Existing isolated test lifecycle. Reports must not contain
  passwords, tokens, encryption keys, private catalog inputs or sensitive payloads.

## 10. Edge cases and errors

- Incompatible tooling prevents completion; it does not authorize hidden runtime fallback.
- A missing dependency or coverage report fails closed; no automatic unpinned downloads.
- An occupied test port or wrong database fails before publishing/seeding test records.
- Engine-dependent paths, environment loading and native dependencies require explicit proof.
- Performance below the target requires profiling and mitigation in this PR, or an explicit
  owner revision of the target; repeated attempts do not replace measured evidence.

## 11. Open questions

No unresolved product questions. The owner approved this specification, plan and proposed
defaults on 2026-12-12 and instructed implementation in one PR, originally retaining Node.js production. The owner replaced that requirement on 2026-12-25.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-11 | Draft from the owner's tooling request; implementation not started | Codex |
| 2026-12-12 | Owner approved the specification and implementation plan; implementation started | Eduardo Almeida / Codex |
| 2026-12-19 | Owner amended FR-008: CircleCI stays the required gate, and GitHub Actions may remain for auxiliary automation (XNU-224). | Grok Build for Eduardo Almeida |
| 2026-12-21 | Spec 024 widens the coverage inventory to the product front ends and moves the coverage gate off pre-push onto CI. The 99% line gate stays. | Eduardo Almeida |
| 2026-12-24 | Owner amended FR-008: the gate runs on the active provider of spec 026 (XNU-325, decision 0042). | Claude Code for Eduardo Almeida |
| 2026-12-25 | Owner amended FR-006 for Bun in production and requested affected priority in Actions (XNU-361). | Eduardo Almeida / Codex |
| 2026-12-27 | Status header aligned to `Implementing` to match the README index after implementation merged (PR #126, PR #322); T-003, T-012, T-015, T-016, T-017, T-018 and T-361a–d reconciled against merged evidence and local re-runs (XNU-223). Approval of 2026-12-12 unchanged. | Kimi |
| 2026-12-28 | Distinguished historical migration evidence from current pre-push, active-provider and branch rules in plan.md and tasks.md; no requirement or runtime change (XNU-223). | Codex |
