# 0021: Bun tooling with Node.js production

- **Status:** Superseded by 0049 for the production runtime. Originally accepted on 2026-12-12
- **Date:** 2026-12-12
- **Deciders:** Eduardo Almeida
- **Related specs:** 010-development-toolchain; 001/NFR-006; 002/NFR-007

## Context

The owner selected Bun for development and all tooling, while retaining Node.js in
production. Current installation/orchestration uses pnpm; unit/integration verification
uses Vitest/V8; first-party CLIs and process launchers explicitly select Node. Merely
prefixing existing commands with `bun run` can still select Node through a shebang or child.

## Decision

The proposed implementation uses one pinned Bun toolchain and text lockfile, native
`bun test`, and explicit Bun execution for JS/TS tools. Preserve TypeScript, ESLint,
Playwright, Next and Vite as tools/frameworks. Keep runtime-neutral application code and
existing Node production entry points. Node is allowed as the application under production
acceptance, never as a silent fallback for an engineering command.

The global 99% line gate uses a Bun-executed LCOV checker with an exhaustive production
source inventory. Bun's built-in per-file threshold is not equivalent to the current
global line-only gate. Missing executable files fail rather than disappearing from the
denominator. Retain existing exclusions and reject malformed/stale evidence. No Jest or
V8 runtime is added merely to collect coverage; x-nurse requires lines, not a new branch gate.

The single PR carries spec, plan, tasks, native runner changes, lockfile/workspaces,
scripts/children, hooks, CI and documentation. Defaults proposed for approval are Bun 1.4.5
(installed and demonstrated by the owner's supplied engineering reference), isolated
installs, isolated test globals and at most four test worker processes. Before adoption,
check the pin's security advisories; any necessary patch update is pinned and revalidated
inside the same PR, with its reason recorded. No floating latest version.

## Consequences

- Production compatibility is proven independently under Node 22, the existing CI runtime.
- Faster iteration does not depend on weakening full pre-push/CI verification.
- Native modules, subprocesses, environment loading and coverage need migration evidence.
- New tooling helpers use small SOLID classes, strict types and injected dependencies at
  actual boundaries under constitution XI. Existing script entry files only compose them.
- A failed compatibility gate is fixed in this PR; exceptions need an explicit owner scope
  revision. The migration cannot claim Bun-only tooling while delegating to Node unnoticed.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Bun install plus unchanged Node/Vitest scripts | Does not satisfy the owner's complete tooling requirement |
| Replace product adapters with Bun-specific HTTP/SQL/password APIs | Changes production behavior and breaks the requested Node boundary |
| Replace TypeScript/ESLint/bundlers at the same time | Enlarges scope and confounds performance/compatibility attribution |
| Dual canonical lockfiles or a long transition across PRs | Creates ambiguous dependency state and conflicts with the single-PR request |
| Copy a much larger reference project's coverage/CI architecture | Adds unneeded complexity; current requirement is one global line gate |

## Security pin verification

The implementation pins Bun 1.4.5 because the official 2026-11-19 security release fixes
TLS, DNS and HTTP vulnerabilities affecting earlier versions. The approved plan explicitly
allows a necessary security patch with evidence in the same PR. The macOS arm64 release
archive SHA-256 was verified against the official release asset digest.

Source: https://bun.com/blog/bun-v1.4.5 .

## Version-reference clarification

The initial reference-project probe used Bun 1.4.2. The final implementation selects
1.4.5 for the security fixes described above; the reference probe is not evidence that
the full project already passed on the final pin. Installation, native dependencies,
tests, builds and application compatibility are verified separately for 1.4.5.
