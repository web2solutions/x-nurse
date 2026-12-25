# Engineering runtime and production boundary

Specification 010 and decision 0049 select the exact Bun version in `.bun-version` for
installation, tooling and production entry points. Vercel uses the matching Bun minor.
`bun.lock` is the sole canonical lockfile.

Run these commands from the repository root.

```sh
bun run install:frozen
bun run toolchain:check
bun run dev
bun run test -- packages/domain/src/vial.test.ts
bun run test:watch
bun run test:coverage
bun run typecheck:production
bun run e2e
bun run e2e:empty-catalog
bun run e2e:guide-seed
E2E_APPLICATION_RUNTIME=bun E2E_SITE_PRODUCTION=0 E2E_SUITE=development bun run e2e --config playwright.development.config.ts
```

Focused/watch tests shorten the edit loop. Use `bun run test:affected` for local
impact analysis. Pre-push runs static checks. CI prioritizes affected tests when valid
measurements exist, runs the full suite and enforces the global 99% line gate. Database
isolation, real API/browser persistence proof and the three catalog contexts are retained.

`environment.sh` is sourced by engineering hooks and CI shell steps. It retains existing
Node options and adds a scoped Node fallback tripwire. Bun entry points and test workers
explicitly preload `runtime.cjs`, which verifies the exact engine and records optional
nonsecret PID/version/executable evidence. A version banner alone cannot prove the engine.

Preload runtime code on the JavaScript entry itself. Bun 1.4.5 can print usage and exit zero
for `bun --preload <file> run <script>` without executing the script. `bun run <script>`
invokes the canonical manifest command, whose actual JavaScript entry carries its guard.

API and site start scripts select Bun explicitly. The site passes `--bun` to keep Next
under Bun regardless of its shebang. Browser tests verify the application process through
`tools/tooling/application-runtime.cjs`. They remove the engineering marker and preload
while preserving unrelated caller options.

The policy checker rejects floating pins, legacy lockfiles, weakened workspace/security
settings, Node engine declarations, commands that invoke Node, and production imports of
`bun:test`. Built-ins such as `node:fs` use Bun's compatibility APIs.

The dedicated development browser smoke changes the actual Vite stylesheet temporarily
to prove hot updates without a reload or lost form input, then restores the exact original
bytes in a `finally` block. Run it only in an isolated checkout; its configuration and
ports are separate from the three production acceptance contexts.

`noOrphans` in root configuration, explicit launcher flags and the scoped shell environment
keep cancellation local to each command's descendants. Regression tests kill real wrapper
processes, require their children and grandchildren to stop, and verify an unrelated
process survives.

## Frozen dependency installation

Use `bun run install:frozen`, including in a checkout with no installed dependencies. The
Bun-only wrapper uses built-in modules, invokes the actual native frozen installer and gives
that child a private `node` launcher that executes the pinned Bun with the runtime guard.
This covers trusted dependency lifecycles, which native `bun --bun install` can otherwise
run with Node. The launcher exists only in a private temporary directory and is removed
on success, error and interruption. It leaves the parent shell and production PATH intact.

Before starting the package manager, the wrapper requires `trustedDependencies` to be
exactly `["argon2"]`; an expanded or missing list is refused before any lifecycle executes.
After installation it also fails when Bun reports blocked untrusted lifecycle scripts.
There is no command-line or environment trust-policy bypass.

The wrapper accepts no additional flags, preserves the installer exit status and keeps
`NODE_OPTIONS` as a fail-closed Node fallback tripwire. Its Bun `--no-orphans` policy owns
descendants during shutdown. It supports the project's verified macOS and Linux hosts.
Use `XNU_TOOLING_ATTESTATION_FILE` to capture actual Bun lifecycle runtime metadata without
recording arguments, environment values or secrets. The regression fixture proves a real
trusted dependency was installed, executes its script, checks frozen metadata twice, and
verifies failure status, interrupt cleanup and isolation from an unrelated process.

On macOS, the Bun development Vite servers use a bounded 100 ms polling interval because
native filesystem notifications were unreliable in isolated worktrees. Other platforms
and runtimes retain native defaults. The real browser smoke verifies that a stylesheet
edit reaches the page while preserving the DOM and an unsaved form value.

## Continuous integration

GitHub Actions and CircleCI use the same frozen installer, runtime guard and verification
commands. Browser suites exercise PostgreSQL, Mailpit and Bun application hosts, including
a separate development/HMR smoke test. Runtime evidence and failure reports stay in CI
artifacts. Decision 0042 specifies how the active provider is selected.

A release requires successful checks, browser tests, ZAP and hosted catalog verification on
the same provider. The `sync-dev` job verifies the current main commit and fast-forwards
dev with a separate write credential. Never put credentials or guard patterns in logs.
