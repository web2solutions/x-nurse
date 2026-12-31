# Linear reconciliation — 2026-12-30

- **Issue:** XNU-556
- **Integration target:** `dev`
- **Initial code baseline:** `origin/dev` at `190d7eb29dc6a108b3f1712da9c27fb3adbe80c8`
- **Rebased integration base:** `origin/dev` at `e8675cb1f8caf60c044ccc444f235a413be0e28a`
- **Scope:** board reconciliation, delegation and documentation consistency. No product behavior changes.

## Evidence rule

An issue was closed only when current `origin/dev` contained its specified implementation and its
real browser/API/database evidence, or when a review-only issue's named pull request had been reviewed
and merged. A commit reference alone was not treated as proof. Active claims of Claude Code, Codex and
Cursor were preserved unless the owner explicitly requested delegation of stalled work.

The local snapshot and comments were refreshed through Linear before the changes. Other agents were
contacted in XNU-522, XNU-551, XNU-555, XNU-552, XNU-508 and XNU-443 to confirm live heads, remaining
acceptance and ownership. Their current scopes were not taken over.

## Board result

The board contains 554 issues, including the new coordination issue XNU-556 and the panel-created
broken-link issue XNU-557.

| State | Before this reconciliation | After this reconciliation |
| --- | ---: | ---: |
| In Progress | 77 | 55 |
| Done | 387 | 411 |
| Canceled | 3 | 6 |
| Backlog | 47 | 39 |
| Todo | 20 | 26 |
| Duplicate | 11 | 11 |
| In Review | 7 | 6 |
| **Total** | **552** | **554** |

The “before” snapshot predates XNU-556 and XNU-557. XNU-429 also moved from Backlog to In Progress
when the parallel developer claimed it. XNU-551 was reopened from Done because the independent review
of its then-open follow-up PR #376 found an unresolved 040/FR-027 must-fix; Claude corrected it and
merged the reviewed, green head during this reconciliation. A separate Kimi session also claimed
XNU-231 and moved it from In Review to In Progress. These changes explain the total and active-state
differences in addition to the closures below.

## Closed from integrated evidence

| Area | Issues | Integrated evidence |
| --- | --- | --- |
| Nutrition D1–D3 | XNU-333, XNU-334, XNU-335, XNU-336, XNU-337, XNU-338, XNU-342 | Checked 029 task traceability and named Playwright/API/Postgres suites on `dev`. XNU-387 remains a separate second-reading follow-up. |
| Nutrition D5 and close | XNU-394, XNU-395, XNU-397, XNU-398, XNU-402, XNU-464 | Checked 029 tasks and real nutrition suites; PR #352 merged as `a5c11190`. XNU-396 remains outside XNU-464 and open. |
| Operator session | XNU-320 | 003/FR-033 and `e2e/operator-auth.spec.ts` prove reload persistence and sign-out. |
| Recipe rollback | XNU-428 | 037 non-destructive rollback guard and migration round-trip tests; PR #340 merged. |
| Completed review/coordination tasks | XNU-452, XNU-453, XNU-461, XNU-467, XNU-472, XNU-488, XNU-522 | Named review or takeover work finished; PRs #343, #340, #338, #345, #347 and #351 are merged. Residual product acceptance stays in its owning issue. |
| CI fail-fast | XNU-466 | 026/T-011, deliberate-failure evidence and PR #342 merged as `3a5d1f40`. |
| Error management | XNU-546 | Spec 038 is Done, T-005–T-008 are checked and PR #369 merged as `42bf6b46`. |
| Panel review follow-up | XNU-551 | Reopened here, corrected by Claude and merged in PR #376 as `45b90277`. The reviewed head `ba150b99` had 13 focused passes, 0 failures, 62 assertions and green `checks`, `e2e` and `zap-baseline`; reviewer `6555451077` confirmed the FR-027 delta. |

Closure does not claim production deployment. Production evidence remains a separate requirement.

## Canceled as superseded

| Issue | Reason | Replacement / mitigation |
| --- | --- | --- |
| XNU-364 | Restoring disabled Vercel deployments conflicts with the owner-approved move away from that host. | Complete and verify the own-server cutover in XNU-375. |
| XNU-346 | The proposed work hardens Vercel-only tokens, CLI and workflow settings. | Keep the own-server release gate in spec 035; remove former-provider remnants in XNU-376. |
| XNU-465 | The unapproved draft used an old spec number and proposed a CI contract later replaced. | Decision 0081 and 026/T-012, delivered through XNU-548. |

Jenkins issues XNU-377–XNU-381 were **not** canceled. The owner put that direction on hold; they stay
in Backlog and must not be delegated while the hold remains.

## Requeued or kept out of execution

| Issue | New state | Reason and next mitigation |
| --- | --- | --- |
| XNU-317, XNU-319, XNU-321, XNU-324, XNU-327, XNU-331, XNU-345 | Todo | Old In Progress state relied on stale or local-only reports. Reconcile current code and Approved specs, then prove the real stack before closure. |
| XNU-47 | Backlog | Zite is explicitly deferred and XNU-73 retains the private prerequisite. This prevents repeated external-access probes. |
| XNU-311 | Backlog | The owner already chose the safe default: preserve the imported Moela values and calorie-mismatch flag. A correction needs a published source approved by the data owner; arithmetic alone is not evidence. |

The old worktrees and local branches of other agents were not changed or discarded.

## Delegated execution

### Developer — XNU-429

- **Priority:** Linear priority 1 (urgent).
- **Branch:** `kimi/xnu429-recipe-refusal-race`.
- **Scope:** prove simultaneous recipe refusals cannot empty a diet under 037/FR-012. Preserve the
  whole-review transaction lock and in-transaction revalidation; correct any reproduced race.
- **Gate:** focused regression plus real Playwright screen → API → PostgreSQL acceptance and the
  required same-provider CI gates on the pull request to `dev`.
- **Coordination:** the developer does not merge and does not take another issue while this one is open.
- **Next implementation candidate:** XNU-443/PR #344, now Linear priority 2, only after XNU-429 and only
  if the issue remains unclaimed. The privacy erasure finding and current conflicts must be fixed first.

### Queued owner — Cursor after XNU-508

Cursor retains the active XNU-508 corrections. The following stalled local work was explicitly queued
back to Cursor rather than rewritten or assigned to a competing branch. Each issue remains Todo until
Cursor claims it and starts that specific scope:

1. XNU-317, XNU-319, XNU-321 and XNU-324: reconcile local authentication, seed and enrollment work
   with current `dev`; XNU-319 also requires spec 026 approval before behavior changes.
2. XNU-327, XNU-331 and XNU-345: preserve and reconcile the local professional-as-customer,
   professional dashboard and demo-seed implementations. These four local-delivery issues, including
   XNU-319, were raised to Linear priority 2 so their unintegrated work is visible.
3. XNU-316: reproduce and fix the bounded Bun coverage timing gap without sleeps or weaker assertions;
   retain the real pending-to-accepted Playwright/Postgres case.

Every implementation claim still requires a fresh PR to `dev` and real screen/API/Postgres evidence.
This queue does not authorize concurrent edits to Cursor's active branch.

### Reviewer — XNU-556 support

Review the current heads of open PRs #376, #353 and #344 against current `dev` and their Approved
specs. Earlier findings must be rechecked rather than copied. Every finding needs a concrete
mitigation. The reviewer posts evidence and does not merge, resolve another agent's threads or take
implementation ownership.

### Review results and required mitigations

| Pull request | Exact reviewed head | Result | Required mitigation before merge |
| --- | --- | --- | --- |
| #353 — XNU-508 | `b47e4fdea68fa0176511c7d491ab2d4e558864a0` | Seven must-fix findings; Actions run `52375758547` failed `e2e-main (2)` and the branch conflicts with `dev`. | Cursor keeps implementation: rebase without dropping other agents' spec/ADR entries, remove the local-worktree e2e dependency, align Done/tasks evidence, enforce the specified guards and truthful Confronto state, preserve selection IDs across pages with the cap of 50, and prevent stale reduced snapshots in the detail view. Review: `pullrequestreview-6555018395`. |
| #344 — XNU-443/XNU-438 | `0a2632254e908861f93a51c6c555d7ab0c309774` | One privacy must-fix remains, plus conflicts in `specs/README.md` and `tools/seed/src/lake-export.test.ts`. Actions run `52067628815` was green, including `checks`, `e2e` and `zap-baseline`. | Erase already-materialized `customer.sealed` and `customer-zone` copies after revocation/deletion and add a real post-materialization regression for 034/FR-012 and AC-012.2; then rebase and rerun the exact-head gates. Reviews: `pullrequestreview-6555019111`. |
| #376 — XNU-551 follow-up | `144115514d9ba66c7aea5111e8c0974f4130aad5` | One functional must-fix remains. Focused tests: 7 pass, 0 fail. Some exact-head e2e jobs were still running when reviewed. | Claude keeps implementation: do not let `act()` report success when mandatory `journal.record()` fails. Make unavailable audit durable and visible with recovery that does not repeat the action, or obtain a prior approved spec change. Review: `pullrequestreview-6555017628`. |

GitHub rejected `REQUEST_CHANGES` because the token and pull-request author use the same account, so
the reviews were published as `COMMENTED`; each explicitly blocked merge at its reviewed head. No
branch or review thread of another agent was changed.

PR #376 subsequently advanced through `7313be01` to `ba150b99`. The reviewer confirmed the FR-027
mitigation, including durable pending audit, single insertion without repeating the action and the
corrupt-file recovery regression. Exact-head Actions run `52679524711` then completed green, and
Claude merged it into `dev` as `45b90277`. The remaining implementation order is #353, then #344;
there is no open #376 finding.

## Current coordination boundaries

- Claude Code completed XNU-551/PR #376 and retains XNU-555 plus the handed-over scopes recorded in
  XNU-522. XNU-555 now has local implementation at `6857f195`, but no push or PR; local completion is
  not integrated delivery, and Claude retains the owner-review route for T-087/T-092.
- XNU-557, the panel-detected broken API-root link, is delegated to Claude after the current `dev`
  run because it holds the release/panel context. It remains Todo until claimed; correction requires
  real product/browser evidence and authorized post-release measurement, not an automatic production
  change by this coordination.
- A separate Kimi session claimed XNU-231 for the approved 006/FR-019 bilingual glossary-name slice.
  Its worktree and branch are outside this reconciliation and remain untouched.
- Codex retains XNU-552 and its standalone visual correction. The amendment remains unapproved.
- Cursor retains implementation ownership of XNU-508/PR #353 while the independent reviewer checks it.
- PR #344 is released for a successor, but no developer takeover starts before XNU-429 and the current
  review are understood.
- XNU-396, XNU-445, XNU-448, XNU-489 and XNU-532–XNU-539 remain with their existing acceptance and
  claims. They were not closed merely because a related pull request merged.

## Documentation finding fixed here

Spec 011 described five areas as permanently coming-soon even though spec 012 is Done. The statement
now describes the original audit only. No requirement, route or runtime behavior changes.

## Local validation and remaining gate

`bun run install:frozen` completed in the isolated worktree. The first `bun run test:affected` attempt
was invalid because that new worktree had no installed workspace dependencies. After installation, a
fresh run advanced through the suite without the earlier missing-package errors, but the outer 900 s
limit terminated it with `SIGTERM`; one nutrition-route case also reached its own 60 s timeout while
the dev and mandatory commit hooks were running concurrently. This is not recorded as a green run or
as a demonstrated product regression. Mitigation: use the exact-head provider suite without that local
resource contention, and repeat the affected suite locally only after the concurrent hooks finish if
another local receipt is needed.

This branch requires an independent review of its exact head and the applicable provider checks before
merge into `dev`. The separate XNU-429 implementation pull request requires the same independent
review and its real browser/Postgres gate. No merge or promotion to `main` is part of this reconciliation.

## Second reconciliation pass — later on 2026-12-30

The board was refreshed after the first reviewed head. It now contains 557 issues. This snapshot records
the actual Linear state after the second cleanup; it does not replace the historical before/after table
above.

| State | Current |
| --- | ---: |
| In Progress | 41 |
| Todo | 35 |
| In Review | 3 |
| Done | 418 |
| Canceled | 6 |
| Backlog | 43 |
| Duplicate | 11 |
| **Total** | **557** |

Four tasks were closed with direct evidence: XNU-459 and XNU-462 are completed review-only scopes,
covered by exact-head review `6559975452`; XNU-487 reviewed PR #346, which another agent merged as
`489537eb`; and XNU-366 is the specification-only task for Approved spec 035. Product acceptance and
companion-provider limitations remain in their owning issues.

Nine stale In Progress issues with no claim or progress comment moved to Todo: XNU-447, XNU-449,
XNU-450, XNU-456, XNU-457, XNU-458, XNU-470, XNU-493 and XNU-495. XNU-441 and XNU-451 also moved
to Todo because their only claims were stale and had no integrated completion evidence. XNU-367 and
XNU-73 moved to Backlog because Jenkins and Zite remain explicitly deferred. XNU-43, XNU-228, XNU-232
and XNU-326 moved from unclaimed In Review to Backlog; their remaining owner, ASVS, accessibility,
operational or visibility acceptance is documented in Linear and was not waived.

PR #344/XNU-443 was integrated as `03f29804`, and PR #379/XNU-439 was integrated as `e8675cb1`.
Both Linear issues are Done. Linear attributes the #344 integration to the Kimi builder and records
“Merged by Kimi” for #379; neither merge was performed by this coordinator/reviewer session. The second
reviewer published exact-head reviews `6562789748`, `6562842351` and `6562972249` on PRs #384, #383 and #380.
Their open must-fix findings remain with the implementation owners: custody lease/recovery and real
journeys; Google/password concurrency and failing browser evidence; and home-bench coverage plus
truthful RED/GREEN task evidence. PR #353 remains with Cursor and retains its earlier seven findings.

The owner explicitly prohibited Kimi from merging into `dev`. The coordinator, developer and reviewers
may test, review, comment and open pull requests, but do not merge or mark integration-dependent work
Done themselves. At this snapshot the Kimi developer holds XNU-351, the principal reviewer covers Kimi
pull requests, and the second reviewer covers other agents' pull requests and release evidence.

## Third reconciliation pass — current snapshot

A fresh Linear read after the review-authorship correction contains 557 issues:

| State | Current |
| --- | ---: |
| In Progress | 36 |
| Todo | 35 |
| In Review | 1 |
| Done | 423 |
| Canceled | 6 |
| Backlog | 45 |
| Duplicate | 11 |
| **Total** | **557** |

XNU-444, XNU-445, XNU-448 and XNU-489 moved to Done with issue-specific scope evidence from PR #351.
Its exact head `220dc0ff4f4473015c8c5a12913f2505ce71be9a` had independent review `6544864480` with no
open must-fix and green Actions run `52521972484`, including `checks`, `e2e`, `e2e-isolated`, all
`e2e-main` shards, `panel-e2e` and `zap-baseline`. Merge commit
`de7dffca6e91442a018d8ec0bd468689bc39e818` is an ancestor of current `dev`. XNU-485 also moved to Done:
PR #346 integrated as `489537eb836a180dc22b5f4381b6f7d5b256092f`, the first release put the panel into
use, and the later same-head PR #351 `panel-e2e` gate passed. Slow-query/data exploration and current
panel-control findings remain separately tracked; they were not closed with XNU-485.

XNU-474 and XNU-483 moved from stale In Progress claims to Backlog. XNU-474 names spec 040, which is
the Approved server-panel spec rather than professional-clinic requirements. XNU-483 names spec 041,
but this tree contains no spec 041. Neither issue has an Approved spec for its requested behavior.
The mitigation is a dedicated Approved spec for each issue, including typed fields, masks and typeahead
for XNU-483, with real screen/API/Postgres acceptance before assignment.

XNU-396 remains open: the chicken/Vegana Playwright case exists, but 029/T-043 explicitly retains the
review of every catalog food by diet. XNU-532–XNU-539, XNU-493 and XNU-495 also remain open pending
Claude's issue-by-issue reconciliation under XNU-560/PR #385. No merge or `main` promotion is authorized
for this Kimi coordination session.
