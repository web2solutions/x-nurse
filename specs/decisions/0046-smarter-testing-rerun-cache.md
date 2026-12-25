# 0046: Browser rerun cache misses fail closed

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida
- **Related specs:** 027-smarter-testing, 024-faster-complete-verification

## Context

Decision 0045 keeps the first assigned browser slice so a failed rerun writes a
complete lane receipt. Later review of pull request 310 found three gaps that
0045 did not record. A restored cache with a missing suite file could write the
incoming atoms as a new first slice. A CircleCI rerun with a missing suite file
could do the same. Saving the slice cache with `when: always` could freeze an
empty key. Passing `--retries` from the runner could override a Playwright
config.

Constitution VIII keeps an accepted decision unchanged in substance. Those later
rules belong in this record. Decisions 0044 and 0045 stay as first accepted.

## Decision

After restore, a missing suite file fails closed. A CircleCI rerun with a missing
suite file also fails closed. A first CircleCI run of a single-node suite writes
a slice only when the incoming atoms match the discovered inventory. The cache
is saved only when every required slice file of that job is non-empty. The
runner command does not pass `--retries`. Development keeps `retries: 0`. Other
suites keep the retry count already set in their Playwright config.

## Consequences

A cache miss on a rerun fails the job instead of freezing a partial slice. Lane
receipts stay complete. Development flakes still fail on the first attempt.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Save the slice cache with `when: always` | An empty key could freeze after the slice guard failed |
| Write incoming atoms on a CircleCI rerun cache miss | A failed-only list could freeze as the first slice |
| Edit decision 0045 in place | Constitution VIII keeps an accepted decision unchanged |
