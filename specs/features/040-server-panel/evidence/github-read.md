# Read-only GitHub execution evidence

**Recorded:** 2026-12-29 01:31 UTC

**Requirements:** 040/FR-021, AC-021.1, T-023; XNU-539

## Provider evidence

The worktree's `Outside.ci()` and `Outside.run()` were invoked with a real `OutsidePorts.fetch`
adapter that forwarded to global `fetch`. The adapter refused every non-GET request and every
address outside `https://api.github.com/repos/web2solutions/x-nurse/`. The GitHub credential was
captured from `gh auth token` into process memory; neither the token nor request headers were
printed or saved. No workflow, deployment, Linear mutation or production operation was started.

The sanitised receipt is [github-read.json](github-read.json). It contains only selected execution
metadata, package version pins and read request paths:

- `ci()` returned 20 recent runs without a provider problem.
- Execution `52422664429`, attempt 1, returned 19 jobs and 243 stages. Its observed result was
  `cancelled`, on `grok/backoffice`; the receipt does not claim that this execution passed.
- The observed `main` commit was `e167f68ddcd7666ed188abfa7df8d895e1e3eeab`, with Bun `1.4.5`.
- Package manifests were read at that exact commit. Selected pins include React `19.3.1`,
  Next `16.5.0`, Elysia `1.4.34`, Vite `8.4.0`, TypeScript `5.9.3` and Playwright `1.65.2`.

The real execution had 19 jobs. It proves the authenticated provider boundary and normalised job
and stage reads; it does not claim a real execution with more than 60 jobs was available.

## Pagination and bounded coverage

The regression suite drives the same adapter with deterministic HTTP responses for 70 and 170
jobs. Before the fix, both returned only 60 and all six regression cases failed. The corrected
implementation requests numeric pages of 100 from the fixed repository and preserves the
existing latest-attempt semantics with explicit `filter=latest`. It never follows a provider's
arbitrary `Link` URL. GitHub documents these query parameters in its
[workflow jobs API](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run).

Every page must agree on the total and expected row count; duplicate identifiers, missing rows,
changed coverage, malformed evidence and failed later pages produce an error instead of a
partial successful result. Bounds of 10,000 jobs and 200,000 stages also produce explicit
coverage errors directing the owner to GitHub. The public `CiJob[]` contract is unchanged, so
existing screen error handling presents these failures instead of an apparently complete subset.

The six regression tests passed with 17 assertions. The local lab's outside-service fixture was
updated only to include the provider's required `total_count`; that fixture is not counted as
external-provider evidence. Browser integration and independent review remain acceptance gates.
