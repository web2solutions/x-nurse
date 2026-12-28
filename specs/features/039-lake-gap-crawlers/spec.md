# Spec 039: Lake gap crawlers, finding judgment, and the lake console

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-28
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [034](../034-catalog-data-lake/spec.md); [023](../023-controle-de-danos/spec.md) FR-003; [008](../008-nutrition/spec.md); [003](../003-backoffice/spec.md) FR-031; [decision 0053](../../decisions/0053-catalog-data-lake.md); [decision 0065](../../decisions/0065-lake-console-spa-websocket.md); [decision 0066](../../decisions/0066-lake-console-control-plane.md); [decision 0067](../../decisions/0067-lake-manager-sqlite.md); [decision 0068](../../decisions/0068-lake-console-react-shadcn.md); [decision 0069](../../decisions/0069-lake-manager-grpc.md); [decision 0070](../../decisions/0070-lake-console-portuguese.md); Linear XNU-469, XNU-473, XNU-477, XNU-478, XNU-479, XNU-480, XNU-481, XNU-484, XNU-486, XNU-490, XNU-491, XNU-492

> Owner request of 2026-12-27: crawlers for each product domain fill catalog gaps from the public web; the first test is the glycemic index of each food; the crawler searches more than one source and ranks source importance; a separate component judges crawler findings; each new finding can be approved or rejected; a UI coordinates the lake and the people and jobs that use it. The owner then required the cheapest UI stack that still supports that work, refused a desktop shell, and said the first plan was superficial. On 2026-12-27 the owner wrote "aprovado". The owner then wrote that the judge does not reject and only flags. The owner then wrote that the UI and the crawlers are not the same service, and that one must not stop the other. The owner then asked for a rich UI, a single-page application, and a websocket. The owner then wrote that everything that happens in the lake must be managed in the UI: input, output, and data manipulation. The owner then allowed a database engine for the Lake Manager if that support is needed. The owner then wrote that the console uses React and shadcn so the controls are not invented. The owner then wrote that the Lake Manager talks to components such as the crawler through gRPC. The owner then wrote that the console UI is in Portuguese, and that it has no forms and no magic screens. The owner then wrote that there must be viewers of the data deposited in the lake. The owner then wrote that a stakeholder cannot see how to start and stop the crawlers, cannot see the progress of the crawlers that are working, and that the console is too confusing for any stakeholder to understand and operate. The owner then wrote that every screen looks like a magic panel, a magic table, a magic form, and magic fields. Defaults below close every earlier choice. The owner then wrote "construa". FR-022 and FR-023 are approved. The owner then wrote that the console needs charts, indicators, and clear action buttons. FR-024 records that request. The owner then wrote that the interface looks like a site made in FrontPage in 1990. FR-025 records that request. The owner then wrote that buttons do not work, that crawler control is not visible, that lake data is not visible, and that data gaps are not visible. FR-026 records that request. The owner then wrote that the glycemic-index crawler and the language crawler must work, and that the screen shows the source. FR-027 records that request. The owner then wrote that the plan was incomplete, asked for the UX of the tool, and asked that the domains be understood. The owner then wrote "aprovado" on 2026-12-27. FR-027 is approved. Spec number 038 is already used by agent-session compact on another worktree. The owner then wrote that the search crawler must have a function to search and add sources and a function to search data in the added sources. The owner then wrote "aprove a spec". FR-028 records that request and is approved. The owner then asked to group sources by origin instead of listing many rows of the same source. The owner then confirmed the grouping plan. FR-029 records that request and is approved. The owner then asked for a complete review of every console screen and said the console must be an enterprise system, not a proof of concept. The owner then wrote "aprovado, mitigue tudo, nao me pergunte nada, faca tudo entregue". FR-030 through FR-037 record those mitigations and are approved.

## 1. Problem

The catalog already holds foods, compounds, guides, exercises, programs, and diets. Many sourced fields are empty. The committed glycemic-index seed has 19 rows. The food seed has 233 foods, and the ketogenic food seed has 214. Spec 034 already names missing glycemic indices as a first quality gap.

Today collection starts from a quoted URL. It does not read a gap list, does not search a second source, does not judge a finding, and has no screen on which a person can approve or reject what the crawler found. The backoffice food screen confirms a value that is already in the product. It does not coordinate lake runs.

## 2. Goals

- One crawler per catalog domain reads gaps from a lake export and writes findings. This spec implements the glycemic-index crawler. Later domains reuse the same finding, judgment, and decision path.
- The crawler searches more than one public source for the same gap.
- A judge scores each new finding and only flags it. The judge does not approve it and does not reject it.
- A person approves or rejects each new finding on a local lake console.
- The console is the control plane. Every lake input, output, and data change is started and reviewed on the console.
- The Lake Manager keeps jobs, worker state, and the console index in a local SQLite file. Lake evidence stays in the immutable run directories.
- The console, the crawler, and the judge are separate processes. The console may launch a worker. It does not run that worker in the console process. Stopping one does not stop the other.
- The Lake Manager talks to the crawler, the judge, and the other lake workers through gRPC on the local loopback.
- The console is a rich single-page application in React. Controls come from the shared shadcn kit. Visible text is Portuguese. A websocket pushes lake changes to the open screen as the crawler writes them.
- The console has no generic form and no screen that hides the lake object it will change. Each lake action is a named button on the run, finding, food, or export already on that screen.
- The console shows the catalog data deposited in the lake: the loaded export, a complete build run, and a release.
- A stakeholder starts and stops the glycemic-index crawler from the panel, and sees the progress of the crawler that is working.
- Every console screen names the lake object it shows, says what the person can do, and uses Portuguese words a stakeholder can read.
- The panel shows charts and indicators of the real lake counts, and every lake action is a clearly named button.
- The console uses the same operator frame, page header, statistic cards, and panels as the product backoffice.
- Every signed-in screen shows crawler start and stop. Data families with rows appear first. Catalog quality gaps are listed on the panel and on the data screen.
- The search crawler first searches and adds sources, then searches data in the sources already added.
- The panel and the sources screen group search sources and finding sources by host, and each URL stays visible under that host.
- Every signed-in screen keeps a compact crawler and translation strip. The source inventory lives on the sources screen. Long lists search, filter, and page. A finding outside the glycemic-index range cannot be approved. Catalog viewers name the record.
- Approved findings become evidence for a later extractor. Rejected findings do not.
- The product working value does not change in this spec.

## 3. Non-goals

- Crawlers for compounds, guides, exercises, programs, or diets.
- Writing `foods.glycemic_index` or any other product working value.
- Publishing a value on a public page.
- A hosted lake service, a desktop shell, or a console on the product server.
- Batch approval.
- Reading the customer zone.
- Replacing the quote-driven collector of 034.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | Start a run, see quarantine, promote later |
| Catalog editor | Operator | Approve or reject each finding |
| Gap crawler | Domain collector | Write findings and gaps, then stop |
| Finding judge | Flags a finding | Relevance, rank, and reason; no approval and no rejection |
| Extractor | Later job | Read only approved evidence |
| Resolver | 034 judge of a fact | Unchanged in this spec |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: empty glycemic index, table source

1. The owner starts a glycemic-index gap run from a lake export.
2. A food with an empty index is first in the queue.
3. The crawler finds a published table for the same food and the same preparation, with the number in a quoted span.
4. The finding is pending, rank `table`.
5. The judge flags it as an accept candidate. The finding stays pending.
6. The editor approves it on the console.
7. The finding becomes evidence. The product index stays empty.

### Scenario 2: second source

1. The crawler already recorded one source for a food and a preparation.
2. It continues and records a second source as another pending finding.
3. It does not stop at the first hit.

### Scenario 3: wrong preparation

1. The source names the same food and a different preparation.
2. The judge flags the finding as wrong preparation. The finding stays pending.
3. The editor may reject it. It does not become evidence.

### Scenario 4: reject without a reason

1. The editor tries to reject a finding and leaves the reason empty.
2. The console refuses. The finding stays pending.

### Scenario 5: confirmed index

1. The export already holds an operator confirmation of that food's glycemic index.
2. The console does not offer to replace that confirmed value.
3. The crawler may still record a new source as a finding. It does not ask to overwrite the confirmation.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A domain gap crawler reads catalog gaps from a lake export and writes findings. It does not choose a working value, does not write the product database, and does not store a raw page, a host name of a reference app, or a secret. | Must |
| FR-002 | For one gap the crawler searches more than one public source. A first hit does not end the search for that food and that preparation. | Must |
| FR-003 | A new source, including a host that is not yet an accepted collection host, is stored as a pending finding. Crawl rules, throttle, no login, and no account page still apply. A login wall, an account page, or a robots refusal is a gap and writes no approvable finding. | Must |
| FR-004 | A finding judge scores each pending finding for relevance, rank, span, identity, and the name guard. It records a flag: `accept-candidate`, `flagged`, or `hold`. It does not approve the finding and it does not reject the finding. The finding stays `pending` until a person decides. | Must |
| FR-005 | A signed-in owner or catalog editor approves or rejects each pending finding on the lake console, from the finding page, from the findings list, or as a confirmed set of at most 50 findings of one job. Rejection requires a reason. Approval records the person and the time. A rejected finding does not become evidence. An approved finding becomes evidence for a later extractor. The same refuse rules apply to one finding and to each id in a set. | Must |
| FR-006 | The glycemic-index crawler queues every food whose index is empty before foods that already have an index. A retired food is out. Identity is the same food and the same preparation. Rank is a published table, then a study, then a community source, as 023/FR-003. A different preparation is not a match. A number is never invented. A food zero stays zero. | Must |
| FR-007 | When no accepted finding exists, the field stays empty and the run records a gap with a reason. | Must |
| FR-008 | The lake console shows runs, quarantine, gaps, pending findings, flags, sources by opaque key, decisions, and one food with every finding of that food. Host names stay off public artifacts. | Must |
| FR-009 | A later extractor reads only approved evidence. This spec does not run that extractor and does not change the product catalog. | Must |
| FR-010 | The crawler, the judge, and the console never read the customer zone. | Must |
| FR-011 | The console runs on the owner's Mac as its own process, and is used in a local browser. It is not a hosted product screen and not a packaged desktop app. | Must |
| FR-012 | An operator-confirmed glycemic index is not offered for replacement. A later source does not remove that confirmation. | Must |
| FR-013 | The quote-driven collector of 034 stays available for a cited page. Gap crawling is a separate run. | Must |
| FR-014 | Each gap run writes its own immutable directory. A run without a complete manifest is quarantine. A second run with the same inputs does not duplicate a finding that already has a decision. | Must |
| FR-015 | The console, the gap crawler, and the finding judge are separate processes. The console may launch a worker as a detached process. It does not run the crawl or the judgment inside the console process, and it does not wait for that worker to finish. Stopping the console does not stop a crawl. Stopping a crawl does not stop the console. The console reads lake files and shows each finding the crawler has already written, including while the run is still open. | Must |
| FR-016 | The lake console is a rich single-page application in the local browser, written in React. Buttons, fields, tables, dialogs, and badges come from the shared shadcn kit. The console does not invent those controls. Navigation among panel, runs, findings, sources, jobs, and one food does not reload the document. A signed-in websocket pushes a new snapshot when a run, finding, flag, gap, job, or decision changes. | Must |
| FR-017 | The console manages lake input, output, and data manipulation. From the console the operator starts build, verify, collect, gap crawl, judge, search, lookup, promote, and restore; reviews runs, quarantine, gaps, findings, flags, evidence, and releases; and approves or rejects findings. Each write asks for confirmation. The console never receives a product database credential. | Must |
| FR-018 | The Lake Manager stores jobs, worker state, and the console index in one local SQLite file beside the lake root. The lake store remains the immutable run directories of 034. The manager database is not the lake store, not the product database, and not a hosted engine. | Must |
| FR-019 | The Lake Manager talks to the gap crawler, the finding judge, and the other lake workers through gRPC. Each worker listens on the local loopback only. The browser still talks to the console through HTTP and the websocket. The manager does not run the worker call inside the console process. | Must |
| FR-020 | The console text is Portuguese. This is a local operator exception to decision 0027. The console does not present a generic form. Each lake action is a named button beside the run, finding, food, or loaded export it will use. | Must |
| FR-021 | The console shows the catalog data deposited in the lake. The loaded export lists each catalog family and its real rows. A complete build run lists its bronze families, its silver facts, and its quality report. A release lists its gold facts and its promoted seed files. Opening a row shows that record. The viewers are read-only. The customer zone is not shown. An empty family says it has no rows. The screen names the export, run, or release it is reading. | Must |
| FR-022 | The panel is the crawler control. It starts the glycemic-index crawler of the loaded export and stops the crawler that is working. While a crawler works, the same screen shows which food it is on, how many foods are done, how many foods are queued, how many pages it has read, how many findings it has written, and how many gaps it has recorded. The numbers update on the open screen. When no crawler is working, the screen says so. A failed crawler says why in Portuguese. The panel does not show a process id, a directory hash, or an English action code. Stopping the crawler keeps the findings already written and does not stop the console. | Must |
| FR-023 | Every console screen is readable by a stakeholder. Each screen opens with a Portuguese sentence that names the lake object and says what the person can do there. An empty list says it has no rows. Rank, flag, relevance, state, and catalog family names appear in Portuguese. A run or a release is named by what it is and when it ran, not by a directory hash alone. The finding decision uses named Portuguese controls. The only unlabeled secret field is the local sign-in secret, and that field is labeled. | Must |
| FR-024 | The panel shows indicators of pending findings, approved findings, rejected findings, gaps, and whether a crawler is working. It shows a chart of findings by state and a chart of crawler progress. The data screen shows a chart of catalog families that have rows and families that are empty. Every number comes from the lake. An empty chart says there is nothing to show. Each lake action is a clearly named Portuguese button beside the object it will change. Start and stop of the crawler are distinct buttons. | Must |
| FR-025 | The console uses the shared operator shell, page header, statistic cards, panels, and status badges of the product kit. The look is Laboratório escuro. Sign-in uses the shared authentication layout. The console does not present a homemade sidebar of plain buttons or a stack of unstyled tables as the page frame. | Must |
| FR-026 | Every signed-in screen shows the crawler start and stop buttons. Those buttons sit in a compact strip. The strip does not list source URLs. The data screen lists catalog families that have rows before empty families, and each family has a named open button. The panel and the data screen list catalog quality gaps from the latest complete build: food, field, and reason. A catalog row lists the Portuguese name when the export stores `name_pt`. The loaded export is the catalog export under review, not a one-food fixture. | Must |
| FR-027 | The signed-in local console shows each loaded search source and each finding source: the host and the URL. The sources screen lists those URLs. The finding list and the finding page show that finding's URL. The panel names each host once with the count of its URLs. A public artifact of the run still has no host name. The start button names the web search for missing glycemic indices. A crawl run is named as a crawl. A crawl gap is listed with the food name, the field, and the reason in Portuguese. Each run shows only the actions that run accepts. The live console refuses to start a web search when the loaded seeds are local only. A catalog quality gap lists the domain, the record name, the field, and the state. A catalog family list names the row. The jobs screen and the food page use the Portuguese food name. | Must |
| FR-028 | The search crawler has two functions. The first searches the public web for sources and adds each source that passes the crawl rules to the lake source list. The second searches those added sources for catalog data and writes pending findings. The console starts each function with its own named Portuguese button on the loaded export. Source search writes no glycemic-index finding. Data search reads only the added sources and does not add a new host. Data search refuses to start when the added source list is empty. The sources already loaded stay on the list. A source found by the first function is added after the crawl rules pass. A followed page is added only when its text names a queued food and the path is not a site navigation page. A search address that redirects to a crawl-safe page adds that page. When robots refuse a wiki search path, the crawler tries the article address for that query. A found source is added only when its host is on the accepted public host list. The console shows each added source with its host and its URL. There is no blank URL form. Source search and data search stay separate processes from the console. One of them works at a time. | Must |
| FR-029 | The sources screen groups search sources and finding sources by host. Each host appears once, with the count of its URLs. Each URL of that host stays visible under the host, with no second click, on the sources screen. The panel names each host once with that count and does not list every URL. Finding sources keep the URL, the finding count, and the opaque key. The finding list and the finding page still show that finding's URL. A public artifact of the run still has no host name. A source whose host is empty takes the host from its URL. A source with no host is grouped under the Portuguese label for a missing origin. Hosts appear in alphabetical order. URLs keep the order of the loaded list. A new URL that arrives while the sources screen is open joins the host already shown, and the panel count of that host increases. | Must |
| FR-030 | Every signed-in screen shows a compact strip with source-search start, data-search start, crawl stop, translation start, and translation stop. The strip names the function that is working: source search, data search, or translation. While a crawl or a translation works, the strip shows the current food or record, how many are done, how many are in the queue, pages read when the crawl reports them, findings written, gaps recorded, and a progress bar of done over queued. The same indicators and the progress bar appear on the panel above the gap tables. The numbers match the findings and gaps already written by the working run. The strip does not list source URLs. | Must |
| FR-031 | A long list on the console shows at most 50 rows at a time, says how many rows it is showing of the total, and offers previous and next when more rows remain. This applies to findings, pending findings, crawl gaps, language gaps, catalog quality gaps, jobs foods, runs, job history, source URLs, and catalog family rows that are not already paged by the catalog viewer. The findings list is split by job (food vs translation) and by origin or catalog family, filters by state, and searches the record name, the proposed value, and the source URL. It does not mix those jobs on one grid. The jobs food list searches the food name. The sources screen searches the URL. | Must |
| FR-032 | The finding page shows the cited span, the source URL as a link, the current catalog glycemic index when the export stores one, and the judge flag or the Portuguese sentence that the finding is not yet judged. A glycemic-index finding whose value is outside 0 to 100 cannot be approved; the console refuses and the finding stays pending. A translation whose proposed text repeats the same word three or more times in a row is marked on the finding page. The food page lists that food's findings in a table with value, rank, state, relevance, and source URL, and marks a value outside 0 to 100. Previous and next pending findings are named controls on the finding page and stay inside the same job and origin or catalog family. | Must |
| FR-033 | The runs screen shows whether each run is complete or incomplete. The runs list is newest first. Crawl gaps on that screen name the run they belong to, and the newest crawl gaps appear first. A gap reason appears in Portuguese. Job history shows the action, the situation, the start time, the finish time when it exists, and the failure reason in Portuguese when the job failed. | Must |
| FR-034 | Evidence lists family, record, proposed value, source URL, cited span, operator, and decision time, and opens the finding. A catalog silver, quality, or gold row shows the record name beside the identity. A catalog record shows Portuguese field labels and human values: an empty list, a yes or no, and a blank stay readable. A seed file that is a JSON array of objects is shown as a table of those objects. Each catalog viewer has a named control that returns to the list it came from. A release is named by what it is and when it was written, not by a hash alone. | Must |
| FR-035 | When a signed-in browser reloads, the console shows a Portuguese restore sentence until the session cookie is accepted or refused. It does not flash the secret form while that check is still open. | Must |
| FR-036 | Rejecting a finding with an empty reason, approving a finding already decided, and refusing a glycemic index outside 0 to 100 each say why in Portuguese. | Must |
| FR-037 | The sources screen marks a URL whose path is a country, a person, or another page that does not name a queued food, so the operator can see that source search kept a page that is not a food article. The mark does not remove the URL. | Must |

### Acceptance criteria

- **AC-001.1** — Given a lake export, when a glycemic-index gap run finishes, then each finding has food id, field, cited value, span, opaque source, rank, locator hash, and state `pending`, and the raw page is absent.
- **AC-001.2** — Given a finished gap run, when the product database is read, then `foods.glycemic_index` is unchanged.
- **AC-002.1** — Given two public pages that each declare the same food and preparation, when the crawler runs, then both findings are stored.
- **AC-003.1** — Given a host that is not on the accepted list, when the crawler finds a public page there that passes crawl rules, then the finding is pending and is not evidence.
- **AC-003.2** — Given a login wall, an account page, or a robots refusal, when the crawler runs, then the run records a gap and stores no approvable finding for that page.
- **AC-004.1** — Given a pending finding whose span is missing, when the judge runs, then the flag is `flagged` and the state stays `pending`.
- **AC-004.2** — Given a pending finding for the same food and a different preparation, when the judge runs, then the relevance is wrong preparation, the flag is `flagged`, and the state stays `pending`.
- **AC-004.3** — Given two pending findings of the same rank, different values, and dates that cannot be compared, when the judge runs, then both flags are `hold` and both states stay `pending`.
- **AC-004.4** — Given a pending finding that the judge flags, when the judge run finishes, then no finding is `approved` or `rejected` and no evidence row is written by the judge.
- **AC-005.1** — Given a pending finding, when the editor approves it on the console, then the state is `approved`, the person and the time are stored, and an evidence row exists.
- **AC-005.2** — Given a pending finding, when the editor rejects it with a reason, then the state is `rejected` and no evidence row exists.
- **AC-005.3** — Given a pending finding, when the editor rejects it with an empty reason, then the console refuses and the state stays `pending`.
- **AC-006.1** — Given a food with an empty glycemic index and a table page for the same preparation, when the crawler and the judge run, then the finding is pending, rank `table`, with a span.
- **AC-006.2** — Given only a community page for that food and preparation, when the crawler runs, then the finding rank is `community` and is not raised to `table`.
- **AC-006.3** — Given a retired food, when the crawler builds the queue, then that food is absent.
- **AC-007.1** — Given a food with no usable source, when the run finishes, then the gap reason is recorded and the index stays empty.
- **AC-008.1** — Given a finished judged run, when the editor opens the console, then the panel, the run, the finding queue, the sources, and the food page are reachable, and a public artifact of the run has no host name.
- **AC-009.1** — Given an approved finding, when a later reader asks for evidence, then that finding is present. Given a rejected finding, then it is absent from evidence.
- **AC-010.1** — Given a customer-zone directory beside the export, when the crawler, the judge, or the console runs, then that directory is not read.
- **AC-011.1** — Given the console process, when it starts, then it listens only on the local loopback address.
- **AC-012.1** — Given a food whose glycemic index an operator has confirmed, when the editor opens that food on the console, then no control offers to replace the confirmed value.
- **AC-013.1** — Given the quote-driven collector, when a cited page is collected, then that command still writes evidence only and does not start a gap run.
- **AC-014.1** — Given a gap run whose manifest is not complete, when the console lists runs, then that run is quarantine.
- **AC-014.2** — Given a finding that already has a decision, when a second run uses the same inputs, then that decided finding is not stored again as pending.
- **AC-015.1** — Given a running console, when the operator starts a crawl from the console, then a separate crawl process starts, the console answers at once, and the crawl is not run inside the console process.
- **AC-015.2** — Given a crawl that is still fetching pages, when the editor opens the console, then the console answers and the crawl keeps running.
- **AC-015.3** — Given a crawl that has already written a pending finding and has not yet written `complete.json`, when the editor opens the finding queue, then that finding is visible.
- **AC-016.1** — Given a signed-in console, when the editor moves from the panel to runs, findings, sources, jobs, and one food, then the document does not reload.
- **AC-016.2** — Given an open finding queue and a websocket session, when a crawler writes a new pending finding, then that finding appears on the open screen without a manual refresh.
- **AC-016.3** — Given a signed-in console, when the editor opens sign-in, findings, and jobs, then the actions use the shared button, field, table, and dialog controls.
- **AC-017.1** — Given a signed-in console, when the operator opens jobs, then Montar lake, Verificar, Coletar página citada, Rastrear lacunas, Julgar, Buscar, Consultar, Promover, and Restaurar are available as named buttons.
- **AC-017.2** — Given a signed-in console, when the operator starts a lake job without confirmation, then the console refuses and no worker starts.
- **AC-017.3** — Given an approved finding, when the operator opens evidence on the console, then that finding is listed.
- **AC-018.1** — Given a started console, when the lake root is read, then `manager.sqlite` exists and holds the jobs table.
- **AC-018.2** — Given a crawl started from the console, when the jobs list is read, then that job is present with its worker state, and the finding files remain in the run directory.
- **AC-019.1** — Given a signed-in console, when the operator starts a crawl, then a separate worker process listens for gRPC on loopback and the manager starts that crawl through a gRPC call.
- **AC-019.2** — Given a worker that is serving gRPC, when the console process stops, then the worker keeps running.
- **AC-019.3** — Given a worker start, when the listen address is not loopback, then the worker refuses to serve.
- **AC-020.1** — Given a signed-in console, when the editor opens the panel, then the navigation and headings are Portuguese.
- **AC-020.2** — Given the jobs screen, when the editor looks for a lake action, then each action is a named button and there is no action menu.
- **AC-020.3** — Given a loaded export, when the editor starts a gap crawl, then the button sits on the panel that already shows that export, and the crawl starts without a blank form.
- **AC-021.1** — Given a loaded export that holds a food row, when the editor opens that family on the console, then that food row is listed and opening it shows that record.
- **AC-021.2** — Given a complete build run, when the editor opens silver, then each silver fact shows identity, field, value, source, span, and state.
- **AC-021.3** — Given a complete build run whose quality report holds a gap, when the editor opens quality, then that gap is listed.
- **AC-021.4** — Given a release, when the editor opens gold, then each gold fact is listed.
- **AC-021.5** — Given a customer-zone directory beside the lake, when a viewer opens, then that directory is not read.
- **AC-021.6** — Given an empty catalog family, when the editor opens it, then the screen says the family has no rows.
- **AC-021.7** — Given a signed-in console, when the editor opens a viewer, then the text is Portuguese, the screen names the export, run, or release being read, and there is no query form.
- **AC-022.1** — Given a loaded export and no crawler working, when the editor opens the panel, then a button named in Portuguese starts the glycemic-index crawler of that export.
- **AC-022.2** — Given that crawler still working, when the editor confirms stop, then the crawler process stops, the findings already written stay, the console stays up, and the panel says no crawler is working.
- **AC-022.3** — Given a crawler that has read pages and written findings, when the editor watches the panel, then the screen names the current food and shows foods done, foods queued, pages read, findings written, and gaps recorded, and those numbers change without a manual refresh.
- **AC-022.4** — Given no crawler working, when the editor opens the panel, then the screen says no crawler is working.
- **AC-022.5** — Given the panel, when a stakeholder reads it, then the crawler control has no process id, no directory hash, and no English action code.
- **AC-022.6** — Given a crawler that failed, when the editor opens the panel, then the failure reason is in Portuguese.
- **AC-023.1** — Given a signed-in console, when the editor opens the panel, runs, findings, sources, jobs, evidence, and data, then each screen shows a Portuguese sentence that names the lake object and says what the person can do.
- **AC-023.2** — Given a list with no rows, when the editor opens that screen, then the screen says the list has no rows.
- **AC-023.3** — Given a finding whose rank is `table`, flag is `accept-candidate`, and relevance is `same-food-same-preparation`, when the editor opens that finding, then those three values appear in Portuguese.
- **AC-023.4** — Given a complete build run, when the editor opens runs or data, then that run is named by what it is, and the directory hash is not the only name.
- **AC-023.5** — Given the loaded export, when the editor opens data, then each catalog family is named in Portuguese.
- **AC-023.6** — Given a pending finding, when the editor opens it, then approval and rejection are named Portuguese controls, and there is no unlabeled field.
- **AC-024.1** — Given a signed-in console, when the editor opens the panel, then indicators show pending findings, approved findings, rejected findings, gaps, and whether a crawler is working.
- **AC-024.2** — Given findings in more than one state, when the editor opens the panel, then a chart shows those findings by state, and the numbers match the lake.
- **AC-024.3** — Given a crawler that is working, when the editor watches the panel, then a chart shows crawler progress from foods done and foods queued.
- **AC-024.4** — Given a loaded export, when the editor opens data, then a chart shows how many catalog families have rows and how many are empty.
- **AC-024.5** — Given a chart with no rows, when the editor opens that screen, then the chart says there is nothing to show.
- **AC-024.6** — Given the panel, when the editor looks for crawler control, then start and stop are distinct named Portuguese buttons.
- **AC-025.1** — Given a signed-in console, when the editor opens the panel, then the page uses the shared operator shell, a page header, and statistic cards.
- **AC-025.2** — Given the sign-in screen, when the editor opens the console, then the screen uses the shared authentication layout and the product logo.
- **AC-025.3** — Given a signed-in console, when the editor moves among panel, runs, findings, jobs, and data, then the operator shell stays and the document does not reload.
- **AC-026.1** — Given a signed-in console on data, when the editor looks for crawler control, then start and stop are visible without returning to the panel.
- **AC-026.2** — Given a loaded export with empty families and families that have rows, when the editor opens data, then a family with rows appears before an empty family, and each family has a named open button.
- **AC-026.3** — Given a complete build whose quality report holds a gap, when the editor opens the panel or data, then that gap is listed with the food, the field, and the reason.
- **AC-026.4** — Given a catalog food whose export row stores `name_pt`, when the editor opens the foods family, then that Portuguese name is listed.
- **AC-027.1** — Given a signed-in console with loaded search sources, when the editor opens the panel, then each host appears once with the count of its URLs. When the editor opens the sources screen, then each URL appears under that host.
- **AC-027.2** — Given a finding whose private locator holds a URL, when the editor opens the sources screen, the finding list, or that finding, then the screen shows that URL.
- **AC-027.3** — Given that same finding, when a public artifact of the run is read, then the host name is absent.
- **AC-027.4** — Given a signed-in console, when the editor opens the panel, then the data-search button reads `Buscar dados nas fontes adicionadas`.
- **AC-027.5** — Given a finished crawl run, when the editor opens runs, then that run is named as a glycemic-index search, Verify and Promote are absent, and Judge appears only when the run has a finding.
- **AC-027.6** — Given a crawl gap, when the editor opens runs, then the gap lists the food name, the field, and the reason in Portuguese.
- **AC-027.7** — Given a catalog food whose export row stores `name_pt`, when the editor opens jobs or that food, then the Portuguese name is shown.
- **AC-027.8** — Given a live console whose seeds are local only, when the editor starts the web search, then the console refuses and no crawl starts.
- **AC-027.9** — Given a quality gap whose record is a product or a guide slug, when the editor opens the panel or data, then the gap lists the domain, the record name, the field, and the state, and the row is not labeled as a food.
- **AC-027.10** — Given a catalog family with named rows, when the editor opens that family on data, then the list uses a Name column and does not show an empty Field column.
- **AC-028.1** — Given a signed-in console with a loaded export, when the editor opens the panel, then two distinct named Portuguese buttons start source search and data search, and the previous single web-search start is not the only control.
- **AC-028.2** — Given a public page that passes the crawl rules, when source search runs, then that source is added to the lake source list with its host and URL, and no glycemic-index finding is written.
- **AC-028.3** — Given an added source that declares a food and a glycemic index, when data search runs, then a pending finding is written from that source.
- **AC-028.4** — Given an empty added-source list, when the editor starts data search, then the console refuses and no data search starts.
- **AC-028.5** — Given a source added by source search, when the editor opens the sources screen, then that host appears once and that URL appears under it. When the editor opens the panel, then that host appears once with the count of its URLs.
- **AC-028.6** — Given a signed-in console, when the editor confirms source search or data search, then a separate process starts, the console answers at once, and the search is not run inside the console process.
- **AC-028.7** — Given a login wall, an account page, or a robots refusal, when source search runs, then that page is not added as a source.
- **AC-028.8** — Given a data search, when it reads pages, then it stays on the added sources and does not add a new host.
- **AC-029.1** — Given several search-source URLs of the same host, when the editor opens the panel or the sources screen, then that host appears once.
- **AC-029.2** — Given those URLs, when the editor opens the sources screen, then each URL of that host is visible with no extra click.
- **AC-029.3** — Given finding sources of the same host, when the editor opens the sources screen, then those sources sit under that host and each row still shows the URL, the finding count, and the opaque key.
- **AC-029.4** — Given a signed-in sources screen that already shows a host, when a new URL of that host arrives, then the URL joins that host and the host still appears once. The panel count of that host increases.
- **AC-030.1** — Given a signed-in console on findings, when the editor looks for crawler control, then start and stop are visible and the source URL list is absent.
- **AC-030.2** — Given a data search that is working, when the editor watches the panel, then the screen names the current food and shows foods done, foods queued, pages read, findings written, gaps recorded, and a progress bar, and those numbers match the findings and gaps already written.
- **AC-030.3** — Given a source search that is working, when the editor opens any signed-in screen, then the strip says source search is working, not data search.
- **AC-031.1** — Given more than 50 pending findings, when the editor opens the findings list, then 50 rows appear, the screen says how many of the total are shown, and next shows the following rows.
- **AC-031.2** — Given findings of both jobs, when the editor opens the food findings tab, then translation findings leave the list.
- **AC-031.3** — Given more than 50 foods, when the editor opens jobs and searches one food name, then that food remains and the others leave the list.
- **AC-032.1** — Given a pending glycemic-index finding whose value is 138, when the editor tries to approve it, then the console refuses, the finding stays pending, and the refusal is in Portuguese.
- **AC-032.2** — Given a pending finding, when the editor opens it, then the cited span, the source URL, and the judge flag or the not-yet-judged sentence are visible.
- **AC-032.3** — Given a food with two glycemic-index findings, when the editor opens that food, then both findings appear in a table.
- **AC-032.4** — Given a translation whose proposed text repeats the same word three times in a row, when the editor opens that finding, then the page marks the repetition.
- **AC-033.1** — Given a complete run and an incomplete run, when the editor opens runs, then each row says whether that run is complete.
- **AC-033.2** — Given a failed job, when the editor opens jobs, then the history shows the start time and the failure reason in Portuguese.
- **AC-033.3** — Given two finished crawls, when the editor opens runs, then the newer crawl is listed above the older crawl.
- **AC-033.4** — Given an older crawl gap and a newer crawl gap, when the editor opens runs, then the newer crawl gap is listed above the older crawl gap.
- **AC-034.1** — Given an approved finding, when the editor opens evidence, then the source URL and the cited span are listed.
- **AC-034.2** — Given a silver fact whose identity is a food id, when the editor opens silver, then the food name is listed beside that identity.
- **AC-034.3** — Given a catalog food record, when the editor opens it, then field labels are Portuguese and a control returns to the foods family.
- **AC-034.4** — Given a seed file that is a JSON array of objects, when the editor opens it, then those objects appear as table rows.
- **AC-035.1** — Given a signed-in console, when the editor reloads the panel, then the restore sentence appears before the panel, and the secret form does not appear while the cookie is still valid.
- **AC-036.1** — Given a pending finding, when the editor rejects it with an empty reason, then the console refuses in Portuguese and the state stays pending.
- **AC-037.1** — Given a source URL whose path does not name a queued food, when the editor opens the sources screen, then that URL is marked as not a food article and stays on the list.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Console pages meet WCAG 2.1 AA and use the Laboratório escuro tokens. | Keyboard, contrast, and name checks on the real pages |
| NFR-002 | The console binds no public port. | Start refuses a non-loopback address |
| NFR-003 | The name guard rejects a finding, a judgment, or a decision that names a forbidden reference. | Guard test |
| NFR-004 | Gap runs stay inside the lake process budget of two threads and 384 MiB. | Process limits already set by the lake command |
| NFR-005 | Continuous integration uses a local HTTP fixture. It does not open the public web. | CI job |
| NFR-006 | A write on the console asks for confirmation. Identity comes from the local session, never from a client header. A bulk write is one confirmed write of at most 50 findings of one job. | Console test |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Gap | A catalog field with no usable sourced value |
| Finding | One cited candidate for one food, field, source, and preparation, born pending |
| Judgment | The judge's flag on a finding; not a decision, not an approval, and not a rejection |
| Decision | A person's approval or rejection of a finding |
| Evidence | An approved finding the later extractor may read |
| Rank | `table`, `study`, or `community` |
| Lake console | The local screen that coordinates runs, findings, and decisions |
| Deposited lake data | Catalog rows already written to the export, a complete build run, or a release |
| Bronze | The catalog families stored in a complete build run |
| Silver | Resolved facts of a complete build run: identity, field, value, source, span, and state |
| Gold | Working catalog facts of a release |
| Quality report | Gaps, conflicts, and empty sourced fields of a complete build run |
| Opaque source key | A public identifier that is not the host name |
| Added source | A public page or search host kept on the lake source list for a later data search |

Finding fields: finding id, food id, field, cited value, span, opaque source, class, proposed rank, locator hash, catalog food, catalog preparation, source food, source preparation, publication date when the source declares one, relevance, state, judgment.

Gap reasons: `no-source`, `robots`, `login`, `account`, `host-unreadable`, `wrong-preparation`, `wrong-food`.

Relevance: `same-food-same-preparation`, `wrong-food`, `wrong-preparation`, `no-span`, `unreadable`.

States: `pending`, `approved`, `rejected`.

## 9. Health data and privacy

- **Data involved:** catalog food names and glycemic indices. No member record.
- **Who can see it:** the owner and a catalog editor on the Mac console.
- **Retention and deletion:** findings stay in lake run directories. Customer-zone deletion rules of 034 do not apply because this spec never reads that zone.

## 10. Edge cases and errors

- The Mac sleeps mid-run: the incomplete run is quarantine.
- Two sources of the same rank disagree and dates cannot be compared: the judge holds; a person decides.
- A page has a form, a redirect, or a private query: gap, same rule as 034 collection.
- The console starts without the local session secret: it refuses to serve.
- A finding names a forbidden reference: the guard refuses the write.
- Approval is attempted twice: the second write is refused; the first decision stays.
- The export is missing `foods`: the run fails and writes no complete manifest.

## 11. Open questions

None. Owner defaults of 2026-12-27:

- Search more than one source. A new host stays a pending finding.
- The judge does not approve and does not reject. It only flags.
- A person approves or rejects on the console. Rejection needs a reason.
- The console is a rich single-page application with a websocket, served by its own process. No desktop shell.
- The console UI is React. Controls come from the shared shadcn kit.
- The console manages every lake input, output, and data change.
- The console, the crawler, and the judge are separate processes. The console launches detached workers. One process does not stop the other.
- The console never receives a product database credential. Catalog export stays the product command of 034.
- The Lake Manager uses local SQLite for jobs and the console index. The lake store stays immutable files. No Snowflake, no DuckDB, and no Postgres for this manager.
- The Lake Manager talks to the crawler and the other lake workers through gRPC on loopback.
- The console text is Portuguese. There is no generic form and no screen that hides the lake object an action will change.
- The console shows deposited catalog data: export families, bronze, silver, quality, gold, and release seed files. Viewers are read-only. The customer zone stays closed. An empty family says it has no rows.
- This slice does not write the product database.
- Spec 038 is already taken; this work is spec 039.

- The panel is the only place that starts and stops the glycemic-index crawler. One crawler works at a time. A second start is refused while the first is working.
- Stop asks for confirmation, stops that worker, keeps findings already written, and leaves the run incomplete.
- Progress is the current food, foods done, foods queued, pages read, findings written, and gaps recorded.
- The panel hides process ids, directory hashes, and English action codes.
- Each screen opens with one Portuguese sentence: what this screen is, and what the person can do.
- An empty list says it has no rows. A blank table is not shown.
- Rank, flag, relevance, state, and catalog family names are Portuguese.
- A run or a release is named by kind and time. The directory hash is not the only name.
- Approval and rejection of a finding use named Portuguese controls. The rejection reason field is labeled. The local sign-in secret stays the only secret field.
- The panel shows indicators and charts of real lake counts. Charts use the shared Progress control. Start and stop of the crawler are distinct buttons.
- Source search adds a source that passes crawl rules. Data search reads only added sources. A person still decides each finding. There is no blank URL form.
- Every signed-in screen keeps a compact strip of start and stop. Source URLs live on the sources screen. The panel shows each host once with its URL count.
- Long lists page at 50 and say how many of the total are shown.
- A glycemic index outside 0 to 100 cannot be approved.
- A reload restores the session without flashing the secret form.
- Catalog viewers name the record. A seed array is a table.

## 12. Findings and mitigations

| Finding | Mitigation |
| --- | --- |
| 034/FR-005 treats an unaccepted host as a gap, and this spec stores a pending finding from a new host | FR-003: discovery may write a pending finding; the host is not added to the accepted list until the owner accepts it; login, account, and robots stay gaps |
| 034 says the resolver is the only judge of a fact | FR-004 judges a finding. The resolver still judges a fact after approval |
| 034/FR-009 and 023/FR-003 differ on whether a newer source wins | The crawler and the judge do not choose a glycemic winner. A later resolver applies 023 |
| The hosted backoffice cannot read the Mac lake | FR-011: local console only |
| Spec 038 and decision 0061 are already used on other worktrees | This spec is 039. Decision 0065 supersedes 0063 for the console surface |
| A cheap UI could skip Playwright | NFR-001 and the console tasks require a browser test of the real pages |
| A console that runs the crawler in the same request would freeze the UI and couple the two lifetimes | FR-015: the console launches a detached worker and returns at once |
| A console that held the product database credential would break 034 | FR-017: export stays the product command; the console reads the export directory only |
| File scans cannot coordinate jobs, workers, and the live console index across processes | FR-018: local SQLite for the manager only; lake evidence stays in run directories |
| 034/FR-016 refuses a shared writable database as the lake store | The manager database is not the lake store. Evidence, manifests, and releases stay files |
| Starting a worker by process spawn alone leaves no typed contract between manager and crawler | FR-019: manager calls the worker through loopback gRPC |
| A generic jobs form hides which run or export an action will change | FR-020: each action is a named button beside that run, finding, food, or export |
| Decision 0027 keeps product screens in English | The lake console is a local operator exception. Product screens stay English |
| The console can start lake jobs and still hide the catalog rows those jobs wrote | FR-021: viewers list the real export, bronze, silver, quality, gold, and release rows |
| A stakeholder can start a crawl and still cannot stop it or see what the working crawler is doing | FR-022: the panel starts and stops the crawler and shows live progress in Portuguese |
| FR-020 forbade generic forms, and the screens still show hashes, English codes, blank tables, and unlabeled controls | FR-023: every screen names the lake object, says what the person can do, and uses Portuguese a stakeholder can read |
| A stakeholder cannot read the lake state from tables alone | FR-024: the panel and the data screen show indicators and charts of the real counts, and each action is a named button |
| A homemade sidebar and stacked tables make the console look unfinished | FR-025: the console uses the shared operator shell, page header, statistic cards, and panels |
| Crawler control, catalog rows, and quality gaps are hidden behind empty lists | FR-026: every screen shows start and stop, families with rows come first, and quality gaps are listed |
| An opaque source key hides the page a person must judge | FR-027: the local console shows the host and the URL. Public artifacts of the run still omit the host |
| One crawl that both discovers sources and extracts numbers mixes overview pages into findings | FR-028: source search adds sources; data search reads only those sources |
| Source search can add a wiki talk page or a page that does not name the queued food | FR-028: a followed page is added only when its text names a queued food and the path is not site navigation; talk, user, template, and similar wiki paths count as navigation |
| An older incomplete source-search run can hide the progress of the data search that is working | FR-022: the panel shows the newest incomplete crawl or source-search progress |
| A failed search address can mark a food `host-unreadable` after later added pages were read | FR-007: if any added page was read and no finding was written, the gap reason is `no-source` |
| Repeating the same host on every source row hides the origin and fills the panel | FR-029: the host appears once and each URL stays visible under it |
| Hiding URLs behind opening the host would hide the page a person must judge | FR-029: each URL stays visible with no second click |
| Grouping the findings queue would mix separate decisions | FR-029: the finding list and the finding page stay one row per finding |
| Listing every source URL on every screen buries the work of that screen | FR-026 and FR-030: the strip keeps start and stop; URLs stay on the sources screen |
| FR-029 asked every URL to stay visible on the panel, and a live host with dozens of pages hid the indicators | FR-029: the panel keeps the host and the count; the sources screen keeps every URL visible |
| Progress as a stack of sentences hides how far the crawl has gone | FR-030: indicators and a progress bar of done over queued, matching the files already written |
| The strip said data search while source search was the running job | FR-030: the strip names the function that is working |
| Unpaged lists of hundreds of foods and findings cannot be operated | FR-031: page, search, and filter, with the shown count of the total |
| A glycemic index of 138 can be approved as evidence | FR-032: approval of a value outside 0 to 100 is refused |
| Catalog viewers that show only a UUID hide the record a person is reading | FR-034: the record name sits beside the identity; a seed array is a table |
| A reload that flashes the secret form looks like a lost session | FR-035: a restore sentence until the cookie is accepted or refused |
| An English refusal leaks onto a Portuguese console | FR-036: decision refusals are Portuguese |
| Source search can keep a country or a person page | FR-037: the sources screen marks a URL that does not name a queued food and keeps the URL |

## 13. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created from the owner requests of 2026-12-27. Defaults close every choice. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprovado". Status Approved. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the judge does not reject and only flags. FR-004 and AC-004 updated. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the UI and the crawlers are not the same service, and that one must not stop the other. FR-011 and FR-015 updated. | Eduardo Almeida |
| 2026-12-27 | Eduardo asked for a rich UI, a single-page application, and a websocket. FR-016 added. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that everything in the lake must be managed in the UI: input, output, and data manipulation. FR-015 revised. FR-017 added. | Eduardo Almeida |
| 2026-12-27 | Eduardo allowed a database engine for the Lake Manager if needed. FR-018 chooses local SQLite for manager state only. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the console uses React and shadcn so controls are not invented. FR-016 updated. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the Lake Manager talks to components such as the crawler through gRPC. FR-019 added. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the console UI is in Portuguese, without forms and without magic screens. FR-020 added. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that there must be viewers of the data deposited in the lake. FR-021 added. Awaiting owner approval of this amendment. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprovado" for FR-021. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that a stakeholder cannot start and stop crawlers or see the progress of the ones that are working, and that the console is too confusing to operate. FR-022 added. Awaiting owner approval. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that every screen looks like a magic panel, a magic table, a magic form, and magic fields. FR-023 added. Awaiting owner approval. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "construa". FR-022 and FR-023 approved. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the console needs charts, indicators, and clear action buttons. FR-024 added and taken as part of the same build. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the interface looks like a site made in FrontPage in 1990. FR-025 added and taken as part of the same build. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that buttons do not work, crawler control is not visible, lake data is not visible, and data gaps are not visible. FR-026 added and taken as part of the same build. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the screen shows the source. FR-027 added. Awaiting owner approval. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprovado" for the UX plan and FR-027. AC-027.4–10 added. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote that the search crawler must search and add sources, then search data in the added sources. FR-028 added. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprove a spec". FR-028 approved. Status stays Implementing. | Eduardo Almeida |
| 2026-12-27 | Live source search added wiki talk pages. FR-028 navigation rule now names those paths. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo asked to group sources by origin. FR-029 added. | Cursor for Eduardo Almeida |
| 2026-12-27 | Eduardo confirmed the grouping plan. FR-029 approved. Status stays Implementing. | Eduardo Almeida |
| 2026-12-27 | Eduardo asked for a complete enterprise review of every console screen. | Eduardo Almeida |
| 2026-12-27 | Eduardo wrote "aprovado, mitigue tudo, nao me pergunte nada, faca tudo entregue". FR-030 through FR-037 approved. FR-026, FR-027, and FR-029 amended. Status stays Implementing. | Eduardo Almeida |
| 2026-12-27 | Owner reported no new data after source search and data search. FR-033 now lists runs and crawl gaps newest first. | Cursor for Eduardo Almeida |
| 2026-12-28 | Spec 045 removes the browser secret form. FR-023 and FR-035 no longer present Entrar. The environment secret still starts the process. | Cursor for Eduardo Almeida |
| 2026-12-28 | Spec 046: findings list is tabs by job and origin, not a mixed family filter. FR-005, FR-031, FR-032 amended. | Cursor for Eduardo Almeida |
