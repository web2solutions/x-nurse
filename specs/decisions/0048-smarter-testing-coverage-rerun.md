# 0048: Coverage reruns keep the CircleCI workspace identity

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Eduardo Almeida
- **Related specs:** 027-smarter-testing, 024-faster-complete-verification

## Context

Spec 027 requires a failed verification rerun to execute the full assigned
coverage shard. Spec 024 binds the coverage order and the shard receipts to the
workflow and the revision. CircleCI keeps `CIRCLE_WORKFLOW_WORKSPACE_ID` on a
rerun from failed and assigns a new `CIRCLE_WORKFLOW_ID`. Pull request 318
showed the result: after a unit flake, the rerun refused the original coverage
order in about one second, and a successful shard directory from the failed
attempt would also block a rewrite.

Decision 0039 stays accepted. This record names the identity a rerun must keep.
Pull requests 312 and 316 already claim decision 0047, so this record uses 0048.

## Decision

Coverage order and shard receipts use `CIRCLE_WORKFLOW_WORKSPACE_ID` when
CircleCI sets it, and `CIRCLE_WORKFLOW_ID` otherwise. A verification rerun,
detected when those two ids differ, replaces the shard directory of that worker
and writes a new receipt. The same workflow still refuses a second write of an
existing shard. The coverage log prints the identity refusal.

## Consequences

A failed verification rerun can finish the 99% fan-in. A receipt from another
workspace still fails closed. In-job retry of a successful shard stays refused.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep `CIRCLE_WORKFLOW_ID` as the coverage identity | A rerun changes that id and cannot read the original order |
| Rerun the whole workflow after every verification flake | Spec 027 keeps cheaper failed reruns |
| Skip a shard that already has a receipt | Spec 027 reruns the full assigned shard |
| Keep decision number 0047 | Pull requests 312 and 316 already add `0047-theme-preferences.md` |
