# 0079: No-script public list selections

Integration identifier: this unlanded no-script decision was originally numbered 0078 in PR #351 and is now 0079. Its approved content and owner approval remain unchanged; 0078 identifies the independent panel privacy decision.
- **Status:** Superseded by 0089
- **Date:** 2026-12-28
- **Deciders:** Eduardo Almeida
- **Related specs:** 039, 023, 005

## Context

Generated pages cannot select a submitted query when scripts are disabled, while
023/AC-002.11 and 005/AC-029.8 require the native filter forms to work.

## Decision

The owner approved dynamic, non-cacheable responses only for explicit no-script
filter submissions. Native forms mark those requests with `sem_scripts=1` on the
existing food or peptide list address. nginx bypasses generated files only for
those marked list GET requests and native form POST submissions on those same two paths. The same collection reader, filter projection and
list components render the response with the submitted selection. Middleware
sets `Cache-Control: no-store`. Normal public pages remain pre-generated.

## Consequences

Native forms preserve search and filters without duplicating domain rules.
The fallback requires the site process. Normal visits retain static delivery.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Retire the no-script acceptance criterion | The owner selected the exception instead. |
| Render every query dynamically | It would discard the approved static architecture. |

Native forms use a server action so the initial generated page can preserve the search from the submitted request address. The action merges only the chosen fields and redirects to the marked no-store selection. nginx also forwards native POST submissions on these two list paths.
