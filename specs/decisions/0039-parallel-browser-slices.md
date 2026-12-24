# 0039: Parallel browser slices and CI-only coverage gate

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Eduardo Almeida
- **Related specs:** 024-faster-complete-verification, 010-development-toolchain

## Context

Complete verification on CircleCI pipeline 500 took 33.9 minutes. The main browser suite
ran as one job for 27.4 minutes. Pre-push repeated the 12-minute coverage gate. The
coverage inventory still named the prototype front ends and omitted `apps/web`,
`apps/site`, and `apps/backoffice-web`. Spec 010 forbade dropping cases or changing that
inventory without an approved change. The owner answered the spec 024 wizard on
2026-12-21.

After that answer, `origin/dev` raised the single end-to-end job from 30 minutes to 40
minutes (`ed613104`). That longer kill switch does not shorten the wall clock.
Decisions 0034 through 0038 were already assigned when the work was integrated.

## Decision

CircleCI runs the main browser suite as four parallel slices. Each slice owns its
Postgres, Mailpit, ports, and public-site build. The isolated suites run in one job beside
those slices, sequential inside that job. A fan-in job keeps the required name `e2e`.
The 40-minute single-job command is replaced by those slices. New browser cases that
landed on `dev` stay in the `e2e/*.spec.ts` glob and are split with the rest.

The coverage inventory adds the product front ends, including `.tsx`, and keeps the
prototype front ends and the 99% line gate. Pre-push keeps toolchain, guard, lint,
typecheck and secrets. The coverage gate runs on CI. Local `bun run test:coverage` and
unsplit `bun run e2e` stay.

A production site build is stamped with the origins it compiled. A suite whose origins
differ refuses to start.

On 2026-12-23 the owner approved a 900-second objective. Use the pinned bun-affected CLI
as a source of local test selections and order hints for the single full CI coverage run.
Unknown impact defaults to full discovery. Standard output from a selector is data.
Validate it against the repository test inventory. Do not execute commands supplied by it.
The full suite, raw 99% gate and check names remain mandatory. Balance Chromium separately
from the legal dependency. Verify current-run receipts before publishing the combined status.
Overlap independent checks and ZAP targets, preserving each exit status and report.

Pipeline 599 exceeded 900 seconds in coverage. Distribute that one complete coverage
run with two Bun shards. Reconcile the actual timing entries against the repository
inventory before combining raw line hits. The required checks job gates the combined
report and fails closed on stale data or partial success. This adds one concurrent large
executor and a short job to reconcile results. Keep the static checks separate.

A moving dev cache can change the partition between worker starts. Resolve the cache
and the affected set in one preparation job. Share only the order and its revision and
workflow identity with the workers. Validate both receipts against that order. Count
the preparation time and its executor in the measurement.

## Consequences

Pull-request wait follows the slowest slice plus fan-in, not the sum of every browser
case. Coverage of the real screens becomes part of the 99% gate, so missing TSX lines
need tests. A push no longer waits for coverage; CI still fails closed below 99%. The
required GitHub contexts stay `checks`, `e2e`, and `zap-baseline`.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep one e2e job and the 40-minute timeout | Leaves the browser step on the wall clock |
| Drop acceptance-criterion cases | Breaks constitution III and AGENTS.md section 9 |
| Lower the 99% gate after widening inventory | Owner kept 99% |
| Keep coverage on pre-push | Owner moved coverage to CI only |
| Runtime public origins so one site build serves every slice | Owner kept one build per slice with matching origins |
