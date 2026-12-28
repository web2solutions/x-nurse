# 0063: Lake console in Go HTML on the local loopback

- **Status:** Superseded by 0065
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner requests of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, 034-catalog-data-lake, decision 0053

## Context

The owner asked for a UI that coordinates the lake, the crawlers, the finding judge, and the people who approve or reject findings. The owner then asked for the cheapest language and framework that still supports that work, suggested an async Rust runtime, and asked whether a desktop shell like a bundled browser runtime would help. The lake already runs in Go on the Mac (decision 0053). The lake process already caps itself at two threads and 384 MiB. Product screens stay React, as decision 0005. Spec 038 and decision 0061 are already used by other work.

## Decision

- The lake console is HTML rendered by the lake Go process, using the standard library HTTP server and templates.
- The operator opens the console in a local browser at the loopback address. There is no desktop shell and no packaged app.
- The console copies Laboratório escuro tokens. It does not import the React design-system package.
- Rust, an async Rust runtime, React, and a second JavaScript host are not used for this console.
- Playwright drives the real console pages, the real Go process, and the real lake files.

## Consequences

- One language covers collection, judgment, and the console.
- Product screens keep their own stack. The console is not a fourth React app.
- A later native window, if the owner asks, would still use a Go backend. That work is out of spec 039.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| React, the shared UI package, and the product JavaScript host | Heavier runtime on the Mac; the owner asked for the cheapest stack that supports the work |
| Rust UI plus an async runtime | A third language; the runtime is not a UI; Rust is not installed on this Mac |
| Desktop shell with a system web view | Wraps HTML; Playwright and CI would drive a different engine; the console needs no native API |
| Console inside the hosted backoffice | The hosted process cannot read the live Mac lake (034/FR-018) |
