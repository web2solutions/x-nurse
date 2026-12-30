# Spec 040: Server panel, second version

- **Status:** Implementing (baseline approved 2026-12-27; investigation amendment approved 2026-12-29, XNU-539)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-29
- **Related:** 035-own-server (FR-017), 038-error-management, 039-static-site-and-read-cache, decisions 0062, 0064, 0068, 0069

## 1. Problem

The owner refused the first panel of the server. The screens are walls of text and fields, the numbers cannot be
explored, an error is a count without the requests behind it, the data browser is a reduced copy of the tool that the
owner asked for, and the link that starts the stress test leads nowhere. The panel also blamed an index that already
exists. A problem that it finds stays on a screen until somebody looks.

## 2. Goals

- The owner understands the state of the server at once, and can follow any number down to its cause.
- A problem becomes work for an agent by itself, and is measured again after its correction.
- An attack is recognised and closed, and a visitor is not.
- The panel is fast, and costs the server almost nothing.

## 3. Non-goals

- Changing data of the product. The backoffice does that, with its rules and its audit.
- Watching more than one server.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the server, with password and phone code | To see, understand, and act |
| Agent | A person or program that claims issues | A complete ticket, and a way to check it |

## 5. User scenarios

### Scenario 1: an error in the traffic

1. The owner sees 49 errors and opens them.
2. The panel separates robots, visitors who gave up, and broken links of the product.
3. One request shows its steps, and where the time went.

### Scenario 2: a slow page

1. The page stays slow for five minutes, and a ticket is opened with the measures.
2. An agent corrects it and completes the ticket.
3. The panel measures the new version, and writes the result in the ticket.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The panel receives every measure, answer, result of an action, and log line through one live connection. A page never asks the same thing again and again. | Must |
| FR-002 | The measures of the server and of each service are kept for 90 days, by minute for two days and by hour after that. | Must |
| FR-003 | The charts show the value and the time under the pointer or the keyboard, can be enlarged, cover from 15 minutes to 90 days, compare measures, and mark releases and incidents. | Must |
| FR-004 | Each app and service shows its uptime over 24 hours, 7, 30, and 90 days, a bar for each day, how long it is up, and its last failure. | Must |
| FR-005 | Every process of the server can be found and opened, with its processor, memory, disk, connections, files, restarts, and log. | Must |
| FR-006 | A slow statement shows the cause that its real plan gives, and never a guess. | Must |
| FR-007 | A setting says what it does, its value and use now, and what changes for the visitor, before it is applied. nginx has ready profiles for a normal day, an event, and an attack. | Must |
| FR-008 | The Data screen is the original pg-view, behind the session of the panel. It reads only what a visitor of the product may read. | Must |
| FR-009 | Each request to the public addresses can be found and read, with its origin: address, network, country, program, and the page it came from. Each count of errors opens the requests behind it. | Must |
| FR-010 | The panel tells people, search robots, and attacks apart, and says why. | Must |
| FR-011 | An attacker is closed by the firewall that the server already has, for a longer time each time it returns. The owner can close and open an address by hand. | Must |
| FR-012 | A problem that lasts five minutes, or returns, becomes one issue in Linear, with its evidence, its probable cause, and how to check it. | Must |
| FR-013 | When the issue is completed, the panel measures again. It records the result, or opens the issue again. | Must |
| FR-014 | The CI runs of the server are shown in a centred window of the panel, and can be started from it. The stress test can also start without the CI. | Must |
| FR-015 | The log of each service can be read live and searched, with the lines around a result, and saved. | Must |
| FR-016 | The owner learns that the public site is down without looking for it: on every screen of the panel, and by e-mail. | Must |
| FR-017 | Each source shows when its last valid measurement was taken, its coverage and whether it is current, loading, stale or unavailable. One source may fail without concealing that failure behind an otherwise connected panel. | Must |
| FR-018 | Every logical CPU exposed by the operating system has an identified current measurement and its own kept history, separately from the server average. Physical topology is named only when verified. | Must |
| FR-019 | Classification, closing and reopening have dated events with their reason and result, separately from the present state of an origin. Replaying retained logs never performs retrospective firewall actions. | Must |
| FR-020 | A known country has a locally provided flag and an accessible name. Unknown or temporarily unavailable location is explicit and can recover through bounded local lookups without sending addresses to an outside image service. | Must |
| FR-021 | Current and historical release, load and CI executions can be investigated by identifier, including the available stages, result and logs; missing or expired evidence is explained. | Must |
| FR-022 | A number, problem, request, origin, service, process or execution opens its evidence in a side summary and offers a complete investigation. Its address preserves the entity, filters and period when opened directly, refreshed or revisited. | Must |

### Concurrent integration identifiers

Published FR-016 and AC-016.1–3 describe the site-down notice and retain their
identifiers. The independently approved investigation behavior was also labelled
FR-016/AC-016.1–3 in the unmerged investigation branch. That ambiguous branch
label is recorded as an alias of the newly allocated FR-022/AC-022.1–3 here;
the published notice requirement is not renamed or replaced. FR-017–021 retain
their investigation-branch identifiers. Both approved behaviors are preserved.

### Acceptance criteria

- **AC-001.1** — Given an open page, when ten minutes pass, then it made no other request than its first ones, and its numbers are new.
- **AC-001.2** — Given a connection that drops, when it returns, then the page goes on without a reload and says so meanwhile.
- **AC-001.3** — Given a hidden page, or no page, then the server sends nothing to it.
- **AC-002.1** — Given measures of 90 days, when a period is opened, then its chart appears in at most one second.
- **AC-003.1** — Given a chart, when a part of it is dragged, then that part fills the chart, and one control returns to the whole.
- **AC-003.2** — Given a reader that does not see the chart, then the same numbers are in a table.
- **AC-004.1** — Given a service that was down for six minutes, when the owner looks, then its day, its last failure, and its percentages show it. The count begins when the panel is installed, and the panel says so.
- **AC-005.1** — Given any process, when it is opened, then its environment is not shown, and a secret in its command is hidden.
- **AC-005.2** — Given a service, when its memory is shown, then what its program uses and the files that Linux keeps for it are two numbers, and the panel says what each one is.
- **AC-006.1** — Given a slow statement whose columns already have an index, then the panel does not ask for that index.
- **AC-007.1** — Given a profile, when it is chosen, then the values before and after are shown, and nothing changes before the confirmation.
- **AC-008.1** — Given the Data screen, when a closed table is read or a value is written, then PostgreSQL refuses it.
- **AC-008.2** — Given no session of the panel, when the address of the data tool is opened, then nothing of it answers.
- **AC-008.3** — Given a Data screen that was opened many times, or a pg-view that started again, when it is opened, then its tables and their rows appear.
- **AC-008.4** — Given the list of tables, then each one in it opens, the first one is already open, and no table with the link of a customer is there.
- **AC-009.1** — Given 49 errors in a table, when the number is opened, then the 49 requests are listed and grouped by their cause.
- **AC-010.1** — Given an address that asks for `/.env` and `/wp-login.php`, then it is an attack, with these names as the reason.
- **AC-010.2** — Given a visitor who opens fifty pages of the product, or a search robot whose name and address agree, then it is not an attack.
- **AC-011.1** — Given an attack, when it reaches the limit, then the address cannot connect any more, and the panel shows until when.
- **AC-011.2** — Given the address from which the owner is signed in, then no rule closes it, and closing it by hand is refused.
- **AC-012.1** — Given the same problem for an hour, then there is one issue. Given an eleventh problem in a day, then it joins one issue for the rest.
- **AC-012.2** — Given that Linear does not answer, then the issue waits and is opened later, once.
- **AC-013.1** — Given a completed issue whose problem goes on, then the issue is open again, with the new measures.
- **AC-014.1** — Given a workflow that is not on `main` yet, then the panel says so, and offers the test without the CI.
- **AC-015.1** — Given a line with a password, a token, an e-mail, or the query of an address, then none of them is shown or saved.
- **AC-015.2** — Given the log of the API or of the site, when it has lines of a former version, then a mark separates them from the ones of the version in use, and the owner sees when the version in use wrote nothing.
- **AC-016.1** — Given a public site that does not answer, when any screen of the panel is open, then it says so, since when, and whether a command stopped it.
- **AC-016.2** — Given a public site that is down for five minutes, then the owner receives one e-mail, and another one when it answers again. A shorter stop sends none.
- **AC-016.3** — Given that the e-mail was not taken, then it is tried again until it is, once for each stop.
- **AC-009.2** — Given at least 250 matching requests, equal timestamps and new arrivals, when all pages are visited, then each request of the fixed snapshot appears once and totals use the same filters and period. The interval includes its start and excludes its end.
- **AC-009.3** — Given retained requests older than 30 days or more than one million requests within 180 days, then they remain searchable until their retention expires. Recoverable rotated logs are imported without duplicate rows or operational actions; unavailable coverage is explicit.
- **AC-010.3** — Given a legitimate public asset resolved internally by nginx, then its original redacted request path is classified, rather than its internal filesystem path. Actual probes remain detectable regardless of status, extension or untrusted Referer.
- **AC-003.3** — Given more than 200 points and series with different timestamps, then the accessible table exposes every queried value and timestamp without silent truncation and uses the same period as the chart.
- **AC-022.1** — Given two problems concerning the same screen, when their evidence links are opened, then each opens its own entity and interval rather than an unfiltered screen.
- **AC-022.2** — Given a side summary, when the owner opens the full investigation, refreshes, returns or closes it, then the applicable filters, period, position and focus are preserved. On a phone the summary uses the available screen.
- **AC-022.3** — Given expired, missing or forbidden evidence, then the destination explains that state without silently substituting unrelated records. A blocked origin without an HTTP visit remains inspectable.
- **AC-017.1** — Given a single failed measurement source while the connection stays open, then that source shows the last valid time and stale or unavailable state while the others continue updating. Missing values are not zeros.
- **AC-017.2** — Given an open log followed by a hidden page, then its lines and dedicated follower stop. On return, a cursor resumes without duplicates or an explicitly identified gap.
- **AC-018.1** — Given two logical CPUs exposed by the host, then two identified readings and historical series are available, with a separate correct average and 0–100 percent individual scales.
- **AC-018.2** — Given a restart, counter reset, topology change or more CPUs than the query series limit, then identities and coverage are explicit and no CPU is silently dropped or assigned another CPU's earlier history.
- **AC-019.1** — Given a classified and closed origin that is reopened, then its former reasons and action results remain inspectable as historical events and its current state is shown separately.
- **AC-019.2** — Given an interrupted historical import or schema migration, then resumption does not duplicate requests, lose the recorded checkpoint or execute a firewall operation. Backup and recovery are verified in isolation.
- **AC-020.1** — Given a known country, then its flag and accessible name agree. Given an unknown or failed lookup, then a neutral state appears and a bounded retry can recover without an external address disclosure.
- **AC-021.1** — Given an execution outside the recent list, then its retained stages and result can be opened by identifier. Reconnecting observes an operation's result before allowing a deliberate retry and never automatically repeats an uncertain mutation.

### Amendment: the shared interface kit (XNU-547)

Approved by the owner on 2026-12-29, with the original components and Tailwind.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-023 | The ten screens of the panel use the shared interface kit, made of the original components of the reference template of the owner, with the screens in named groups at the side. The addresses of before still open. Amended by FR-024 to FR-031: the screens themselves change. | Must |

- **AC-023.1** — Given any of the ten screens, when it is opened at 1440 px or 390 px, then its frame, cards, tables, buttons, and fields are the ones of the kit, and the page does not scroll sideways.
- **AC-023.2** — Given the sidebar, then the screens are in the groups Acompanhar, Servidor, and Publicação, each with its icon and its present name, and the present addresses open the same screens.
- **AC-023.3** — Given the browser journeys that exist, when they run on the new screens, then they pass without a weaker assertion.
- **AC-023.4** — Given any screen or open summary, then the browser refuses no style or script, and the policy of the page does not accept `unsafe-inline`.
- **AC-023.5** — Given the page of the panel, then its script and styles together, with gzip, are at most 320 KB for the first screen that opens, whichever it is, and NFR-001 is met. Each screen is a file of its own. (230 KB for the whole page before XNU-551.)
- **AC-023.6** — Given an application that does not import the kit, then its page carries none of it.

Defaults: dark only; neutral surfaces with the blue of X-Nurse; targets of 44 px on touch screens. The owner can reverse them.

### Amendment: the panel as a finished product (XNU-551)

Approved by the owner on 2026-12-29 with the plan of the delivery. FR-030 and FR-031 come from two orders of the same
day: "build with hot reload in the local browser", and "a rich system of deploy, with the jobs that run".

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-024 | Each screen uses one of four layouts (board, list with detail, table, configuration), is divided in tabs that have an address, and fits in 1440 × 900 without scrolling the page. | Must |
| FR-025 | Each main number shows its trend, its limit, and the way to its cause. A drawing shows only what was measured: a part without a measure says so, and the parts add up to the total. | Must |
| FR-026 | Each link opens its evidence, with the item in evidence. An evidence without a place does not compile. | Must |
| FR-027 | Inside an open session, an action asks for no code and no confirmation. What can be undone has "Desfazer". What stops or replaces something waits five seconds, with "Cancelar". Each action is recorded with its time, address, values, and result. | Must |
| FR-028 | Each field shows the value in use, its limits, a suggestion with its reason, its effect, and the real change of the file before it is applied. | Must |
| FR-029 | Long lists filter, sort, and paginate inside their region, and never make the screen longer. | Must |
| FR-030 | A command of the repository opens the panel of the working tree in the local browser, with hot reload, over a laboratory server with the real nginx, PostgreSQL, and systemd. The setup of the server installs none of it. | Should |
| FR-031 | Deploy shows a version from its commit to its use: the checks and the package on GitHub, job by job and step by step while they run, and each part of the release on the server, with the usual time, the expected end, and the log of a job that failed. | Must |
| FR-032 | Each control changes what is on the screen, or is not shown. The period of the header appears only where the numbers follow it, and it wins over the period of a link. A list with its own period has it beside the list. The firewall lists who was blocked, who gave signs, and all that happened, by period, with the history divided by day. A link carries only filters that its screen reads. A long period is counted hour by hour, so the other screens stay live meanwhile. | Must |
| FR-033 | Every list says which filters are on, in words, each with its own way out, and has one that takes off all of them. The filters are in the address, so they stay after a window closes and after the page loads again. A list that the filters left empty says so, with the way back. | Must |

- **AC-024.1** — Given each screen and tab at 1440 × 900, then the page does not scroll. Given 390 px, then nothing scrolls sideways.
- **AC-025.1** — Given requests of known kinds in five minutes, then the drawing of the visits counts each in the part that answered it, and the sum of the parts is the number of lines of nginx. Requests of the panel itself are not counted.
- **AC-025.2** — Given a server with two processors, then both appear in Visão geral and in Servidor. Given 128, then the screen is not longer.
- **AC-025.3** — Given a source that stopped, then only the panels that it feeds are gray, with the time of the last reading.
- **AC-026.1** — Given every kind of evidence, then its link opens the right screen and tab, and the item is in evidence, also after the page is loaded again.
- **AC-026.2** — Given the link of one line of a log, then that line is on the screen, in evidence, among the ones around it, and the log does not move.
- **AC-027.1** — Given an open session, when the owner blocks an address, then nftables has it at once, and "Desfazer" removes it. The address of the owner is refused.
- **AC-027.2** — Given "Parar a API", when the owner cancels within five seconds, then the API never stopped. Without a cancel, it stops, and "Iniciar" starts it again.
- **AC-027.3** — Given up to 100 chosen addresses, then one action blocks or opens them, and the answer names the ones that failed.
- **AC-028.1** — Given a new limit of nginx, then the screen shows the real lines before and after. A value that nginx refuses changes nothing.
- **AC-029.1** — Given 1,000 processes or 100,000 lines of log, then the lists filter and paginate, and the page keeps at most 1,000 lines.
- **AC-031.1** — Given a commit of `main` in the checks, then Deploy shows its jobs and steps, updated while they run, and asks GitHub no more after they end.
- **AC-031.2** — Given a release in progress, then Deploy shows its part in progress, with the pages that the trial made. Given one that failed, then it shows the part that failed and that the former version came back.
- **AC-032.1** — Given blocks of several days, when the owner chooses one hour, one day, 7, 30, or 90 days in Firewall, then the lists and the history have only what is in the period, with the day of each, and "Agora" has who is blocked now.
- **AC-032.2** — Given each tab, then the period of the header is there only if the tab follows it. Given a link that fixed a period, when the owner chooses another, then the list follows the choice.
- **AC-032.3** — Given the numbers of Acessos, then they count the chosen period, and each opens the requests that it counts. Each origin counts once, whatever the length of the period.
- **AC-033.1** — Given a filter or a search in any list, then "Filtrado por" names it with its value. When the owner takes it off, or presses "Limpar tudo", then the list is whole again. Given the page loaded again, then the filter is still on and named.

Mitigations of what FR-027 gives up: a session ends after 30 minutes without use; the address of the owner cannot be
blocked; the live connection accepts only the origin of the panel; the list of actions is closed; and every action is in
"Aconteceu" for 90 days. The entry, the password, the e-mail, and the phone still ask for the code. The recognition of
the face at the entry is another feature (XNU-553).

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The first screen appears in at most one second, and the agent uses less than 3% of a processor with five pages open. | Panel drill on `dev` and `main` (026/FR-013) |
| NFR-002 | Every screen works by keyboard and on a phone, and meets WCAG 2.1 AA. | Browser suite with an accessibility check |
| NFR-003 | The panel answers while the product is down. | Panel drill |
| NFR-004 | A key of another company is kept on the server only, and is never shown. | Test over every message of the panel |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Topic | A group of measures that a screen follows |
| Origin | Where a request came from |
| Attack | An origin whose requests reach the score of the rules in section 10 |
| Problem | A measured state that harms a visitor or the server, with one cause |

## 9. Health data and privacy

- **Data involved:** the addresses of visitors, which are personal data. No health data, no query of an address, no body.
- **Who can see it:** the owner, with password and phone code. An issue in Linear never has an address.
- **Retention and deletion:** requests with their origin for 180 days, the time that Brazilian law asks of who offers an
  application; the owner confirms it with a lawyer. A closed address is forgotten 90 days after its last visit.

## 10. Edge cases and errors

- Many people behind one address, as in a gym: a count of requests alone never makes an attack.
- An IPv6 visitor owns a whole `/64`, so it is judged and closed as one.
- A robot that says it is a search engine and is not: its address does not lead back to that company, so it is judged as any other.
- A broken link of the product makes many answers of not-found: it is a problem of the product, and closes nobody.
- The firewall does not answer: the panel shows it as a problem, and the limits of nginx go on.
- The history file is damaged: it is kept aside and a new one begins.
- An old log records an internally rewritten path: its origin is marked as ambiguous; it does not authorize a bulk release or retrospective blocking.
- Historical request pagination fixes an ingestion snapshot as well as the time range; later arrivals do not move pages already being read.
- Storage pressure is visible and recoverable. A row-count limit does not silently shorten the approved request retention.
- A process identifier is reused: investigation checks the process start identity and reports the former process as expired.
- The source of an incident has expired: the incident remains visible with the actual evidence coverage rather than a generic destination.
- Changes to services, firewall, maintenance, load and release are tested in an isolated laboratory, never by a browser acceptance run against the production host.

## 11. Open questions

None. The Data screen reads only, and tables of accounts, health, and secrets stay closed. The owner can reverse it.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created and approved with the plan of the owner (XNU-500) | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-009 to FR-011: the owner asked for the origin of requests and for malicious access joined to the firewall | Claude Code for Eduardo Almeida |
| 2026-12-28 | FR-016: the site was stopped for 76 minutes, and only an issue in Linear said so. The owner asked for a notice | Claude Code for Eduardo Almeida |
| 2026-12-28 | AC-015.2: errors of a former version looked like errors of now | Claude Code for Eduardo Almeida |
| 2026-12-28 | AC-005.2: the panel showed 655 MB for a site whose program uses 337 MB. The owner asked for two numbers | Claude Code for Eduardo Almeida |
| 2026-12-29 | Owner approved the full ten-screen investigation and reliability amendment, FR-017–022 and added acceptance criteria, prioritising Access and Server (XNU-532–539). | Codex for Eduardo Almeida |
| 2026-12-29 | FR-023 and AC-023.1–6: the original components of the reference template, in a kit that the product can use later, asked by the owner in place of a copy of the look (XNU-547) | Claude Code for Eduardo Almeida |
| 2026-12-29 | FR-024 to FR-031: the owner approved the plan that turns the panel into a finished product, asked for D3 in the drawings, for a truthful drawing of the visits, and for a detailed Deploy (XNU-551). FR-023 and AC-023.5 amended | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-032: the owner found filters and links without effect, and asked that every link, button, and filter works (XNU-560) | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-033: the owner could not tell which filter was on, nor take it off (XNU-560) | Claude Code for Eduardo Almeida |
