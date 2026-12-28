# 0068: Lake console UI is React and the shared shadcn kit

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, decision 0065, decision 0005, decision 0066

## Context

Decision 0065 chose a local SPA with a websocket and plain JavaScript, and refused the product React package so the lake would stay outside `apps/*`. The owner then wrote that the console should use React and shadcn, because that kit already supplies the controls and avoids inventing buttons, fields, tables, and dialogs. Product screens already use that kit. Decision 0005 records React for the web platform.

The console process stays Go on the Mac loopback. The crawler stays a separate process. The SPA still talks to the JSON API and the websocket.

## Decision

- The lake console UI is a React single-page application.
- Buttons, fields, tables, dialogs, badges, and cards come from `@x-nurse/ui`, the shared shadcn kit.
- The UI lives in `apps/lake-console`. It is a local operator screen. It is not a hosted product app and not a desktop shell.
- The Go console serves the built assets, the JSON API, and the websocket on the same loopback origin.
- Playwright drives the real React pages, the real Go process, and the real lake files.

## Consequences

- The console reuses the Laboratório escuro tokens and the existing controls.
- A UI build step is required before the console can serve the React pages.
- Decision 0065 remains the record of the SPA and websocket choice. This record replaces the plain-JavaScript surface.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep plain JavaScript controls | The owner asked for React and shadcn so controls are not invented |
| Copy shadcn into x-extract | A second kit; `packages/ui` is the only design system |
| Host the console inside the product backoffice | The lake stays on the Mac and is not a hosted product screen |
