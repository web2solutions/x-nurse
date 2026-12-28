# 0065: Lake console is a local SPA with a websocket

- **Status:** Superseded by 0068
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, decision 0063, decision 0064, decision 0053

## Context

Decision 0063 chose server-rendered Go HTML for the cheapest console. The owner then asked for a rich UI, a single-page application, and a websocket, so crawler findings appear on the open screen as they are written. Decision 0064 already separates the console process from the crawler. The console still runs on the Mac loopback. There is still no desktop shell. Product screens stay React.

## Decision

- The lake console is a single-page application served by the console Go process.
- The browser talks to a JSON API and a signed-in websocket on the same loopback origin.
- The console watches lake files and pushes a snapshot when a run, finding, flag, gap, or decision changes.
- The SPA is plain JavaScript and CSS with Laboratório escuro tokens. It does not import the product React package.
- Playwright drives the real SPA, the real websocket, the real Go process, and the real lake files.

## Consequences

- The operator can watch a crawl without reloading the page.
- A websocket drop does not stop the crawler. The SPA reconnects and reads the latest snapshot.
- Decision 0063 remains the record of the earlier HTML choice. This record replaces that surface.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep server-rendered HTML and meta refresh | The owner asked for a SPA and a websocket |
| React and the product UI package | A second product host on the Mac lake console; the lake stays outside `apps/*` |
| Crawler pushes straight into the console websocket | Couples the two processes; 0064 forbids that |
| Polling only, no websocket | The owner asked for a websocket |
