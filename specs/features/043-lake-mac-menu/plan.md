# Plan 043: Lake console menu on the owner Mac

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 043 is Approved before the menu code |
| II. Spec is source of truth | Pass | This plan implements 043 only |
| III. Testable requirements | Pass | Every FR has Given/When/Then criteria |
| IV. Traceability | Pass | Tasks name FR/AC IDs |
| V. Explicit uncertainty | Pass | No open question remains |
| VI. Health data is sensitive | Pass | The menu does not read findings or the customer zone |
| VII. Simplicity | Pass | One menu process; the React console stays |
| VIII. Decisions are recorded | Pass | Decision 0073 |
| IX. Public artifacts stay neutral | Pass | Specs name the lake console, not an outside product |

## 2. Approach

The lake stays in the extraction repository. A Swift AppKit menu application lives in `macos/lake-menu/`. It uses a status item, `LSUIElement`, and Portuguese menu titles. It reads `~/.cache/xcoach-lake/console.env` with mode 600. Start launches `lake console ROOT GUARD` with that environment and without `LAKE_CRAWL_LOCAL`. The console writes `ROOT/console.pid`. Stop signals only a pid whose binary and root match. Open uses the system browser at `http://127.0.0.1:8741` after the console answers.

The console process itself stays the Go server of spec 039. Decision 0073 records that the menu is not the console shell.

The live encyclopedia reject of 042 stays a console action. This plan does not put reject in the menu.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Status item; `LSUIElement` | Mac bundle Info.plist check; owner clock proof |
| FR-002 | Portuguese menu titles and state line | Menu copy unit test |
| FR-003 | Start if stopped, wait for loopback, open browser | Mac process test with a stub opener |
| FR-004 | Launch console from env file; unset local crawl | Mac process test reads process environment |
| FR-005 | Signal only matching console pid | Mac process test with a live crawl helper |
| FR-006 | Stop then start; crawl stays | Mac process test |
| FR-007 | Quit does not signal console | Mac process test |
| FR-008 | Pid, binary, and root check | Mac process test with a second console |
| FR-009 | Env file outside git, mode 600 | Repository scan; file mode check |
| FR-010 | Port held by a foreign process refuses start | Mac process test |

## 4. Data model

- `ROOT/console.pid`: one line, the console process id.
- `~/.cache/xcoach-lake/console.env`: `LAKE_ROOT`, `LAKE_GUARD`, `LAKE_BIN`, `LAKE_EXPORT`, `LAKE_CONSOLE_SECRET`, `LAKE_CONSOLE_UI`, `LAKE_CONSOLE_ADDR`, `LAKE_PUBLIC_HOSTS`, `LAKE_GI_SEEDS`, `LAKE_GI_SOURCE_CLASS`, `LAKE_TRANSLATE_MODEL`.

No lake finding schema changes.

## 5. Interfaces and contracts

Menu actions: open, start, stop, restart, quit.

Console start contract stays `lake console ROOT GUARD`.

Browser URL: `http://` plus `LAKE_CONSOLE_ADDR`, default `127.0.0.1:8741`.

## 6. Security and privacy

The menu never logs the secret. The env file is mode 600. The console still refuses a non-loopback listen address. The menu does not receive a product database credential.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Stop the wrong process | Pid file plus binary path plus root argument; refuse a foreign pid |
| Stop a crawl | Signal only the console pid; workers stay detached |
| Secret in git | Env file lives under the owner cache; repository scan |
| Port clash | Start refuses and the menu shows the Portuguese refusal |
| Linux CI has no AppKit | Mac tests run on the owner Mac; Linux `go test` stays the extract gate |

## 8. Decisions

- [0073](../../decisions/0073-lake-mac-menu.md)

## 9. Rollout

Build the `.app` on the owner Mac. Write the local env file. Leave the live console on 8741 until the owner uses the menu. No product rollout.
