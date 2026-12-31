# 0089: No process of the public site answers a visitor

- **Status:** Accepted
- **Date:** 2026-12-31
- **Deciders:** Eduardo Almeida
- **Related specs:** 039-static-site-and-read-cache, 035-own-server, 023-controle-de-danos, 005-public-site

## Context

The public pages are already files (decision 0066), but the process of Next stays in memory to generate them, to build
comparisons, to answer no-script filters, and to serve a few other addresses. The owner estimates about 300 MB.

## Decision

- The web server answers every public address from a file or a redirect.
- Next runs only while it generates pages: at a release, and after a publication, started by a socket of systemd.
- A release reuses the pages of the version in use when what they are made of did not change.
- A comparison is one file for each language and section; the browser reads its data from the public API.
- List filters need JavaScript. This supersedes decision 0079.

## Consequences

- The memory of the site process is free while nothing is generated.
- A publication also waits for the program to start.
- Comparisons have no ready HTML for search engines and are not indexed.
- A visitor without scripts cannot filter a list.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Start Next on demand for visitors too | Robots and visitors would keep it awake |
| Render comparisons and filters in the API process | A large refactoring, for pages that a browser can build |
