# 0045: Browser failed reruns keep complete receipts

- **Status:** Accepted
- **Supersedes:** the failed-only browser rerun consequence of 0044
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida
- **Related specs:** 027-smarter-testing, 024-faster-complete-verification

## Context

Spec 027 asked a failed workflow rerun to repeat only failed cases. The browser gate
still requires a lane receipt that lists every discovered case of that slice. A
Smarter Testing rerun that executes only the failed atoms writes a partial receipt,
and the fan-in stays red. The development Playwright config keeps retries at 0, and
the browser gate rejects a development case with more than one attempt. Review of
pull request 310 required a complete receipt and no retry override on development.
The owner asked to land the work on `dev`.

## Decision

A browser failed rerun repeats the full slice assigned on the first attempt. The
first assignment is saved in CircleCI cache keyed by revision, job, and node. After
restore, a missing suite file fails closed. A CircleCI rerun with a missing suite
file also fails closed. A first CircleCI run of a single-node suite writes a slice
only when the incoming atoms match the discovered inventory. The cache is saved
only when every required slice file of that job is non-empty. Unit coverage reruns
stay full-shard, because verification hands off to the spec 024 coverage command.
The runner command does not pass `--retries`. Development keeps `retries: 0`.
Other suites keep the retry count already set in their Playwright config.

## Consequences

A failed browser rerun costs a full slice instead of only the failed atoms. Lane
receipts stay complete, so the fan-in can pass. Development flakes still fail on
the first attempt. Unit reruns still produce a complete shard receipt for the 99%
gate.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Merge a failed-only rerun into the previous receipt | A failed first run writes no receipt, and receipts are keyed by workflow |
| Keep failed-only browser reruns | The fan-in would stay red after a successful rerun |
| Pass `--retries=1` to every suite | Development would record two attempts and fail the gate |
| Save the slice cache with `when: always` | An empty key could freeze after the slice guard failed |
| Write incoming atoms on a CircleCI rerun cache miss | A failed-only list could freeze as the first slice |
