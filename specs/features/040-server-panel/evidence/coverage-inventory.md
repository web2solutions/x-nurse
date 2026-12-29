# Native infrastructure coverage inventory

Scope: 024/FR-001, AC-011.1–2 and XNU-539; provider run `52467076749` at
`e210a2fb59cf93bd0cd34ea72ceb1e5edcf4cf0b`.

The two original artifacts contain 336 and 335 measured files. Their union has
671 distinct files, no duplicates and no missing expected cases. Selection's
former 670-file inventory omits only the real infrastructure SSR regression,
`infra/server/panel/client/components/UI/source-state.test.tsx`. The existing
combine guard correctly refuses that unexpected file; the error is not evidence
that Bun executed a test twice.

The correction adds infrastructure native TS/TSX tests to both current discovery
and historical Git-tree inventory. It preserves runtime-infrastructure fallback
to complete verification. Generated dist/node_modules directories are excluded
at immediate and nested depths in every existing root and the infrastructure
root. No test file, assertion, receipt or source coverage scope is removed.
CoverageParts and the 99% gate remain unchanged. The explicit panel SSR stage
remains an independent real-panel proof.

A real two-shard Bun regression reproduces the same unexpected-file refusal
before correction and passes afterward with every file executed once. Initial
fixture preparation without a production import produced no LCOV in one shard;
that fixture setup failure was excluded, and the retained regression imports
real fixture source so the RED reaches the actual completeness guard. New
current/historical and generated-path negatives fail before their respective
corrections. The final focused selection/discovery/timings group passes 24 tests
and 368 assertions, retaining duplicate, unexpected, missing, malformed and
sub-99% rejection tests.
The complete affected-tooling group then passes 29 tests with 384 assertions;
all four canonical TypeScript projects and focused lint also pass.

The original provider receipts and LCOV were copied unchanged into a private
temporary local replay. The normal constructor validates the exact checked-out
revision; combine validates workflow, scheduling plan, receipt identities and
LCOV hashes before reconciling 671/671 files. The unchanged global checker reports:

```text
Global line coverage: 134733/135980 (99.08%); 1165 executable files, 15 type-only files.
```

This replays the old provider evidence to verify the diagnosed boundary. It does
not claim that the provider tested the new correction. A fresh exact-head
three-gate run and independent review remain required. No hosted database,
production service, datalake, Vercel or Supabase operation occurred.
