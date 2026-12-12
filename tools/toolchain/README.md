# Engineering runtime and production boundary

Specification 010 and decision 0021 select the exact Bun version in `.bun-version` for
installation, development and JavaScript/TypeScript tooling. `bun.lock` is the sole
canonical lockfile. The application continues to run on Node.js in production.

From the repository root:

```sh
bun --bun install --frozen-lockfile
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

Focused/watch tests shorten the edit loop. Pre-push and CI still run the complete suite
with the exhaustive production-source inventory and the global 99% line gate. Database
isolation, real API/browser persistence proof and the three catalog contexts are retained.

`environment.sh` is sourced by engineering hooks and CI shell steps. It retains existing
Node options and adds a scoped Node fallback tripwire. Bun entry points and test workers
explicitly preload `runtime.cjs`, which verifies the exact engine and records optional
nonsecret PID/version/executable evidence. A version banner alone cannot prove the engine.

Preload runtime code on the JavaScript entry itself. Bun 1.4.5 can print usage and exit zero
for `bun --preload <file> run <script>` without executing the script. `bun run <script>`
invokes the canonical manifest command, whose actual JavaScript entry carries its guard.

Production application hosts use an explicit Node executable captured before Bun's scoped
`--bun` shim. Test launchers remove only their own engineering marker/preload for those
hosts, preserving unrelated caller options. Do not inject an engineering-only guard into
the standalone production `start` command.

The policy checker rejects floating pins, legacy lockfiles, weakened workspace/security
settings, hidden Node tooling commands and Bun runtime dependencies in production sources.
It supplements frozen installation and the real production acceptance tests; it does not
replace them.

The dedicated development browser smoke changes the actual Vite stylesheet temporarily
to prove hot updates without a reload or lost form input, then restores the exact original
bytes in a `finally` block. Run it only in an isolated checkout; its configuration and
ports are separate from the three production acceptance contexts.

`noOrphans` in root configuration, explicit launcher flags and the scoped shell environment
keep cancellation local to each command's descendants. Regression tests kill real wrapper
processes, require their children and grandchildren to stop, and verify an unrelated
process survives. The production Node start commands do not acquire a Bun dependency.
