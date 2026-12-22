# Plan 001: Installable customer PWA

- **Spec:** [spec.md](spec.md) (001/FR-043, AC-043.1; owner kept the install claim on 2026-12-19)
- **Status:** Done
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-20

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | FR-043 already requires install as a web app |
| II. Spec is source of truth | Pass | Store client stays later; no checkout |
| III. Testable requirements | Pass | Manifest, service worker, and same-account e2e |
| IV. Traceability | Pass | XNU-227; XNU-60 stays canceled |
| V. Explicit uncertainty | Pass | Owner kept the install claim |
| VI. Health data is sensitive | Pass | The worker caches only the static shell |
| VII. Simplicity | Pass | One manifest and one shell worker on `apps/web` |
| VIII. Decisions are recorded | Pass | Decision 0005 already requires the installable PWA |
| IX. Public artifacts stay neutral | Pass | No external product named |

## 2. Approach

`apps/web` publishes a web app manifest and a service worker. The worker precaches the
built shell and never caches `/v1` or any health response. The push worker moves to its
own scope so the two registrations do not replace each other. A phone-sized session and a
desktop session of the same account read the same group and inventory from the API.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| 001/FR-043 | Manifest, installable shell worker, same account on two viewports | e2e |
| 001/AC-043.1 | Phone and desktop sessions of one account | e2e |
| Decision 0005 | Worker cache holds no health data | e2e cache inspection |

## 4. Data model

No migration. Inventory and group stay on the server.

## 5. Interfaces and contracts

- `/manifest.webmanifest` with name, start URL, display standalone, and icons.
- Service worker scope `/`, precache of the static shell only.
- Push worker stays at `/push-sw.js` with scope `/push/`.

## 6. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The shell worker caches a `/v1` response | `/v1` is excluded from precache and runtime cache; e2e reads every cache entry |
| The push worker replaces the shell worker | Push registers under `/push/` |
| Training AC-006.5 assumed zero caches | The test still requires empty web storage and asserts the shell cache holds no load, rest, or plates |
