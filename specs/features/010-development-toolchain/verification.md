# Verification: development toolchain

This record separates passing evidence from work still in progress. XNU-160 and the
GitHub pull request are the delivery record.

## Baseline

- Source: `55d2afa1ea05d541afb5d6df50fb34ac2a583f70`, fetched `origin/main`.
- Native-test inventory before migration:263 files,1033 cases,0 skips.
- Browser inventory before migration:71 files. Workspace manifests:16.
- Baseline Vitest5.1.2/V8:1033 cases passed;11651/11761 lines(99.06%).
- Host: macOS26.5.2 arm64; Node22.23.1; pinned Bun1.4.5.
- Machine-readable file inventory and initial graph comparisons are adjacent to this file.

## Dependency policy

Initial lock conversion retained all908 existing external package versions/integrities.
Bun types added two pinned packages. Root Node types declare an existing resolved version
explicitly, correcting a dependency hidden by the former installation layout. Final runner
removal and fresh-install results will be recorded after the complete native gate passes.

The reviewed lifecycle allowlist remains only `argon2`; five security override selectors,
86400-second release age and sixteen exact exceptions remain enforced.

## Native tests and coverage

The complete native run passed1067 cases across268 files with18826 assertions and0 failures
in362.74s. The exhaustive coverage checker then rejected three absent public-export records.
Existing composition and shell tests now enter through those public exports, retaining
their assertions. This run is test proof, not a passing coverage or delivery claim.

Bun and V8 instrument different executable lines; native reported files initially totalled
27228/27373 lines(99.47%). These numbers exclude the rejected missing modules and are not
acceptance evidence. The final record must reconcile every executable source and report
both denominators; no new coverage exclusion is allowed.

## Performance

The original focused filter contained a nonexistent third filename. The actual workload
was two files and twelve cases, selected before migrated measurements. The manifest
retains that historical filter for auditability; final measurements reject missing paths
and identify the two actual files. Three quiet, paired focused samples gave medians
1.207112s before and0.087292s after(92.77% lower). Full-suite and full-check measurements
are still running; no complete-gate performance claim is made yet.

## Remaining merge gates

Complete reconciled99% coverage; clean frozen installation twice; lifecycle/native binary
proof; all typing/lint/build/security gates; three Node-hosted real-Postgres browser suites;
Bun-hosted browser/edit-loop smoke; full-check benchmark; latest-head independent review
and green CI. No pull request has landed at the time of this checkpoint.
