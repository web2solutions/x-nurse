# Tasks 010: Faster development and verification

> XNU-361 supersedes the original Node host, launch and verification requirements below.
> The current production contract is 010/FR-006, decision 0049 and the XNU-361 section
> at the end of this document. Earlier entries describe the original toolchain migration.

> Checked migration tasks cite historical delivery evidence. They do not say that this
> documentation PR ran a fresh full release gate. Current pre-push/CI separation follows
> 010/AC-007.1 and spec 024; current provider verification follows 026/FR-006. New work
> starts from `origin/dev` and targets `dev`, as AGENTS.md requires.


- **Spec:** [spec.md](spec.md), Implementing (approved by the owner on 2026-12-12)
- **Plan:** [plan.md](plan.md), Approved
- **Last updated:** 2026-12-28 (XNU-223 traceability reconciliation)
- **Backlog/owner:** XNU-160, Codex; this table is requirement traceability, not a second backlog

The owner approved the specification, plan and ADR0021 on 2026-12-12.
Write each regression test before the corresponding implementation. Keep all changes in
one PR; no intermediate cutover reaches main.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Capture baseline test/case/skip and production-source manifests, dependency graph and paired benchmark conditions from an unchanged isolated main checkout. | FR-001/003/004/007; AC-003.1/004.1/007.2 | Owner approval | SHA-bound manifest; 263 test files and 71 browser files reconciled or current additions explained; baseline gates reported honestly |
| T-002 | Add failing policy tests for exact toolchain pin, frozen-install drift, security overrides/trust/age mapping and accidental tool-runtime fallback. | FR-001/002/008; AC-001.1/001.2/002.1/008.1 | T-001 | Wrong pin/graph/policy/child runtime produces nonzero status before implementation |
| T-003 | Snapshot and hand-map pnpm policy, remove pnpm-workspace.yaml before conversion in the disposable copy, migrate metadata/config/lockfile and forbid workspace-file reintroduction. | FR-001; AC-001.1/001.2; NFR-001/004 | T-002 | Two clean frozen installs, classified dependency/platform/peer graph diff, argon2 hash/verify on macOS+Linux, audit/trust/age checks pass |
| T-004 | Add failing coverage-policy fixtures for global 99%, missing/unimported source, type-only modules, malformed/stale/duplicate LCOV and path normalization. | FR-004; AC-004.1/004.2 | T-001 | Each bad fixture fails; a valid exact 99% report passes, 98.999% fails |
| T-005 | Migrate native test imports/types/discovery and per-file isolation; preserve lifecycle timeouts, CLI/snapshot assertions and PGlite cleanup. | FR-003; AC-003.1; NFR-001/002 | T-003 | Complete native inventory matches baseline, no added skips/retries; architecture planted violation and PGlite/RLS/crypto tests pass |
| T-006 | Implement exhaustive source/LCOV reconciliation and global line gate; remove Vitest/V8/config after proof. | FR-004; AC-004.1/004.2; NFR-001 | T-004/005 | Complete source/report comparison, all negative fixtures and full99% gate pass; report denominators reviewed |
| T-007 | Add failing launch/env/error/interrupt tests for developer/CLI/E2E orchestrators, including spaces/CWD/missing env and Node-only flag leakage. | FR-002/008; AC-002.1/002.2/008.1 | T-002 | Current Node/pnpm child invocations and incorrect cleanup/env behavior are detected |
| T-008 | Migrate all JS/TS commands and child tools to explicit Bun; separate Bun API development and Node production entry points. | FR-002/006/008; AC-002.1/002.2/006.1/008.1 | T-007 | Command/runtime matrix covers lint/type/build/guard/secret/architecture/audit/DB/operator/import/seed; only owned descendants stopped |
| T-009 | Add runtime-boundary tests: Bun-only import/global rejection in production graph and actual Node production startup with Bun absent from application-host environment. | FR-006; AC-006.1; NFR-001 | T-005 | Planted Bun dependency fails; existing Node loader, API and Bun-built Next output run under Node 22 |
| T-010 | Migrate Playwright runner/workers/configs and test helpers, keeping three databases, offset guards, environment-specific builds and no server reuse. | FR-002/005; AC-002.1/005.1; NFR-002 | T-008 | Normal/empty/guide-seed browser suites through Bun tools and Node hosts pass against real Postgres; shared-catalog isolation proof passes |
| T-011 | Add/run a focused Bun-hosted development smoke using real application UI/API/persistence; verify watch edits and shutdown. | FR-002/005/007; AC-002.2/005.1/007.1 | T-008/010 | Real login/persistence/public rendering and restart/edit behavior pass; process/port cleanup verified |
| T-012 | Migrate hooks and both CI jobs to pinned Bun tooling, preserving checks/e2e identities, Node production host and every existing gate. | FR-008; AC-008.1; NFR-001/004 | T-006/009/010/011 | Pre-commit branch refusal/guard/lint/architecture; commit-msg; pre-push stdin handling/full checks; CI full real-Postgres suite |
| T-013 | Add focused/watch commands and update active developer/agent/operations documentation; validate a fresh-checkout rehearsal. | FR-007/008; AC-007.1/008.1 | T-008/012 | Commands use locked local tools, forward filters, retain full gates; no current pnpm/Node-tooling invocation outside declared baseline history |
| T-014 | Run the finite paired benchmark; mitigate bottlenecks using bounded workers/startup changes; attach workload and source/coverage comparisons. | FR-007; AC-007.2; NFR-003 | T-006/012/013 | Three paired focused and complete-check samples: 20% faster matched focused subset; covered full-suite phase and baseline case reconciliation reported separately; full-check median within 5%; cold install separate |
| T-015 | Rebase onto latest main, preserve other agents' additions, publish one implementation PR naming XNU-160 and qualified010/001/002 requirements. | FR-001–008; NFR-001–004 | T-014 | Latest-head independent review, resolved comments, green checks/e2e, no conflicts; macOS/Linux and Node-only app-host evidence linked |
| T-016 | Merge under AGENTS section8, non-forced fast-forward dev, verify refs/core.bare, update spec/index/Linear/ai-memory and shared handoff. | FR-008; AC-008.1; NFR-004 | T-015 | Matching main/dev or explicit divergence stop; release record names exact commits and reports |
| T-017 | Configure CircleCI after Bun implementation, preserving every checks/e2e gate, exact toolchains, service isolation, secrets and evidence. | FR-005–008; AC-005.1/006.1/008.1; NFR-001/004 | T-012 | Configuration validation, automated gate parity and real CircleCI checks/e2e pass; XNU-161 |
| T-018 | Keep the required quality gate on the active provider of spec 026, CircleCI or GitHub Actions, after its proof. Auxiliary GitHub Actions may also remain, including the required `only-dev` source-branch guard on pull requests into `main`. Validate the final candidate with current branch checks and independent review. | FR-008; AC-008.1; NFR-001/004 | T-017 | `checks`, `e2e` and `zap-baseline` of one provider on one commit stay the required quality gate (026/FR-006); auxiliary workflows may remain; `only-dev` stays required; final head green on that provider; PR/operations documentation identify the provider |

## Progress

- [x] T-001
- [x] T-002
- [x] T-003 (PR #126 / XNU-160, merge `24fbad31`: `bun.lock` and `bunfig.toml` present, `pnpm-workspace.yaml` and `pnpm-lock.yaml` absent; policy, lock-graph and runner-cleanup evidence files in this spec folder; two clean frozen installs with Argon2 hash/verify evidence in `verification.md`; `frozen-install.test.ts` and `toolchain-policy.test.ts` re-run green 2026-12-27 on dev head `79aa2b18`)
- [x] T-004
- [x] T-005
- [x] T-006
- [x] T-007
- [x] T-008
- [x] T-009
- [x] T-010
- [x] T-011
- [x] T-012 (PR #126 / XNU-160 migrated the hooks and CI to Bun and preserved pre-push stdin draining. The current `.husky/pre-push` runs toolchain, name guard, lint, typing and secrets; spec 024 moved complete coverage to CI. Historical parity evidence: `tools/tooling/src/circleci-parity.test.ts`, `pre-push-parity.test.ts` and `engineering-process.test.ts` re-run green 2026-12-27 on dev head `79aa2b18`. This is not a claim that pre-push still runs the entire test suite.)
- [x] T-013
- [x] T-014 (XNU-233, paired medians and inventory in verification.md)
- [x] T-015 (PR #126 / XNU-160: rebased head `215d9bfe` preserved main's additions; independent W2 review approved with no must-fix; CircleCI and GitHub Actions checks/e2e green on the head; one implementation PR naming XNU-160 and the qualified 010 requirements)
- [x] T-016 (PR #126 merged as `24fbad31` under AGENTS.md §8 with a merge commit after review and green gates; XNU-160 closed Done; primary checkout `core.bare` verified `false`; Linear/memory delivery records updated; XNU-223 completes the remaining spec/index evidence reconciliation in this PR)
- [x] T-017 (XNU-161 Done: `.circleci/config.yml` validated by real CircleCI runs on the pinned Bun toolchain with service isolation and the restricted `sync-dev` context; automated parity re-verified by `circleci-parity.test.ts` green 2026-12-27)
- [x] T-018 (owner amendments 2026-12-19 and 2026-12-24 via XNU-224 and XNU-325, decision 0042: the required gate runs on the active provider of spec 026, CircleCI or GitHub Actions, per 010/FR-008 and 026/FR-006; auxiliary GitHub Actions remain, including the required `only-dev` guard on pull requests into `main`; XNU-355 verified `checks`, `e2e` and `zap-baseline` green from one provider on the same commit `1644fa2e` on 2026-12-26, and `bun run ci:gate` names the active provider per 026/FR-006)

## Done when

- [ ] Every FR/NFR and acceptance criterion has passing evidence in this PR.
- [ ] All existing cases and coverage source paths are reconciled; no runtime fallback is hidden.
- [ ] Real browser/API/Postgres acceptance passes on the pinned Bun production host and toolchain (0049).
- [ ] Latest-head independent review and all CI gates are green.
- [ ] Owner-approved scope is integrated; spec/index/Linear/memory accurately reflect delivery.

T-016 regression (XNU-286, AC-008.1): exercise the sync script against local
Git repositories with equal-tree promotion, stale main, dev ahead, independently
reconciled trees, and conflicting changes. Verify the actual remote ref after each run.

Planning completeness is not implementation completion. Nothing above is checked merely
because a research probe or document exists.

## XNU-361 · Bun production and Actions priority

- [ ] T-361a — Partial production-host evidence (FR-006, AC-006.1): PR #322 / XNU-361, merge `51045508`, migrated API and Next starts to the pinned Bun; `application-runtime.cjs` and `tools/toolchain/src/runtime-guard.test.ts` enforce that runtime. Main/isolated CI set `E2E_SITE_PRODUCTION=1`, while `playwright.config.ts` still serves the customer and backoffice through Vite. The historical browser claim does not establish every authenticated path against built front ends. Retain the complete production-artifact acceptance proof under XNU-223 before closing this audit row.
- [ ] T-361b — Partial release evidence (FR-006, AC-006.2): CI bootstrap and `.circleci/zap-baseline.sh` launch API/Next on Bun and ZAP serves built static customer/backoffice files. This is distinct from authenticated browser acceptance; hosted verification was recorded on XNU-361 in 2026-12-25. Bind the required runtime, hosted configuration and browser/security receipts to the release being accepted before closing; source configuration or an issue status alone is not that receipt.
- [x] T-361c (FR-007, AC-007.3, 024/AC-011.2 — PR #322: cross-branch timing restore validated against revision, Bun build, lockfile and measured inventory; wrong branch, fork, failed run, wrong revision, expired or oversized data fail closed; frozen shared coverage order keeps every gate mandatory; `actions-timings.test.ts` and `tools/affected` suites re-run green 2026-12-27)
- [x] T-361d (FR-008, AC-008.1 — PR #322: toolchain policy inverted to require Bun for production starts and reject Node engine declarations in app sources; `toolchain-policy.test.ts`, `provider-parity.test.ts` and `engineering-process.test.ts` re-run green 2026-12-27)

- [x] T-277 · XNU-277 · FR-005 / AC-005.1. Exercise the local preflight before any migration. Preserve explicit owned offsets and the isolated CI services.
