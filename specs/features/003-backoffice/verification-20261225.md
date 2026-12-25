# Backoffice verification on 25 December 2026

[XNU-357](https://linear.app/jumentix/issue/XNU-357) · 003/NFR-003 and NFR-005 · build `bf6ee919`

## T-119 · Desktop Chrome

The Vite production build of `@x-nurse/backoffice-web` ran through Vite preview on
`127.0.0.1:23537`. Its proxy forwarded requests to the application API running on
Node 22.23.1 at `127.0.0.1:27148`. The local e2e launcher created and migrated
`xnurse_e2e_18360` on PostgreSQL. Bun 1.4.5 ran Playwright 1.65.2 on macOS arm64.

The browser binaries were the full mac-arm64 Chrome for Testing distributions from
Google's [stable channel](https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json)
and [previous milestone](https://googlechromelabs.github.io/chrome-for-testing/latest-versions-per-milestone-with-downloads.json).
The archive checksums matched the Google Cloud Storage metadata. Each Playwright project
used the matching executable path with the Desktop Chrome preset.

| Chrome milestone | Full version | Passed | Failed | Retried |
| --- | --- | ---: | ---: | ---: |
| Current stable | 159.0.8154.112 | 7 | 0 | 0 |
| Previous stable | 158.0.8127.107 | 7 | 0 | 0 |

Combined result with one worker and zero retries was `14 passed (43.1s)`. The same
seven tests ran on both browsers.

- `e2e/backoffice-language.spec.ts` checked language switching and persistence.
- `e2e/backoffice-real-reads.spec.ts` checked support actions on a newly registered
  account, dashboard chart alternatives, an empty search and denial of the account
  API to a catalog editor. The denial case is an API assertion.
- `e2e/backoffice-visual.spec.ts` checked sign-in, navigation, disabled controls and
  role-specific access. The publication test was outside this browser run.
- `e2e/operator-boundaries.spec.ts` checked that a confirmed customer cannot sign
  into the backoffice or reuse a customer token there.

This covers the two Chrome milestones required for the MVP. Firefox, Safari and Edge
remain outside the MVP gate.

## T-120 · WCAG 2.1 AA

On Chrome 159, Playwright ran axe-core 4.14.1 after the page settled with all four
tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa`. The operator signed in through
the password and second-factor forms. The check covered both forms and the 19
Portuguese top-level screens available through the super admin menu.

Twenty of 21 states had no automated violation. The populated recent activity table
on `/painel` failed `scrollable-region-focusable`. The fix gave the scrolling
container an accessible name, a tab stop and a visible focus indicator.

Manual review of the keyboard sequence and screenshots confirmed visible focus
through the sign-in language switch, email, password and submit button, in that
order. Enter submitted the password and verification forms. The dashboard exposed
a focus outline on navigation links. At 320 CSS pixels the accounts filters stacked,
but the dashboard document extended to 523 pixels. At 1280 pixels with 200% root
text the dashboard extended to 1815 pixels. The breadcrumb overlapped the language
switch and some statistics labels overlapped neighboring cards.

### Retest after the XNU-357 accessibility corrections

On the revised production build, the same 21 states returned zero axe violations
on Chrome 159. Keyboard traversal and scrolling of the recent activity table
passed on both 158 and 159. The dashboard's measured document width now equals
the viewport in both cases, 320 and 1280 CSS pixels. I reviewed the new screenshots
at each size. At 320 the statistics form a single column. At 1280 with 200% text,
the navigation focus outline stays visible, the breadcrumb and the language switch
occupy separate lines, and the statistics use two columns with room for labels.

The review covers these states. Axe flags for manual contrast and visible-label
inspection cannot establish full conformance of all dialogs or editor states.

## T-121 coverage measurement

The [CI checks job](https://github.com/web2solutions/x-nurse/actions/runs/51765759656/job/160035911633)
on `b11d9097` produced the merged LCOV report. Counting executable lines in
`apps/backoffice` and `apps/backoffice-web` with the repository's source inventory
and LCOV reader gave 7,978 of 8,040 lines (99.23%). The web app alone covered
7,341 of 7,403 (99.16%).

After the source selector changed, the [new checks job](https://github.com/web2solutions/x-nurse/actions/runs/51769815079/job/160048544435)
on `45c1a4b5` produced the merged LCOV artifact `coverage-report` (17842298468).
The same inventory and reader counted 8,026 of 8,089 lines (99.22%) across the two
backoffice applications and 7,389 of 7,452 (99.15%) in the web app alone.
The [browser job](https://github.com/web2solutions/x-nurse/actions/runs/51769815079/job/160048377573)
passed independently. Neither measurement closes T-103 or T-106.
