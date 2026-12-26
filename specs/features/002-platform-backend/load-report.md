# Load report

Spec 002 NFR-004: common reads answer within 300 ms at p95, and confirming a dose answers within 500 ms.

The check is `packages/domain/src/load.test.ts`. It times 200 local-day reads and 200 dose confirmations in process. The suite fails when either p95 is over its budget.

This is the in-process budget on the fixture calls, not a measurement against a deployed server. A deployed run replaces this report after production exists.

## Password cost

XNU-43, ASVS 2.4.4. Local measurement on Apple M5, 24 GiB, Bun 1.4.5,
2026-12-26 UTC. The production adapter used Argon2id with 19 MiB, two
iterations and one lane per operation. One random input and a valid hash
remained in memory only. Warm up each combination with one batch. Measure
64 calls per combination using `performance.now()`, in sequential batches of
the indicated size. Use nearest-rank percentiles of individual call latencies.

| Operation | Concurrency | p50 (ms) | p95 (ms) |
| --- | ---: | ---: | ---: |
| Hash | 1 | 11.33 | 18.28 |
| Verify | 1 | 10.58 | 11.19 |
| Hash | 4 | 13.75 | 17.60 |
| Verify | 4 | 14.02 | 16.53 |

The sample excludes API, database and network time. Repeat under the production
CPU and memory limits with expected login traffic before accepting ASVS 2.4.4.
The work factor remains unchanged.
