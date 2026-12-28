# 0073: Lake console menu controls the process and opens the browser

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 043-lake-mac-menu, 039-lake-gap-crawlers, decision 0066, decision 0068

## Context

Spec 039 refused a desktop shell and kept the lake console in the local browser. The owner then asked for a native Mac application with an icon near the clock, access to the lake app, and start, stop, and restart. The owner chose to open the current console in the browser, and to stop and restart only the console.

## Decision

- A native Mac menu application owns the clock icon and the console lifecycle actions.
- Open launches the local browser at the console loopback address.
- The React console of decision 0068 stays the operator screen.
- Stop and restart end only the console process. Workers stay separate, as decision 0066 already requires.
- 039/FR-011 still holds for the working console: it is used in the local browser and is not a packaged desktop shell.

## Consequences

- The owner no longer needs a terminal to start, stop, or restart the console.
- The menu does not replace approve, reject, crawl, or translation controls.
- A native window around the console stays out of this slice.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Native window that embeds the console | The owner chose the current console in the browser |
| Stop crawlers together with the console | The owner chose console-only stop; 0066 already splits those processes |
| Keep terminal-only start and stop | The owner asked for the clock icon and the three lifecycle actions |
