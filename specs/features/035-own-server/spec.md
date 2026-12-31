# Spec 035: Own server

- **Status:** Approved
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-26
- **Last updated:** 2026-12-31
- **Related:** 002 (platform backend), 003 (backoffice), 005 (public site), 010 (toolchain), 019 (hosted catalog seed), 026 (verification providers), decisions 0055, 0057 and 0058, XNU-366, XNU-364, XNU-346

> The owner decided on 2026-12-26 that the product leaves its hosting provider and its
> managed database, and runs on a server the owner bought. The owner chose a clean Ubuntu
> 24.04 for it. Lines marked `[PROPOSAL]` are defaults the owner has not confirmed yet.

## 1. Problem

The product is offline. On 2026-12-26 the public site, the customer app, the API, and the
backoffice all answered `402 DEPLOYMENT_DISABLED` from the hosting provider (XNU-364).
The product depends on two outside services that the owner no longer wants to use. The
new server has little memory, no network firewall, and no automatic backup, and it came
with a control panel the product does not need. Its company blocks the usual mail ports on
every server, so the mail transport of decision 0009 cannot work there. The domain has no
mail records, and its present policy sends unsigned mail to quarantine.

## 2. Goals

- The public site, the customer app, the API, and the backoffice answer from the owner's
  server, on the product domain, over HTTPS.
- The database runs on the same server and is not reachable from the internet.
- The product starts with the catalog of the repository and no test account. The owner
  stated on 2026-12-26 that the former database holds no official data and that the data
  the product needs is local.
- A release is verified first, happens only when the owner asks, and can be undone.
- The domain leads to the product, sends signed mail, and receives mail.
- Only necessary traffic reaches the server, and a flood does not stop the product.
- A lost server can be rebuilt from the repository, the secrets, and a backup.

## 3. Non-goals

- New product behavior, a new route or contract, or a change to customer or operator authentication.
- Changing the verification gates. They stay as they are, because there is no other machine.
- More than one product server, automatic scaling, or a separate staging server.
- Copying accounts or health records from the former database or from a local one.
- Mailboxes for users of the product. The server receives the mail of the named addresses of the domain
  (spec 048, decision 0092).
- Hosting other products of the owner on this server.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor and customer | Uses the site and the app | The product answers, and a new account can be created and used |
| Operator | Uses the backoffice | A first operator account, with a second factor |
| Owner | Holds the server and the domain | Approves the new server, the cutover, each release, and the removal of the old server |
| Engineer | Maintains the product | A repeatable setup and a release that reports success or failure |

## 5. User scenarios

### Scenario 1: The move

1. The owner approves a new server with a clean Ubuntu 24.04, because the present one cannot
   be changed to another system family. The present one stays untouched until the end.
2. The new server is set up from the repository and locked down.
3. The database is created empty, and the catalog of the repository is loaded.
4. The product is tested there with its final names, before the domain points to it.
5. The owner approves the cutover, and the domain points to the new server.
6. After the product is proven, the owner approves the removal of the old server.

### Scenario 2: A release

1. The owner asks for a release of a commit on `main` that passed every gate.
2. The database is backed up and migrated, then the new version starts.
3. A failed health check returns the previous version and reports the failure.

### Scenario 3: The server is lost

1. An engineer sets up a new server from the repository.
2. The latest backup is restored, and the product answers again.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The four parts of the product answer from the owner's server over HTTPS on the product domain. | Must |
| FR-002 | The server is set up by a repeatable procedure kept in the repository. | Must |
| FR-003 | Only web traffic, the mail of the domain (048/FR-005), and key-based administration reach the server from the internet. | Must |
| FR-004 | The product uses its own PostgreSQL on this server. A release applies the committed migrations, and loads the committed catalog, the demo data, and one demo account of every user type when they changed. One command of the administrator loads them again (019/FR-013). | Must |
| FR-005 | Each promotion to `main` whose gates passed reaches the server by itself: the server takes the new version, installs only what it lacks, and restarts each service when its open requests have ended. | Must |
| FR-006 | A failed release restores the previous version without manual repair. | Must |
| FR-007 | The database is copied every day to a place outside the server, and the copy can be restored. | Must |
| FR-008 | Scheduled work runs on time and a failed run is visible. | Must |
| FR-009 | Account mail and Google sign-in work from the new server before the cutover. | Must |
| FR-010 | After the cutover, no product code, setting, or pipeline depends on the former providers. | Must |
| FR-011 | The owner learns when the product stops answering, mail stops leaving, or the server runs short of disk or memory. | Must |
| FR-012 | The domain records lead every product address to the product, and nothing else. | Must |
| FR-013 | The domain proves that its mail is genuine, and mail sent to its contact addresses reaches the owner. | Must |
| FR-014 | A flood against the network is stopped before the server, and requests and connections are limited for each visitor. | Must |
| FR-015 | Account mail survives a temporary failure of the outside mail service. | Must |
| FR-016 | The API runs in more than one instance when needed, and a release or the failure of one instance does not stop the product. The public site is files that nginx sends; its program runs only while it makes pages (decision 0089). | Must |
| FR-017 | The owner watches the server and controls its services from a public address, with an account of their own. Spec 040 replaces its screens. | Must |
| FR-018 | Each promotion reaches the server also when the repository is private. The provider that the owner selected, CircleCI or GitHub Actions, builds and signs the package, and the server reads it with a credential that can only read (decision 0088). | Must |

### Acceptance criteria

- **AC-001.1** — Given the server is ready, when a visitor opens the site, the customer
  app, the API health address, and the backoffice, then each answers over HTTPS with a
  valid certificate. The
  addresses are `x-coach.app` for the site and `/app`, `api.x-coach.app` for the API, and
  `office.x-coach.app` for the backoffice.
- **AC-001.2** — Given an address typed with plain HTTP, when it is opened, then it leads
  to the HTTPS address.
- **AC-001.3** — Given a signed-in customer, when the public site is opened, then it
  recognises the session as decision 0030 states.
- **AC-002.1** — Given an empty Ubuntu 24.04, when the procedure runs twice, then the
  product answers after the first run and the second run changes nothing.
- **AC-003.1** — Given the server is ready, when its public ports are tested from outside,
  then only 22, 25, 80, and 443 answer, on IPv4 and on IPv6, and 22 accepts only a known key.
- **AC-003.2** — Given an administrator without the key, when they try a password or the
  root account, then the server refuses.
- **AC-004.1** — Given an empty database, when the catalog is loaded, then every catalog
  table has the same number of rows as a clean local load of the same commit.
- **AC-004.2** — Given the loaded database, when the accounts are counted, then there is
  a demo account of every type (customer, partner, dependent, child, each professional kind,
  affiliate, and each operator role). Their password is made on the server, is not the one of the
  repository, and is shown only to the administrator. No message leaves for a demo address.
- **AC-004.3** — Given a mismatch in either check, when the cutover is requested, then it
  does not happen.
- **AC-005.1** — Given a commit that is not on `main`, or whose gates did not all pass,
  when a release is requested, then it is refused.
- **AC-005.2** — Given a merge into `main`, when its gates pass, then the server uses that
  version without a command, and no open request is cut. When a gate fails, the server and its
  database do not change. A version that failed on the server is not tried again by itself.
- **AC-006.1** — Given a new version that fails its health check, when the release runs,
  then the previous version answers and the release is reported as failed.
- **AC-007.1** — Given a daily backup, when it is restored into an empty database, then a
  known record comes back and the drill is recorded (002/NFR-005).
- **AC-007.2** — Given a backup that failed or is older than 26 hours, when the check runs,
  then the owner is told.
- **AC-008.1** — Given the hourly rate job of 002/FR-012, when two hours pass, then two runs
  are recorded.
- **AC-009.1** — Given the new server, when an account asks for a confirmation message, then
  the message is delivered to an outside inbox.
- **AC-009.2** — Given the new addresses, when a customer signs in with Google, then the
  session opens.
- **AC-010.1** — Given the cutover is done, when the repository is searched, then no runtime
  code, setting, or pipeline names the former providers.
- **AC-011.1** — Given the product stops answering, when five minutes pass, then the owner
  receives a message.
- **AC-012.1** — Given the cutover, when each product address is looked up, then it leads to
  the server, on IPv4 and on IPv6, and no record leads to the former host.
- **AC-013.1** — Given a message from the product, when an outside inbox receives it, then
  SPF, DKIM, and DMARC all pass.
- **AC-013.2** — Given a message to the contact address of the domain, when it is sent from
  outside, then the owner receives it.
- **AC-014.1** — Given one visitor above the limit, when they keep asking, then they receive
  a refusal (429), and another visitor is served as usual.
- **AC-014.2** — Given an address that keeps going over the limit, when it insists, then the
  server stops answering it for ten minutes.
- **AC-014.3** — Given a forged visitor address in a request, when the limits count it, then
  they use the real one.
- **AC-015.1** — Given the outside mail service is down, when an account asks for a message
  and the service returns within four hours, then the message is delivered once.
- **AC-016.1** — Given two instances, when a new version is released under load, then no request
  fails.
- **AC-016.2** — Given two instances, when one is killed, then the other answers and a new one
  starts by itself.
- **AC-016.3** — Given no program of the site running, when an operator publishes a page, then the program starts,
  makes the pages of the change, and ends after two minutes without work. Visitors read files the whole time.
- **AC-016.4** — Given the refactored backend, when the present API tests and browser suites run,
  then they pass without a change to what they expect.
- **AC-016.5** — Given a site whose generation a command stopped, when a version is released or returned to, then
  the API changes without a lost request, the public pages of that version are there, and the generation stays
  stopped until somebody starts it. The public pages are served also while it is stopped. A release makes the pages
  of a changed version before the change; a generation that failed by itself is started.
- **AC-017.1** — Given `painel.x-coach.app`, when a person opens it, then nothing is shown before the
  e-mail, the password, and the code of the phone of the owner. The owner creates the password on the
  screen, by a link that the server makes, that is used once, and that ends in one hour. Later the
  owner changes the e-mail, the password, and the phone on the screen.
- **AC-017.2** — Given five errors from one address, when it tries again, then it is refused for
  fifteen minutes and the other addresses are not. A code is accepted once. A session ends after 30
  minutes without use, after 12 hours, and after any change of the account.
- **AC-017.3** — Given an open session, when the owner restarts the API or the site, then no open request
  is cut. The owner also stops and starts each one, returns to the former version, and pauses the
  automatic release. What leaves visitors without a service, changes the version, or changes nginx waits
  five seconds, with a cancel, and every action is recorded (040/FR-027, decision 0082). The panel asks only for a closed list of actions, and no free text reaches the server but the
  query of AC-017.15.
- **AC-017.4** — Given the panel, when it shows a process, then no secret of its environment is shown,
  and no data of a customer.
- **AC-017.5** — Given that the API is stopped, or that a release is running, when the panel is open, then
  it goes on.
- **AC-017.6** — Given the screen of the releases, when the owner opens it, then it shows the version in
  use, the newest promotion of `main` and what it waits for, the steps of a release, and the last twenty
  releases with their result. The owner can install the newest one at once.
- **AC-017.7** — Given the screen of PostgreSQL, when the owner opens it, then it shows whether it answers,
  its connections, the longest query, blocked sessions, transactions, cache, sizes, the largest tables,
  and the newest backup. It shows no value and no row, and it only reads.
- **AC-017.8** — Given the screen of nginx, when the owner opens it, then it shows its connections, and for
  each public name the requests, errors, limited visitors, times, and the end of the certificate. No
  address of a visitor is shown.
- **AC-017.9** — Given the general settings of nginx and the ones of each public name, when the owner
  changes one, then it must be inside its limits, nginx tests it, and the former settings come back by
  themselves if nginx refuses them or does not answer. A public name can show a maintenance page, but not
  the one of the panel. The next setup of the server keeps what the owner chose.
- **AC-017.10** — Given an open session, when the panel opens, then the first screen shows each app with
  its public address, its state, and its traffic, and each service of the server with its state. An app
  whose address is not served by this server yet says so, and what needs attention comes first.
- **AC-017.11** — Given that the product asked the database for something slow, when the owner opens the
  screen of PostgreSQL, then each slow statement shows what it does, on which tables, how long it takes,
  the likely cause, and what repairs it. A statement is slow at 100 ms on average, at one second once, or
  when it takes a quarter of the time of the database. Its shape is shown and no value of it is. The owner
  can start the measure again after a repair.
- **AC-017.12** — Given any screen of the panel, when the owner opens it, then it says first what needs an
  action and which one, or that nothing does. Each field says what it does for a visitor and what this
  server measured, and a value is suggested only when a measure supports it. Nothing is saved without the
  list of what changes, with the value in use and the new one.
- **AC-017.13** — Given a robot that asks the site for the files of other products, then nginx refuses it
  without the site, and a visitor that only opens pages never meets the narrow limit of the sign-in.
- **AC-017.14** — Given the screen of PostgreSQL, when the owner asks for a copy of the database, then it is made at
  once, encrypted, beside the daily one, and the screen lists the copies with their date and size.
- **AC-017.15** — Given the screen of the data, when the owner opens it, then it lists the tables, and for each one
  its columns, keys, indexes, and rules, and its rows with a search, an order, and pages. The owner also writes a
  query, with a history, favorites, and a draft that stays. Only what a visitor of the product may read is
  shown: a table with data of a person or a secret shows its structure and not a row. Nothing can be written,
  a query ends after five seconds, and what the owner typed is not in the journal.
- **AC-017.16** — Given the job of the stress test, when a person starts it, then the load is born inside the server,
  through nginx and the public names, and the job only sends the order and follows the result. The protections
  refuse no request of the load, and stay the same for everybody else.
- **AC-017.17** — Given an order that GitHub did not sign for this repository, for this workflow on `main`, started by
  a person, or an order that was already used, then the server refuses it and starts nothing.
- **AC-017.18** — Given a running test, then the number of visitors rises in steps, every request only reads, and the
  test stops by itself when the pages become slow or fail. It does not start during a release, a copy that
  the owner asked for, or another test, and a release waits for its end. The owner can stop it in the panel.
- **AC-017.19** — Given the screen of the load, when the owner opens it, then it shows the test that runs and the last
  ten, with the requests, times, failures, processor, and memory of each step, how many visitors at once the
  server holds, and what limits it. The requests of the load are not counted as visitors in the other screens.

**The private repository (FR-018, decision 0088):**

- **AC-018.1** — Given a private repository and a promotion whose gates passed on the selected provider, when the server
  looks for a release, then it installs that commit without a command.
- **AC-018.2** — Given a package without a valid signature of the release key, or signed for another commit,
  when the server receives it, then it refuses it and keeps the version in use.
- **AC-018.3** — Given a branch other than `main`, when its pipeline runs, then it cannot use the signing key
  or the credential that publishes.
- **AC-018.4** — Given the credential of the server, when it is used to write to the repository, then it is
  refused.
- **AC-018.5** — Given a credential that is missing, refused, or expires within 14 days, when the server looks
  for a release, then the product keeps answering and the owner is told.
- **AC-018.6** — Given the credential and the key, when the repository, the logs, the panel, and the process
  list of the server are read, then neither appears (NFR-004).

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The product fits the server. The server has 4 GB of memory, and use stays under 80%. | Load test recorded before the cutover |
| NFR-002 | A release interrupts no request (AC-016.1). A return to the previous version takes at most 30 seconds. If its first try fails, a second one follows, which can pass them (plan 2.8). | Measured during a release |
| NFR-003 | At most 24 hours of data can be lost, and the product returns in at most 4 hours. | Restore drill |
| NFR-004 | No secret, server address, or key is stored in the repository or printed in a log. | Repository check and log review |
| NFR-005 | Security updates of the operating system install by themselves. | Setup check |
| NFR-006 | The API still refuses a database role that bypasses row-level security. | Existing start-up check, run on the server |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Server | The machine the owner bought, where every part of the product runs |
| Release | Putting one verified commit of `main` on the server |
| Cutover | Pointing the product domain to the server |
| Off-server backup | A copy of the database that survives the loss of the server |

## 9. Health data and privacy

- **Data involved:** the accounts, health records, and sealed files created after the cutover.
- **Who can see it:** the roles of specs 001, 002, and 003 do not change. Administration of
  the server is limited to holders of the key. Health fields stay sealed, and their keys
  are kept outside the database and outside its backups.
- **Keys:** the server gets new keys for health fields and operator secrets, because no
  sealed record is brought over. The owner keeps a copy outside the server.
- **Outside services:** no company reads the traffic between the visitor and the server. The
  mail service sees the account address and the message, which never holds
  health data. The backup storage sees only encrypted files.
- **Backups:** encrypted before they leave the server, with a key the server cannot use to
  open them.
- **Retention and deletion:** backups are kept 30 days (002/NFR-005). The owner closes the
  former database after the cutover.

## 10. Edge cases and errors

- **The old server has something useful on it.** It is not touched until the owner confirms
  that there is nothing to keep and approves its removal.
- **A catalog change exists only in a local database.** It is not on the server. It enters
  the committed catalog first, through spec 006.
- **The usual mail ports are blocked.** Mail leaves through another port of the outside mail
  service, which answered from the server on 2026-12-26 (decision 0057).
- **The outside mail service refuses or reaches its limit.** Messages wait up to four hours,
  the owner is told, and the service can be exchanged without a new release.
- **The owner's own network address changes.** It has no effect, because access depends on the
  key of the device and not on its address.
- **A device with access is lost.** Its key is removed from the server, and the others keep
  working.
- **A flood of valid requests from many addresses.** The limits reduce it and do not remove it.
  The owner is told, and a written procedure says what to do.

## 11. Open questions

Each one has a default that applies when the owner approves the spec without changing it.
Decided by the owner on 2026-12-26: the addresses, no Cloudflare for any use, Resend as the
mail service, and 4 GB of memory.

- [PROPOSAL: `contato@`, `postmaster@`, and `abuse@` of the domain are forwarded to an inbox
  the owner chooses, by ImprovMX, which is free for one domain.]
- [PROPOSAL: the off-server backup goes to storage of a company other than the server's, so
  that losing one account does not lose both. Backblaze B2 has 10 GB without cost.]

Decided by the owner on 2026-12-31, when they approved FR-018 (decision 0088):

- The package is signed with an SSH key made for this use (`ssh-keygen -Y sign`). The private part lives
  only where `main` alone can read it: the CircleCI context `x-nurse-release` and the GitHub environment of
  the same name. The administrator puts the public part on the server.
- Later on the same day the owner added: GitHub Actions keeps working, CircleCI is ready and works when the
  owner decides to use it, and the switch is easy. The switch is the variable `CI_PROVIDER` of spec 026.
- The package stays a release of this repository. The server reads it with a fine-grained token of this
  repository with read access to contents only, which the owner creates and puts on the server.
- The GitHub workflow of the package publishes the same signature, so that a server with the public key
  accepts the package of either provider. It attests only while the repository is public.
- FR-018 is not turned on until it is proven that a branch cannot use the context of the key (AC-018.3).
- Until it is proven that GitHub enforces the ruleset of `main` on the private repository, the hooks and the
  agents protect `main` (026, decision 0087).
- The order of a stress test stays as AC-017.17 says. It is an identity of GitHub Actions and does not
  depend on attestations. When GitHub Actions cannot run it, no test starts.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-26 | Created from the owner's decision to leave both providers and to use a clean Ubuntu 24.04 | Claude Code for Eduardo Almeida |
| 2026-12-26 | No data copy: the owner stated that the former database has no official data. Mail ports found blocked. | Claude Code for Eduardo Almeida |
| 2026-12-26 | The owner asked for domain records, simple mail with its records, a minimal firewall, and rules against floods; verification stays as it is. The move uses a new server, because the present one cannot change system family. | Claude Code for Eduardo Almeida |
| 2026-12-26 | The owner chose the addresses, Resend, and 4 GB of memory, and decided against Cloudflare | Claude Code for Eduardo Almeida |
| 2026-12-26 | Administration by key from any network, because the owner's address is not fixed. The owner decided against a private tunnel | Claude Code for Eduardo Almeida |
| 2026-12-26 | Approved by the owner. The defaults of section 11 apply. The new server, the cutover, and the removal of the old server still wait for one yes each | Claude Code for Eduardo Almeida |
| 2026-12-26 | FR-016 (Proposed): nginx, PM2 with Bun in cluster mode, more than one instance, and a backend on Elysia with the classes `Application` and `Server`, as the owner asked. Decision 0059 waits for approval | Claude Code for Eduardo Almeida |
| 2026-12-26 | FR-016 and decision 0059 approved by the owner, with Elysia, one step for each pull request | Claude Code for Eduardo Almeida |
| 2026-12-27 | The owner decided: the first release already has the demo data and an account of every user type (FR-004, AC-004.2), and each green promotion of `main` reaches the server by itself, without cutting connections (FR-005, AC-005.2) | Claude Code for Eduardo Almeida |
| 2026-12-27 | FR-017: a public panel for the processes, from the monitoring screen of the jumentix repository, with the e-mail of the owner as the user. Plan approved by the owner | Claude Code for Eduardo Almeida |
| 2026-12-27 | AC-017.6 to AC-017.10: the owner asked for an overview of every app and service with the public addresses, a screen of the releases, and PostgreSQL and nginx in the panel | Claude Code for Eduardo Almeida |
| 2026-12-27 | AC-017.11 to AC-017.15: the owner asked the panel to explore the database, to make a copy of it, and to find slow queries, and screens, forms, and fields that explain themselves; what the first minutes of the public names showed | Claude Code for Eduardo Almeida |
| 2026-12-27 | AC-017.16 to AC-017.19: the owner asked for an area of stress tests, started by a job of the CI only for it, without a block by the server or by GitHub | Claude Code for Eduardo Almeida |
| 2026-12-28 | AC-016.5: a release started a site that the owner had stopped in the panel, and skipped the trial. The owner asked for the release to keep that choice | Claude Code for Eduardo Almeida |
| 2026-12-29 | AC-017.3: inside an open session an action no longer asks for a new code. It waits five seconds, with a cancel, and is recorded (040/FR-027, decision 0082). A release also records when each of its parts began (040/FR-031) | Claude Code for Eduardo Almeida |
| 2026-12-30 | FR-004: a release loads the seeds only when they changed, and the administrator can load them with one command (019/FR-013, decision 0086, XNU-561) | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-018: releases from a private repository, built and signed on CircleCI. Proposed and approved by the owner on the same day, with the defaults of section 11 (decision 0088, XNU-570) | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-016, AC-016.3, AC-016.5: no program of the public site answers a visitor; it runs only to make pages. Plan approved by the owner (decision 0089, XNU-571) | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-018: the package is built and signed by the selected provider, so that GitHub Actions keeps working and CircleCI is ready (owner, XNU-570) | Claude Code for Eduardo Almeida |
| 2026-12-31 | FR-003 and AC-003.1: port 25 opens for the mail of the domain (048/T-005). Approved by the owner | Claude Code for Eduardo Almeida |
