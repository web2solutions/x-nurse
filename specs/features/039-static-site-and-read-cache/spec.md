# Spec 039: Static public site and read cache

- **Status:** Implementing (approved by the owner on 2026-12-27)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-31
- **Related:** specs 002, 003, 005, 035; decisions 0066, 0067 and 0089; XNU-571, XNU-497, XNU-498, XNU-499

## 1. Problem

The first stress test of the owner's server (035/AC-017.16) held five visitors at once. With ten, the processor was
at 96%. Every public page is built again for every visit, from the same published content. The public reads of the API
also ask the database each time, although their answer is the same for everybody.

## 2. Goals

- A visitor receives a page that is already made.
- A change in the backoffice is public as soon as the backoffice confirms it, as today.
- An operator can generate the pages at any time.
- The public reads of the API do not repeat work on the database.

## 3. Non-goals

- Pages of a person: the private protocol link, the customer app, and the backoffice stay as they are.
- A cache of data of a person.
- A content network of another company.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Reads the public site | Fast pages, with search and filters |
| Catalog editor, super admin | Publish content | The change on the site, and a way to generate it again |
| Owner | Keeps the server | To see that pages and cache work |

## 5. User scenarios

### Scenario 1: a publication

1. An editor publishes a product.
2. The cache of the catalog is cleared, and the pages that show the product are generated.
3. The backoffice confirms, and the next visitor sees the change.

### Scenario 2: a generation by hand

1. An operator opens the screen of the site and chooses to generate everything, or one page.
2. The screen shows the progress, the result, and any page that failed with its reason.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | Every public page that is the same for all visitors is served as a file that already exists. No program answers a visitor: the web server sends every page from a file, and the private protocol link and the affiliate landing are redirects to the customer app and its API. A comparison is one file for each language and section, and the browser reads its data from the public API. Search, filters and order need JavaScript. | Must |
| FR-002 | The pages are generated without a person, and only what is needed: after each publication, the affected ones; with a release, all of them when what they are made of changed, and none otherwise; and when a scheduled news item becomes visible, the ones of the news. The program that makes them runs only while it makes them. | Must |
| FR-003 | A super admin or a catalog editor can generate all pages, or one, and clear the read cache, in the backoffice. One generation runs at a time, and each use is audited. | Must |
| FR-004 | A page whose generation fails keeps its former file, and the failure is shown with its reason. A page whose content was unpublished answers not-found. | Must |
| FR-005 | Search, filters, order, and views of the public lists work in the browser, with the same addresses as before. | Must |
| FR-006 | The public reads of the API that are the same for everybody are answered from a cache. An entry ends at a default time to live of five minutes. | Must |
| FR-007 | After each write of public content, an event clears only the cache of that content. It does not wait for the time to live. | Must |
| FR-008 | The API answers from the database while the cache does not work. | Must |

### Acceptance criteria

- **AC-001.1** — Given generated pages, when the program that makes them is stopped, then every public page, its
  search, and its filters still work.
- **AC-001.2** — Given a comparison of any published products, when a visitor opens its address, then the browser shows
  it from the data of the public API, and no page is generated. An unknown or unpublished product says not found.
- **AC-001.3** — Given the two languages of the site (032/FR-004), when the program that makes the pages is stopped,
  then every page, its search, and the switch of language work in both, and the first page sends each visitor to the
  language of the browser.
- **AC-002.1** — Given a published change, when the backoffice confirms it, then the page of the item, its lists, and
  the page list show it on the next load.
- **AC-002.2** — Given a new release, when it comes into use, then all its pages already exist. If they cannot be
  generated, the version in use stays.
- **AC-002.3** — Given a scheduled news item, when its time comes, then the news page shows it in at most two minutes.
- **AC-003.1** — Given an operator with one of the two roles, when they generate one page or all pages, then the screen
  shows progress and result, and the audit names the operator. Any other role is refused.
- **AC-004.1** — Given that a read fails during a generation, then the former file stays and the screen names the page
  and the reason. An empty list is never written in place of a failed read.
- **AC-004.2** — Given an unpublished product, when the backoffice confirms it, then its address answers not-found.
- **AC-005.1** — Given an address with a search, a filter, an order, or a view, when it is opened or shared, then the
  list shows that selection.
- **AC-006.1** — Given a public read answered once, when it is asked again, then the database is not asked, until its
  time to live ends.
- **AC-006.2** — Given a parameter that the read does not know, then it makes no new entry.
- **AC-007.1** — Given a cached list of foods and one of programs, when a food changes, then only the entries of foods
  are cleared.
- **AC-007.2** — Given a read that began before a write and ended after it, then its old answer is not served to others.
- **AC-007.3** — Given any route that writes public content, then it fires the event. A test fails for a route that does
  not say what it changes.
- **AC-008.1** — Given that the cache is down, when a visitor reads, then the answer comes from the database. A clearing
  that failed waits in the queue of 002/FR-024 and is repeated.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The owner's server holds 160 visitors at once, with 95% of the answers in at most one second. | Stress test of spec 035 |
| NFR-002 | Data of a person never enters the cache or a generated page. | A test refuses a cached route with a session or a token |
| NFR-003 | A cache that does not answer delays a read by at most 50 ms. | Unit test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Content group | A part of the public content that changes together: catalog, stacks, harm control, comparisons, foods, training, recommendations, each editorial kind, each legal document |
| Generation | One run that makes all pages, the ones of a content group, or one page |

## 9. Health data and privacy

- **Data involved:** published content only.
- **Who can see it:** everybody.
- **Retention and deletion:** a cache entry ends in minutes. A page is replaced or removed with its content.

## 10. Edge cases and errors

- Two publications close together: the second waits for the first, and the last content wins.
- The program stops in the middle of a generation: a file is complete or is the former one, never a half.
- Seeds and migrations write without the API: a release clears the cache and generates every page.

## 11. Open questions

None.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created. The owner asked for static pages, a Redis cache in a class of its own, and events after each write, and approved the plan on the same day | Claude Code for Eduardo Almeida |
| 2026-12-28 | Source of the approval, asked for by the review of the pull request 352. The owner wrote on 2026-12-27: "site nao sera mais dinamico, tera paginas publicas estaticas e geradas automaticamente e manualmente no backoffice. os end points de leitura vao ter uma camada de cache usando o redis. deve se criar uma classe pra isso. cache expira no ttl padrao e eventos disparados apos escrita vao triggar a limpeza do cache especifico". The owner then approved the plan "Site público estático e cache Redis nas leituras" in the session. The plan says that its approval is also the approval of this spec, of its amendments, and of decisions 0066 and 0067 | Claude Code for Eduardo Almeida |
| 2026-12-28 | Joined with 032: the language is in the address, so each page is one file for each language, the search has one index for each language, and nginx answers the first page. An old address without a language still asks the site, which knows its English name. Added AC-001.3 | Claude Code for Eduardo Almeida |

## Amendment approved 2026-12-28 (XNU-522)

The owner approved the exception for filters without JavaScript. AC-005.2: Given scripts are disabled, when the visitor applies the native food or peptide filter form, then the same public address shows the filtered result, preserves search and other filters, and answers with Cache-Control no-store. A normal visit still uses its generated file. Decision 0079 records this narrow exception.

## Amendment approved 2026-12-31 (XNU-571)

The owner asked that the web server send the files directly, so that the process of the site does not stay in memory,
and that a deploy generate only what is necessary. The owner chose that comparison pages read their data from the API
by REST, and that list filters work with JavaScript. FR-001, FR-002 and AC-001.2 change above.

- AC-005.2 is withdrawn. The dynamic no-script filter response no longer exists. A visitor without scripts sees the
  generated list and a notice that filtering needs JavaScript.
- AC-002.4 — Given a release whose pages are made of the same things as the one in use, and no migration or seed ran,
  when it comes into use, then its pages are the former files and none is generated.
- AC-002.5 — Given no publication and no release, then no process of the public site runs.

Decision 0089 records the architecture and supersedes 0079.
