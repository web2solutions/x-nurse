# Spec 040: Server panel, second version

- **Status:** Implementing (approved by the owner on 2026-12-27)
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-28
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

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The first screen appears in at most one second, and the agent uses less than 3% of a processor with five pages open. | Panel drill |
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
