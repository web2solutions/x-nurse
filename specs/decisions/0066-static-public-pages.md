# 0066: The public pages are files, and Next only makes them

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 039-static-site-and-read-cache, 005-public-site, 035-own-server

## Context

Every public page was built for each visit, and the server held five visitors at once (XNU-497). The owner decided
that the site is not dynamic any more, and that the pages are generated automatically and from the backoffice.

## Decision

The present Next application stays, on the local address only, as the program that makes the pages. The class
`StaticPages` asks it for each address and writes the answer in a file, with a compressed copy. nginx serves the
files. The pages of a release live in a directory of their own, so they change together with the release.

A change of the content makes only the pages that show it. A page that does not exist as a file still goes to the
program, with a narrow limit: this covers a new comparison and the time before the first generation.

What depends on the address (search, filters, order, views) is calculated in the browser. The search index is one
file, and no longer a part of every page.

## Consequences

- The public pages work while the application or the API is down.
- A read that fails during a generation is an error. It never becomes an empty page.
- The lists send their items to the browser, which filters them without the server.
- Every page is generated again with a release, which takes some minutes before the change of version.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Static export of the framework | It rebuilds everything for each change, with the tools of the build on the server. |
| The page cache of the framework | The pages stay inside a program that has to run, and the build, which has no database, would fill it with empty pages. |
| A page cache in nginx | The first visitor after each change waits, and nobody can see or start a generation. |
