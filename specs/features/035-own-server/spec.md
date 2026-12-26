# Spec 035: Own server

- **Status:** In Review
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-26
- **Last updated:** 2026-12-26
- **Related:** 002 (platform backend), 003 (backoffice), 005 (public site), 010 (toolchain), 019 (hosted catalog seed), 026 (verification providers), decision 0055, XNU-366, XNU-364, XNU-346

> The owner decided on 2026-12-26 that the product leaves its hosting provider and its
> managed database, and runs on a server the owner bought. The owner chose a clean Ubuntu
> 24.04 for it. Lines marked `[PROPOSAL]` are defaults the owner has not confirmed yet.

## 1. Problem

The product is offline. On 2026-12-26 the public site, the customer app, the API, and the
backoffice all answered `402 DEPLOYMENT_DISABLED` from the hosting provider (XNU-364).
The product depends on two outside services that the owner no longer wants to use. The
new server has little memory, no network firewall, and no automatic backup, and it came
with a control panel the product does not need.

## 2. Goals

- The public site, the customer app, the API, and the backoffice answer from the owner's
  server, on the product domain, over HTTPS.
- The database runs on the same server and is not reachable from the internet.
- Accounts, health records, and the catalog of the present database survive the move.
- A release is verified first, happens only when the owner asks, and can be undone.
- A lost server can be rebuilt from the repository, the secrets, and a backup.

## 3. Non-goals

- New product behavior, or a change to customer or operator authentication.
- More than one server, automatic scaling, or a separate staging server.
- Running a mail server. Account mail keeps the transport of decision 0009.
- Hosting other products of the owner on this server.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor and customer | Uses the site and the app | The product answers, and the account and its records are intact |
| Operator | Uses the backoffice | The same sign-in and second factor as before |
| Owner | Holds the server and the domain | Approves the erase, the data copy, the cutover, and each release |
| Engineer | Maintains the product | A repeatable setup and a release that reports success or failure |

## 5. User scenarios

### Scenario 1: The move

1. The owner confirms that the server holds nothing worth keeping and approves the erase.
2. The server is set up from the repository and locked down.
3. The product runs there under a temporary name, with a catalog and no customer data.
4. The owner approves the data copy. Counts and sealed records are checked.
5. The owner approves the cutover, and the domain points to the new server.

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
| FR-003 | Only web traffic and key-based administration reach the server from the internet. | Must |
| FR-004 | The accounts, health records, and catalog of the present database are copied and checked before the cutover. | Must |
| FR-005 | A release runs only on the owner's request, for a commit of `main` whose gates passed. | Must |
| FR-006 | A failed release restores the previous version without manual repair. | Must |
| FR-007 | The database is copied every day to a place outside the server, and the copy can be restored. | Must |
| FR-008 | Scheduled work runs on time and a failed run is visible. | Must |
| FR-009 | Account mail and Google sign-in work from the new server before the cutover. | Must |
| FR-010 | After the cutover, no product code, setting, or pipeline depends on the former providers. | Must |
| FR-011 | The owner learns when the product stops answering or the server runs short of disk or memory. | Should |

### Acceptance criteria

- **AC-001.1** — Given the server is ready, when a visitor opens the site, the customer
  app, the API health address, and the backoffice, then each answers over HTTPS with a
  valid certificate. [PROPOSAL: `x-coach.app` for the site and `/app`, `api.x-coach.app`
  for the API, and `office.x-coach.app` for the backoffice. The domain already exists.]
- **AC-001.2** — Given an address typed with plain HTTP, when it is opened, then it leads
  to the HTTPS address.
- **AC-001.3** — Given a signed-in customer, when the public site is opened, then it
  recognises the session as decision 0030 states.
- **AC-002.1** — Given an empty Ubuntu 24.04, when the procedure runs twice, then the
  product answers after the first run and the second run changes nothing.
- **AC-003.1** — Given the server is ready, when its public ports are tested from outside,
  then only 22, 80, and 443 answer, on IPv4 and on IPv6.
- **AC-003.2** — Given an administrator without the key, when they try a password or the
  root account, then the server refuses.
- **AC-004.1** — Given the copy is finished, when both databases are compared, then every
  table has the same number of rows.
- **AC-004.2** — Given a copied sealed health field and a copied operator second factor,
  when the product opens them with the present keys, then both open.
- **AC-004.3** — Given a mismatch in either check, when the cutover is requested, then it
  does not happen.
- **AC-005.1** — Given a commit that is not on `main`, or whose gates did not all pass,
  when a release is requested, then it is refused.
- **AC-005.2** — Given a merge into `main`, when nobody asks for a release, then the server
  and its database do not change.
- **AC-006.1** — Given a new version that fails its health check, when the release runs,
  then the previous version answers and the release is reported as failed.
- **AC-007.1** — Given a daily backup, when it is restored into an empty database, then a
  known record comes back and the drill is recorded (002/NFR-005).
- **AC-007.2** — Given a backup that failed or is older than 26 hours, when the check runs,
  then the owner is told.
- **AC-008.1** — Given the hourly rate job of 002/FR-012, when two hours pass, then two runs
  are recorded.
- **AC-009.1** — Given the new server, when an account asks for a confirmation message, then
  the message is delivered.
- **AC-009.2** — Given the new addresses, when a customer signs in with Google, then the
  session opens.
- **AC-010.1** — Given the cutover is done, when the repository is searched, then no runtime
  code, setting, or pipeline names the former providers.
- **AC-011.1** — Given the product stops answering, when five minutes pass, then the owner
  receives a message.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The product fits the server. [PROPOSAL: start with the present 2 GB of memory; move to 4 GB if use stays above 80% in the load test.] | Load test recorded before the cutover |
| NFR-002 | A release interrupts the product for at most 30 seconds. | Measured during a release |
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

- **Data involved:** all customer and operator accounts, health records, and sealed files.
- **Who can see it:** the roles of specs 001, 002, and 003 do not change. Administration of
  the server is limited to holders of the key. Health fields stay sealed, and their keys
  are kept outside the database and outside its backups.
- **In transit:** the copy travels only over an encrypted connection, straight between the
  old database and the server. It never passes through the repository or a pipeline log.
- **Backups:** encrypted before they leave the server.
- **Retention and deletion:** backups are kept 30 days (002/NFR-005). The old database and
  every temporary copy are deleted when the owner confirms that the move is good.
  [PROPOSAL: 14 days after the cutover.]

## 10. Edge cases and errors

- **The server is erased with something useful on it.** The erase needs its own explicit
  approval, after the owner confirms there is nothing to keep.
- **The former database is suspended or out of reach.** The move stops before the cutover.
  An empty product is not put on the domain without the owner's written decision.
- **A customer writes during the copy.** The former product is already offline. If it comes
  back, writes are paused before the final copy.
- **The network blocks outgoing mail ports.** This is tested first. If they are blocked, a
  new decision replaces the transport of decision 0009 before the cutover.
- **Both the server and its network panel are lost.** The backup lives with a different
  access than the server.
- **A migration fails.** The release stops, the previous version keeps answering, and the
  backup taken before the migration is available.
- **The disk fills up.** Old versions, logs, and local backups have fixed limits.
- **There is no way back to the former host.** It answers `402`. The way back is the
  previous version on the server and the last backup, so AC-006.1 and AC-007.1 must pass
  before the cutover.

## 11. Open questions

Each one has a default that applies when the owner approves the spec without changing it.

- [PROPOSAL: the addresses of AC-001.1.]
- [PROPOSAL: the off-server backup goes to object storage of the same company, with a
  separate access, and costs extra. The alternative is another company.]
- [PROPOSAL: the former database is copied whole: accounts, health records, and catalog.]
- [PROPOSAL: the server grows to 4 GB only if NFR-001 asks for it.]
- [PROPOSAL: the former database is deleted 14 days after the cutover.]

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-26 | Created from the owner's decision to leave both providers and to use a clean Ubuntu 24.04 | Claude Code for Eduardo Almeida |
