# 0082: The panel acts at once, draws with D3, and loads each screen alone

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Eduardo Almeida
- **Related specs:** 040-server-panel, 035-own-server

## Context

The first panel with the shared kit kept the structure of before: long pages of equal cards, links that opened nothing,
fields without an explanation, and a new code of the phone for eight actions. The owner called it a proof of concept and
asked for a finished product, with rich drawings made with D3, a drawing of the visits that does not lie, and a Deploy
that shows the jobs while they run.

## Decision

1. **No code and no confirmation inside an open session.** What can be undone has an undo. What stops or replaces
   something waits five seconds, with a cancel. Every action is recorded for 90 days. This replaces the new code of
   035/AC-017.3 for the actions, and not for the account.
2. **Four layouts and tabs with an address** in place of long pages.
3. **D3 for every drawing**: `d3-geo`, `d3-sankey`, `d3-force`, `d3-hierarchy`, `d3-zoom`, `d3-brush`, and `d3-drag` are
   added, with exact versions. React writes the elements, and D3 has the geometry and the gestures. No library writes a
   style into the page, which its policy refuses.
4. **Only measured things are drawn.** The visits come from the lines of nginx, one part for each request. A link that
   nothing measures is dashed, and says so.
5. **Each screen is a file of its own**, named by its content. The first screen is at most 320 KB with gzip.
6. **The release writes when each part began.** The panel reads it, and never guesses the part from the words of the log.
7. **The world map is in the page**, made from Natural Earth (public domain) by a script of the repository.
8. **A laboratory with hot reload** in `infra/server/panel/dev`, which the setup never copies.

## Consequences

- An action takes one press, and a mistake has five seconds or an undo.
- Who uses the open computer of the owner can stop the product without the phone. The session ends after 30 minutes
  without use, the address of the owner cannot be blocked, the list of actions is closed, and each action is recorded.
- The usual times of a release appear only after the first release with this version.
- A page that stays open over a new version of the panel loads itself again when it opens another screen.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| A confirmation window for each action | The owner refused it: after the entry, a press is enough |
| `@tanstack/react-table`, named in the plan | A table of 300 lines of the panel does the same work, without another package |
| Recharts, as in the template | It writes styles into the page, and has no map, flow, or tree |
| One file for the whole page | 356 KB, over the limit, and most of it is not of the screen that opens |
| To read the parts of a release from the words of its log | A change of a sentence would move a part without a warning |
