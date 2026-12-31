# Plan 035: Own server

- **Spec:** [spec.md](spec.md) (must be `Approved`)
- **Status:** Approved
- **Author:** Claude Code for Eduardo Almeida
- **Last updated:** 2026-12-27

> The owner gave the server work to one agent. This plan is complete enough for another agent
> to take over, but only when the owner says so. Nothing here has been executed. Names in
> angle brackets, such as `<server-address>`, are never written in the repository.

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | The owner approved spec 035 on 2026-12-26 |
| II. Spec is source of truth | Pass | Every phase names its requirements |
| III. Testable requirements | Pass | Section 3 |
| IV. Traceability | Pass | `tasks.md` and Linear |
| V. Explicit uncertainty | Pass | Section 10 lists what was not verified |
| VI. Health data is sensitive | Pass | Section 6; the owner accepts decision 0058 |
| VII. Simplicity | Pass | One server, packages of the system, no containers |
| VIII. Decisions are recorded | Pass | 0055, 0057, 0058 |
| IX. Public artifacts stay neutral | Pass | No address, key, or account is written here |

## 2. Approach

> On 2026-12-26 the owner decided that PM2 runs the API and the site with Bun in cluster mode, with
> more than one instance when needed, and that the backend moves to Elysia (XNU-406). Section 2.12
> describes it, and decision 0059 records it. Where it differs from another section, section 2.12
> wins.

```
visitor ──HTTPS──> firewall ──80, 443──> nginx ──> /app and backoffice files
                                           ├─────> API   127.0.0.1:8788
                                           └─────> site  127.0.0.1:3100
owner's address ──22, key──> server
API ──> PostgreSQL 16 (127.0.0.1:5432)
API ──> Postfix queue (127.0.0.1:25) ──2465, TLS──> relay ──> inbox
timers ──> API /v1/jobs/*
daily dump ──encrypted──> storage of another company
```

### 2.1 What was verified on 2026-12-26

| Fact | How |
| --- | --- |
| The present server is x86_64, 2 vCPUs, 1707 MB usable, 1 GB of swap, UTC | Read over SSH |
| Rebuild accepts only the same system family | Company documentation |
| Ports 25, 465, and 587 are blocked on every server of the company | Company documentation, and a test of 465 and 587 to Gmail |
| `smtp.resend.com:2465` answers with a valid certificate and a greeting | Test from the present server |
| Ports 2525 of Mailgun, SendGrid, Postmark, and Brevo, and 2465 of Amazon SES, open | Connection test from the present server |
| The domain uses the name servers of DigitalOcean since that day. Its zone there is empty, so the former records of the site, `www`, and DMARC are gone. No DS | Registry and public lookup |
| The cloud firewall is free and holds 50 rules. Protection on layers 3 and 4 is always on and free; layer 7 is not covered | Company documentation |

### 2.2 What the owner provides

| Item | When | Where it goes |
| --- | --- | --- |
| Approval of spec 035 and decisions 0055 and 0058 (0057 is accepted) | Before phase B | Written in the chat, then in the files |
| Creation of the server, or approval to create it in the panel | Phase A | Company panel |
| Approval of the records of section 2.7, and an ImprovMX account | Phases C, D, and G | Done by the owner, or by the agent with the owner signed in and a yes for each change |
| A Resend account and its key | Phase C | Typed by the owner on the server |
| The inbox that receives contact mail and alerts | Phase C and D | ImprovMX and `/etc/aliases` |
| The Google client, with the final address allowed | Before the cutover | Google console and `/etc/xnurse` |
| An encryption key pair for backups | Phase F | Private part stays with the owner |
| Approval of the cutover, and later of the removal of the old server | Phases G and H | One explicit yes each |

An agent never types a password, a key, or a token, and never prints one. The owner runs the
command that asks for it.

### 2.3 Phase A: new server (XNU-369)

1. Create it in the same region as the present one, with 4 GB of memory and at least 2 vCPUs.
   Show the owner the price in the panel first. Use the plain **Ubuntu 24.04
   (LTS) x64** image, with IPv6 on, the owner's key chosen at creation, monitoring on, and company
   backups off (0055). Name: `xnurse-prod-1`.
2. Attach the cloud firewall of section 2.4 at creation.
3. Record the host key from the panel console, and compare it at the first connection.
4. Do not touch the old server.

**Gate:** `ssh` answers with the key, `lsb_release -rs` prints `24.04`,
and `uname -m` prints `x86_64`.

### 2.4 Phase A: setup and firewall (XNU-370)

Everything lives in `infra/server/` and is applied by `infra/server/setup.sh`, which can run
again without a change. It installs from the Ubuntu archive only: `nginx`, `postgresql-16`,
`postfix`, `nftables`, `unattended-upgrades`, `certbot`, `fail2ban`, `age`, `rclone`, and
`jq`. Bun is downloaded at the version of
`.bun-version` and checked against a checksum kept in the repository, `infra/server/bun.sha256`.

| Command | Run by | Effect |
| --- | --- | --- |
| `setup.sh` | root, or `admin` with sudo | Everything of this section. The new nftables rules return to the former ones after five minutes |
| `setup.sh confirm` | `admin`, in a new SSH session | Keeps the rules. A session older than them is refused, because they accept every open connection |
| `setup.sh close-root` | `admin`, over SSH | Refuses root and every other user |

The key of `admin` is copied once from root, where the server company puts it. The account has no password,
so its sudo asks for none. The limits of nginx, its log format, and the refusal of unknown names are T-015; the
relay is T-010; the roles of the database are T-016. Until then nginx answers no page, and Postfix listens
on the machine only.

**Test.** `infra/server/test/setup-drill.sh` runs the setup in a disposable Ubuntu 24.04 with systemd, from an
SSH client in another container, in about two minutes. It compares every file, package, user, rule, and service
before and after the second run. The author runs it before a pull request. `.github/workflows/server-setup.yml` runs
it on x86_64, by hand, because it takes minutes of a runner. A container shares the memory and the kernel settings of its host, so the swap and the
values of `sysctl` are not covered there: T-005 checks them on the server.

**Cloud firewall, the first barrier.**

| Direction | Port | From or to | Reason |
| --- | --- | --- | --- |
| In | 80/tcp, 443/tcp | Any, IPv4 and IPv6 | Web. 80 only for the certificate check and the redirect |
| In | 22/tcp | Any, IPv4 and IPv6 | Administration, with a known key only |
| In | everything else | refused | All UDP, 25, 5432, 3100, and 8788 included |
| Out | 443/tcp, 80/tcp | Any | Packages, certificate, Google, PTAX, push, backup |
| Out | 2465/tcp | Any | Mail relay (2525 only if the relay is exchanged) |
| Out | 53/tcp and udp, 123/udp | Any | Names and clock |

**nftables, the second barrier.** The same input rules, default `drop`, loopback and established
traffic accepted. It adds, for each IPv4 address or IPv6 `/64`: at most 100 open connections, 50
new connections a second with a burst of 100. Port 22 accepts 6 new connections a
minute for each address. Ping is
limited to 5 a second. New rules are loaded with a five-minute automatic return, so that a mistake
does not close the administration port.

**System.**

- User `admin` with the owner's key and `sudo`. `PermitRootLogin no`,
  `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `AllowUsers admin`. The root
  sign-in closes only after `admin` was tested in a second session.
- `MaxAuthTries 3`, `LoginGraceTime 20`, no forwarding of X11 or of the agent. `fail2ban` closes for a
  day an address with three failures. The panel console is the way in if the owner is closed out.
- Users without a shell: `xnurse-api`, `xnurse-site`, `xnurse-jobs`, `xnurse-backup`.
- Security updates on, automatic restart at 07:00 UTC (04:00 in Brasília) only when needed.
- 2 GB of swap with `vm.swappiness=10`, `net.ipv4.tcp_syncookies=1`, clock in UTC.
- `journald` limited to 500 MB and 30 days. nginx logs rotate daily, 14 files, without query
  strings, because links in messages carry tokens.

**Memory, starting values for 4 GB.** The load test of phase E confirms or changes them.

| Part | Limit |
| --- | --- |
| PostgreSQL | `shared_buffers` 1 GB, `max_connections` 40, `work_mem` 8 MB |
| API | `MemoryMax` 900 MB |
| Site | `MemoryMax` 900 MB |
| nginx, Postfix, system | about 250 MB |

The PostgreSQL package of Ubuntu already sets `OOMScoreAdjust=-900`. It protects the database, so that a leak stops the API or the site, which
systemd starts again.

### 2.5 Phase B: code (XNU-384)

Lands on `dev` through a pull request, with the present verification.

| Change | Files | Why |
| --- | --- | --- |
| No fixed address of the former host. In production a missing address fails the build | `apps/web/vite.config.ts`, `apps/site/src/lib/urls.ts`, `apps/site/src/lib/browser-api.ts`, `apps/site/src/middleware.ts`, `apps/backoffice-web/middleware.js` | They point to hosts that answer 402 |
| nginx forwards `/v1`; the site middleware reads `API_ORIGIN`, and the backoffice one is removed at the end | the same middleware files | One hop less |
| Mail mode `smtp` with `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`; production needs it in place of `GMAIL_*` | `apps/api/src/api-config.ts`, `shared-services.ts`, `packages/adapters/src/gmail-mailer.ts` | 0057. Without it the API does not start |
| `SITE_INTERNAL_URL`, by default `SITE_URL`, for the signed refresh. One address for each instance of the site, separated by commas | `api-config.ts`, `shared-services.ts` | The call stays on the local address and is not public |
| Redirects of `/confirmar-email` and `/profissional/senha` to the app, and a test that every link a message can hold opens a page | `apps/site/next.config.mjs` | Without them, two account messages lead to a missing page. Check that the app has the page of the second link |
| Backup and restore against a server, with a check that works in an empty product | `infra/server/backup.sh`, beside `tools/dev/db-backup.sh` | The present script needs Docker and counts `groups`, which starts empty |
| The setup, nginx, systemd, Postfix, and release files | `infra/server/` | FR-002 |

The former deploy does not work with this code: it has no mail queue, and its backoffice has no
`API_ORIGIN`. It is off (0054) and answers 402, and phase H removes it.

Tests: unit tests of the settings and of the transport; the existing browser suites; a shell
check of `infra/server`; and the setup run twice in a disposable Ubuntu 24.04.

### 2.6 Phase C: mail (XNU-371)

Postfix, in `infra/server/postfix/main.cf`:

```
myhostname = mail.x-coach.app
inet_interfaces = loopback-only
mydestination =
mynetworks = 127.0.0.0/8
relayhost = [smtp.resend.com]:2465
smtp_tls_wrappermode = yes
smtp_tls_security_level = secure
smtp_tls_CAfile = /etc/ssl/certs/ca-certificates.crt
smtp_sasl_auth_enable = yes
smtp_sasl_security_options = noanonymous
smtp_sasl_password_maps = hash:/etc/postfix/sasl_passwd
smtpd_relay_restrictions = permit_mynetworks, reject
minimal_backoff_time = 60s
maximal_backoff_time = 600s
maximal_queue_lifetime = 4h
bounce_queue_lifetime = 4h
```

- The owner writes the key in `/etc/postfix/sasl_passwd` (root, mode `600`) with a command that
  does not show it, and `postmap` builds the table.
- Turn off open and click tracking at Resend. Links in account messages must not be rewritten.
- **Exchange of the relay.** Change `relayhost`, the password table, and, for a service on 2525,
  `smtp_tls_wrappermode = no`. Add its DKIM and return-path records, open its port in the cloud
  firewall, then `postfix reload` and `postqueue -f`. Waiting messages leave by the new service.
- **Alerts.** Every five minutes a timer counts messages older than ten minutes and warns the
  owner outside the mail path (section 2.9).

**Gate:** AC-009.1, AC-013.1, and AC-015.1, the last one by blocking the port for five minutes.

### 2.7 Phase D: domain and floods (XNU-385)

**Order.** The zone is at DigitalOcean, and is empty. Nothing is lost for a visitor: the former
host was already offline. The mail records of Resend come first, because they do not depend on the
server. `api` and `office` are created and tested next. `x-coach.app` and `www` are created only in
phase G, so that nobody reaches an unfinished product.

| Name | Type | Value | Phase |
| --- | --- | --- | --- |
| `api` | A, AAAA | `<server-address>` | D |
| `office` | A, AAAA | `<server-address>` | D |
| `x-coach.app` | A, AAAA | `<server-address>` | G |
| `www` | CNAME | `x-coach.app`. nginx redirects it | G |
| `x-coach.app` | CAA | `0 issue "letsencrypt.org"` | D |
| `x-coach.app` | MX | The two hosts ImprovMX shows | D |
| `x-coach.app` | TXT | The SPF record ImprovMX shows, ending in `~all` | D |
| `rsend` | CNAME | `rsend-sae1.forge.rmta.net`, as Resend showed on 2026-12-26 for São Paulo | C |
| `send` | CNAME | `send.forge.rmta.net`, as above | C |
| `resend._domainkey` | TXT | The DKIM key Resend shows | C |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; adkim=r; aspf=r` | C. With `rua=mailto:dmarc@x-coach.app` after phase D, and `p=reject` after 14 clean days |

- There is one SPF record for each name. The two services do not share one, because Resend uses
  the `send` name.
- The values shown by a panel win over this table.
- Resend suggests `p=none`. The domain had `quarantine` before, and only Resend sends for it, so the
  stricter value is kept.
- ImprovMX sends `contato@`, `postmaster@`, `abuse@`, and `dmarc@` to the owner's inbox.

**Certificate.** `certbot` with the HTTP check, first against the test service, then for `api` and
`office` in this phase, and for `x-coach.app` and `www` in phase G, right after the record changes.
Its timer renews it, and reloads nginx. An alert warns 14 days before the end. TLS 1.2 and 1.3 only.

**Rules against floods.**

| Layer | Rule | Starting value |
| --- | --- | --- |
| Server company | Protection on layers 3 and 4 | Always on |
| Company firewall | Everything except 22, 80, and 443 is refused | Section 2.4 |
| nftables | Open and new connections for one address | 100 open, 50 a second |
| System | SYN cookies, and a larger queue of new connections | `tcp_max_syn_backlog` 4096 |
| nginx | A name that is not ours | Refused before the certificate |
| nginx | Requests to `/v1` for one visitor | 20 a second, burst 60 |
| nginx | Sign-in, sign-up, password, and invitation routes | 30 a minute, burst 10 |
| nginx | Pages of the site | 20 a second, burst 60 |
| nginx | Connections for one visitor | 40 |
| nginx | Slow requests | header 10 s, body 15 s, send 15 s, keep-alive 30 s |
| nginx | Size of a body | 1 MB, and 8 MB for the upload routes the API lists |
| nginx | Connections of the whole server | 1,000 |
| fail2ban | An address refused by the limits 30 times in a minute | Closed for 10 minutes |
| API | Present attempt limits (002/FR-021) | Unchanged |

nginx answers 429 above a limit. An IPv6 visitor is counted by its `/64`. Nothing stands in front of
nginx, so the visitor address is the one of the connection, and it overwrites what was sent:

```
proxy_set_header x-real-ip $remote_addr;
```

The API gets `CLIENT_ADDRESS_HEADER=x-real-ip`. The files of `/app` and of the backoffice are sent
with long cache times, except `index.html` and the service worker.

**During an attack.**

1. Look at the network graph of the panel, the open connections, and the most frequent addresses
   and paths of the nginx log.
2. Few addresses: add them to the closed set of nftables.
3. Many addresses on one path: lower its limit, or close that path for a time.
4. Many addresses everywhere: lower the general limits by half, and close the ranges that have no
   customers.
5. The company stopped the traffic to the address: open a ticket, and wait for the time it states.
   A new address, with the records changed, is the way out if it lasts.
6. If it repeats, the owner decides again whether a service stands in front (0058).

**Gate:** AC-012.1, AC-013.2, AC-014.1, AC-014.2, AC-014.3.

### 2.8 Phase E: database, services, and release (XNU-372, XNU-373)

**Database.** Owner role `xnurse_owner`, used only to migrate: `LOGIN`, `CREATEROLE`, and `BYPASSRLS`, never
a superuser. Without `BYPASSRLS` every sign-up fails, because the functions that run as their owner read
tables that force row-level security (drill of 2026-12-26). API login `xnurse_api`, made by
`db:migrate`. `listen_addresses = 'localhost'`, `scram-sha-256` on the local address.

**Files.**

```
/opt/xnurse/bun/<version>/bun
/opt/xnurse/releases/<commit>/        read-only for the services
/opt/xnurse/current -> releases/<commit>
/etc/xnurse/{api,site,migrate,jobs,backup}.env     root, 600, read by systemd
/var/lib/xnurse/{backups,downloads}
```

**Settings.** Secrets are new, made on the server, and never printed.

| File | Names |
| --- | --- |
| `api.env` | `APP_ENV=production`, `API_HOST=127.0.0.1`, `API_PORT=8788`, `DATABASE_URL`, `ACCESS_TOKEN_SECRET`, `OPERATOR_SECRET_KEY`, `HEALTH_FIELD_KEYS`, `JOB_SECRET`, `SITE_URL`, `SITE_INTERNAL_URL=http://127.0.0.1:3100`, `SITE_REFRESH_SECRET`, `APP_ORIGIN`, `BACKOFFICE_ORIGIN`, `ALLOWED_ORIGINS`, `CLIENT_ADDRESS_HEADER=x-real-ip`, `SMTP_HOST=127.0.0.1`, `SMTP_PORT=25`, `MAIL_FROM`, `SECURITY_MAIL_TO`, `PUBLIC_NAME_GUARD_FILE` |
| `api.env`, optional | `DATABASE_POOL_MAX`, default 5. `GOOGLE_CLIENT_ID` and secret, the three `PUSH_VAPID_*`, `LABEL_READER_*`, `MEAL_READER_KEY`, `MEAL_READER_FREE_*`. A missing one turns that feature off |
| `site.env` | `APP_ENV=production`, `API_ORIGIN=http://127.0.0.1:8788`, `SITE_REFRESH_SECRET` |
| `migrate.env` | `APP_ENV=production`, `MIGRATION_DATABASE_URL`, `DATABASE_URL`. The blocked-name list is `/etc/xnurse/name-guard`, `640` with the group of the API: without it the release stops before the migration |
| Build only, public | `VITE_API_URL=https://api.x-coach.app`, `VITE_SITE_URL=https://x-coach.app`, `VITE_BASE=/app/`, `VITE_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL=https://x-coach.app/app`, `NEXT_PUBLIC_SITE_URL` |

`APP_ORIGIN` is an origin without `/app`, so the site redirects the links of the messages. It does
not redirect `/confirmar-email` and `/profissional/senha` today: phase B adds both.
The site needs `/app` in its own setting, because its links to pages such as `/hoje` have no
redirect. `VITE_PREVIEW_LOGIN` is never set. The owner keeps a copy of `HEALTH_FIELD_KEYS` and
`OPERATOR_SECRET_KEY` outside the server: without them a restored backup cannot be read.

**Commands.** `xnurse-settings` (`settings.sh`) makes the database, its roles, and every secret of the table. It
prints none, and never replaces one that exists. `xnurse-secret` (`secret.sh`) keeps a secret of another company,
which arrives by its input. `xnurse-certificate` (`certificate.sh`) asks for the certificate of a name.

**Demo data (FR-004, AC-004.2).** `DEMO=yes xnurse-settings` puts `DEMO_PASSWORD`, made on the server, in
`migrate.env`. Without it the seed creates no demo account in production, and it refuses the password that this public
repository holds. `xnurse-settings demo-password` shows it to the administrator, and `demo-off` stops the seed from
creating the accounts again. Operators and professionals still enroll a second factor at their first sign-in, so the owner makes that first
sign-in before the cutover. Postfix discards every message to `x-nurse.test`.

**Automatic release (FR-005, AC-005.2).** After a green CI of a push to `main`, `release-package.yml` builds and attests the
package. On the server, `xnurse-update.timer` compares each minute the head of `main` with the version in use
(`update.sh`), and calls `xnurse-release` once the attestation is published. The server keeps no key and opens no port
for it. Nothing is built there, because a build could take the memory of the product (decision 0055): it unpacks the new version, and
installs Bun only when its version changed. PM2 changes one instance at a time, and each one ends after its open
requests. Another version of Bun needs a stop of some seconds, so it waits for 04:00 in Brasília. A version that failed in use, or that
`xnurse-release return` left, is not tried again. A download is tried three times. `xnurse-update off` stops all of it.

**Package.** `.github/workflows/release-package.yml`, started by a green `main` or by hand, replaces
`deploy-vercel.yml` in phase H. It refuses a commit that is not on `main` or without its gates
(`bun run ci:gate`), builds on `ubuntu-24.04` x86_64, because `argon2` is native, and publishes
`xnurse-<commit>.tar.zst` with its SHA-256 and a build attestation. The package has the source,
the production dependencies, the built API, site, app, and backoffice, and
`breached-passwords.sha1.txt`. The repository is public, so the job fails when a secret or an
address is found in it. The gates themselves do not change.

| Part | Work |
| --- | --- |
| `infra/server/release-gate.sh` | Refuses a commit that is not on `main`, or that no provider verified with every gate (AC-005.1) |
| `infra/server/package.sh` | Builds the three web parts, installs the production dependencies, scans the result, and packs it with its checksum |
| `tools/release/src/package-scan.ts` | Refuses a secret, a settings file, a server address, and a package without its built pages |
| `release-package.yml` | Three jobs. Only `publish` can write, and it runs no code of the repository. It signs the attestation and publishes a prerelease named `package-<commit>` |

The workflow runs only from the copy on `main`, and the server accepts only an attestation of that copy (T-018).
The workflow itself is first proven after `dev` reaches `main`, because GitHub starts by hand only what is on the
default branch. Until then the drill of T-037 builds the same package from the working tree, checks it, and
runs the product from it. `VITE_GOOGLE_CLIENT_ID` is a repository variable, set with T-024: without it the app does not
offer the Google sign-in.

**Release.** On the server, `sudo xnurse-release <commit>` (`infra/server/release.sh`, installed by `setup.sh` outside the
releases, so that a package cannot change how it is checked):

1. Take a lock. Refuse with less than 5 GB free.
2. Download the package, its checksum, and its attestation. Compare the checksum. The pinned `gh` accepts only an attestation
   of `release-package.yml`, on `main`, from a machine of GitHub. It needs no token, so the server holds none.
3. Unpack in a new directory. The content, which the attestation covers, must name the commit.
   The former version is the way back, so its directory is never replaced. Install the Bun of the package, with the installed `bun.sh`.
4. Back up the database, with `backup.env`. Without a backup the release stops. Until T-022 gives a key and a storage of the owner, the encrypted copy stays on the server with its key (`RCLONE_TARGET=none`): it covers a failed migration, not the loss of the server. Only a database
   that no migration touched has nothing to copy: a first release that failed leaves its data, so the next one makes a copy.
5. Migrate, then seed when the seeds changed (019/FR-013), with `migrate.env`, as a user that exists only during that job.
6. Steps 1 to 5 of the release in section 2.12.
7. Keep three releases: the one in use, the former one, and the newest of the others.

A failure before the change of version leaves the version in use as it was (exit code 1). One in the middle of the migration can
leave part of it in the database: the command says so, and names the copy of step 4. After it, also when the terminal
closes or the command is interrupted, the former version comes back by itself (exit code 3). Code 4 says that it did not
come back. `sudo xnurse-release return` goes back later, on request. A return gives open requests 8 s when it must stop the
services, so that it ends in 30 s (NFR-002). If its first try fails it tries again, which can pass the 30 s: that is better than
a product that stays down.

The commit of the attestation is the one of `main` when the workflow started, and not the released one, so the command does not
compare it. The file `RELEASE`, inside the attested package, names the released commit, and `release-gate.sh` checked it.

The command takes no checksum as an argument, as this plan said before. A person would copy it from the page that also gives the
package, so it proved nothing. The attestation is the proof, and the server checks it.

**Proven on 2026-12-27** with the real product in a disposable Ubuntu 24.04 (`infra/server/test/release-drill.sh`). The numbers
of each run are in its log, in the pull request:

| Case | Result |
| --- | --- |
| A commit without a package, an altered package, and one that nobody attested | Refused by the download, the checksum, and the real `gh`. Nothing is opened or kept |
| A package that holds another commit | Refused when it is opened, before anything changes |
| A first release that fails, and the next one | Nothing is in use, and the next one does not go on without a copy of the data |
| The first release, from the package to a loaded catalog and answers through nginx | In use |
| A release while 20 visitors send GET and POST | No request fails |
| A version that ends when it starts | The trial refuses it, and no process in use changes |
| A version that works in the trial and fails after it | The former version is back in less than 30 s, exit code 3 |
| The command ended during the migration | Exit code 1, no instance changes, and the message names the copy |
| The command ended in the middle of the change | The former version comes back in less than 30 s |
| A version that needs another Bun, and the return from it with a hung request | Only with `--stop`. The return ends in less than 30 s |
| The former version released again, and stopped by a failure | It is still there, and the return works |

No package has a real attestation before `release-package.yml` runs on `main`. So the drill proves the refusal with the real
`gh`, and uses a stand-in for the packages that it accepts. The same options were checked apart, without a token, with a real
attestation of `cli/cli`: the right workflow and branch pass, and another repository, workflow, branch, or content is refused.

A return does not undo a migration, because migrations are additive (0041). If data is wrong, the
backup of step 4 is restored with the owner's approval.

**First operator.** The owner runs `bun run operator:create` on the server, and the command asks
for the password without showing it.

**Test before the cutover.** The final names are fixed in the build, so the test uses them. An SSH
tunnel reaches a second nginx listener on `127.0.0.1:8443`, and Playwright maps the names to it
with `--host-resolver-rules`. No record changes.

**Load test.** 50 visitors for ten minutes, on pages, the catalog, and sign-in, from the tunnel or
the server. Pass: no error, 95% of answers under one second, and memory under 80%. Otherwise the
limits change, or the owner chooses a larger server. It never leaves the server's own network.

**Gate:** AC-001.*, AC-004.*, AC-005.*, AC-006.1, NFR-001, NFR-002.

### 2.9 Phase F: schedule, backup, and alerts (XNU-374)

| Timer | Call | Interval | Source |
| --- | --- | --- | --- |
| `xnurse-site-refresh` | `/v1/jobs/site-refresh` | 1 minute | 005 plan |
| `xnurse-device-alerts` | `/v1/jobs/device-alerts` | 1 minute | Proposal; a repeated call is safe |
| `xnurse-exchange-rate` | `/v1/jobs/exchange-rate` | 1 hour | 002/FR-012 |
| `xnurse-training-drafts` | `/v1/jobs/training-drafts` | 1 hour | Proposal; a draft lives 24 hours |
| `xnurse-exam-expiry` | `/v1/jobs/exam-proposal-expiry` | 1 day | 001/FR-040 |
| `xnurse-backup` | `backup.sh` | 1 day, 06:00 UTC | 002/NFR-005 |
| `xnurse-watch` | disk, memory, queue, age of the backup, failed timers | 5 minutes | FR-011 |

The secret of the jobs reaches `curl` through a file, never the command line, where other users
could read it.

**Backup.** The role `xnurse_backup` has `LOGIN`, `BYPASSRLS`, and `pg_read_all_data`, and no right to
write: the tables force row-level security, so `pg_dump` refuses the owner role. `pg_dump -Fc`, encrypted with `age` for the owner's public key, sent with `rclone` to a
bucket whose key can write and not delete, and locked for 30 days. Default: Backblaze B2, which
has 10 GB free. The server keeps the last seven encrypted copies, and until T-022 they are the only ones. The database passwords and the
files of `/etc/xnurse` are not in it.

**Drill.** In an empty PostgreSQL 16 outside the server, the owner opens the file with the private
key. The number of migrations and of catalog rows must match, a known record must come back, and a
sealed field must open. The API must start on the restored database, and a sign-up must work: counts
alone do not prove the owners and the roles. Record it in `specs/features/002-platform-backend/restore-drill.md`. Repeat
every three months.

**Alerts.** The monitoring of the server company warns about processor, memory, and disk. A check
from outside opens the site and `/v1/health` every minute. `xnurse-watch` calls a second outside
address every five minutes, and that service warns when the call stops or reports a failure: it
works even when mail does not. Default for the check from outside: the one of the server company, one free and US$ 1 a month for each other.

**Gate:** AC-007.*, AC-008.1, AC-011.1.

### 2.10 Phase G: cutover (XNU-375)

Needs one explicit yes from the owner, after every line is checked:

- [ ] Gates of phases A to F passed on the commit that will be released
- [ ] A restore drill passed, and a forced failed release returned
- [ ] Mail reached two different outside inboxes, not in spam
- [ ] The Google client allows `https://x-coach.app`
- [ ] The certificates of `api` and `office` work and one renewal was tested. `.app` domains open
  only over HTTPS, so the certificate of `x-coach.app` is issued minutes after the record changes
- [ ] The first operator signs in with a second factor

Then create the records of `x-coach.app` and `www`, issue the certificate, run the browser suite against the real addresses
with a test account that is deleted afterwards, and watch for one hour. **Return:** the
former host answers 402, so there is no way back to it. The return is a fix or the previous release.

### 2.11 Phase H: after (XNU-376, XNU-386)

1. Remove `deploy-vercel.yml`, the hosted database job, the `vercel.json` files, the certificate of the former database, `HOSTED_DATABASE_REFRESH`,
   and `VERCEL_DEPLOY`. Amend 019 and 026. The three gates stay.
2. The owner closes the two former accounts and deletes their secrets.
3. After 14 days without a failure, `_dmarc` moves to `p=reject`.
4. With a separate yes, the old server is removed.

### 2.12 Phase B2: Elysia, PM2, and more than one instance (XNU-406)

It comes after phase B and before phase E. Every step is one pull request to `dev`, keeps the present
API tests without a change to what they expect, and can be undone alone. No step leaves two
servers for long: step 3 changes the adapter and removes the former one.

| Step | Change | Proof |
| --- | --- | --- |
| 1 | `Server`, the port: `register`, `start`, `stop`. The present `node:http` code becomes its first adapter. `Application` takes the database, the check of the database role, the server, and the order of closing. `serve.ts` only starts it and passes on the signals | Present tests; a stop during a request finishes the request, and a connection kept open by a client does not hold the process |
| 2 | `Container` is marked `@deprecated` and moves, one area at a time, to the modules and `SharedServices`. Each module returns its own routes, and `Application` injects them in the `Server`. The step ends when `Container` is deleted, with the tests on `Application` | The list of method, path, and handler is the same before and after: compared once, and the result is in the pull request. A route registered twice stops the start |
| 3 | `RequestPipeline`, taken from `ApiServer`, and `ElysiaServer` over `Bun.serve`. The `node:http` adapter is removed | The same requests to both adapters give the same status, headers, and body, before the removal. An architecture test refuses `elysia` outside `ElysiaServer` |
| 4 | The function of the former host is removed: `apps/api/api`, `PreviewServer`, `vercel.json`, and the `preview` mode of mail and second factor | Architecture test that refuses them |
| 5 | The import of guides leaves the start of the API and becomes a step of the release | `e2e/guide-seed/two-starts.spec.ts`: two instances start together and write nothing. An architecture test refuses a seed in the API |
| 6 | The site refresh reaches every instance | AC-016.3 on two real instances: `e2e/site-cache/tagged-cache.spec.ts` |
| 7 | `infra/server/pm2/{api,site}.config.cjs`, the systemd unit of each PM2, and the release | AC-016.1, AC-016.2, and a version that fails when it starts |

**Classes.**

| Class | Work | Layer |
| --- | --- | --- |
| `Application` | Life of the backend: settings, database, modules, server, and closing. Injects the handlers of the modules in the `Server` | `apps/api`, composition |
| `Server` | Port of the web server. Receives routes and knows no controller | `apps/api` |
| `ElysiaServer` | Its adapter, the only file that imports Elysia | `apps/api` |
| `HttpHandler` | Function of one route, `(ApiRequest) => Promise<ApiResponse>`: calls the controller and knows no framework. It is the present `Handler` type | `apps/api` |
| `RequestPipeline` | Ordered checks before and after a route | `apps/api` |
| `Router` | Routes with their methods: match, and the path a log may show. It keeps its name, because every module uses it | `apps/api` |
| `SharedServices` | The adapters that more than one area uses, made once: database, clock, ids, mail, health vault, limits, and sessions | `apps/api`, composition |
| `<Area>Module` | Receives `SharedServices`. Builds the stores, use cases, and controllers of one area, and returns its routes | `apps/api`, composition |

Elysia receives one route for everything and gives it to the pipeline. The order of the matches,
the answers 404 and 405, and the hiding of tokens in the log are rules of 002 that its router does not
have. `ElysiaServer` calls `Bun.serve` itself: `listen` of Elysia shares a port in use without a word. Points that needed a test against the former server: a body over the limit, in one piece or in
parts, a body that is not JSON, two `Set-Cookie` headers, a file download, `OPTIONS`, `HEAD`, a path with
`//` or a broken escape, the client address from the socket, and a client that leaves early.

**Comparison of step 3, 2026-12-26.** 100 raw requests went to both adapters. 85 answers and log lines were
equal: status, headers, and body, without the transport headers (`Date`, `Content-Length`,
`Transfer-Encoding`, `Keep-Alive`). The other 15:

| Request | Before | Now |
| --- | --- | --- |
| Two `Authorization` headers | The first one counts | Joined, so neither is a valid credential |
| `GET` with a body | The body reaches the handler | It is ignored. No client sends one |
| A handler body that is not JSON | The connection is cut | 500 with the usual error body, and a log line |
| A handler header with a refused character | 500 with the reason `OK` | 500 with the right reason |
| `CONNECT` | Connection cut | 404 or 405 |
| A path with bytes that are not ASCII | 400 | Encoded, then matched |
| A path with a space | 400 | 505 |
| A method in lower case | 400 | Connection cut |
| `Connection: close`, and HTTP/1.0 | The answer repeats `Connection: close` | Closed without the header |
| `Set-Cookie` sent by a client | Dropped | Passed on; no handler reads it |
| `Expect: 100-continue`, and two requests in one packet | Equal | Equal, with another case in the header names |

**Stop of step 3.** A POST of 35 s ended with 201 during a stop, and every connection that the process had
accepted was answered. A connection that waits in the queue of the system when the port closes is
lost: 4 of 20 opened 2 ms before `SIGTERM` on an idle machine, and all 20 on a busy one. nginx repeats only
`GET` and `HEAD`, so T-037 must measure a `POST` at that moment and take the instance out before it stops.

**Step 5, 2026-12-26.** Two instances started together on a database with the guides, on a busy machine.

| | Before | Now |
| --- | --- | --- |
| Time until both answer | 6 to 10 s | 0.7 to 2.4 s |
| Rows inserted, updated, deleted | 812, 4734, 812 | 0, 0, 0 |

With 100 reads of the public product list at once in each instance, 8 connections per instance answered 87 and 84 of
100 (the others waited 60 s for a connection and got 500), and 5 answered all. The list is a heavy read, and more
connections only compete for the processor. So the default stays 5, the number in use until now.

**Step 6.** The API sends the call to all instances at the same time, each with a limit of 10 s. One that fails does
not keep the change from the others. The publication then reads as pending, and the retry calls all of them again,
which changes nothing where it already worked. The release must list in `SITE_INTERNAL_URL` every instance that
it starts: one that is missing shows the former page for up to 60 s, and T-037 checks the list.

**Step 4 and the former deploy.** `deploy-vercel.yml` stays until phase H, off, and refuses before it
publishes: the web hosts alone would meet an older API.

**What lives in one process today.**

| State | With more than one instance |
| --- | --- |
| Attempt limits, alert limits, refresh queue | In the database: correct |
| Import of guides at the start | Gone since step 5: `bun run seed` does it, and a release runs it when the seeds changed (decision 0086) |
| Database connections | Setting `DATABASE_POOL_MAX`, 5 by default. At most 4 instances run during a reload: 20 of 40. The API refuses more than 8 (32 of 40), and T-020 chooses the number on the server |
| Page cache of the site, and its marks of what changed | In each process. Since step 6 the API calls each instance |
| Request log in a file | Lines of one write each. Production writes to the output, and PM2 keeps it |

**Site.** In cluster mode a call reaches one instance, chosen by the system. So each site instance has its
own port (`increment_var` of PM2), nginx lists them, and `SITE_INTERNAL_URL` accepts a list. The API
calls each one, and the publication is confirmed only when all answer 204. A failure stays in the present
queue. The product starts with one site instance and two of the API.

**Processes.**

- Users `xnurse-api` and `xnurse-site`, each with its own PM2. `/etc/xnurse/api.env` belongs to root and
  the group of the API, with mode `640`. Each instance reads it when it starts (`process.loadEnvFile`), so PM2 does not hold a
  secret. The flags of Bun do not reach an instance in cluster mode.
- `exec_mode: 'cluster'`, `wait_ready`, `listen_timeout` 30 s, `kill_timeout` 50 s,
  `max_memory_restart` 400 MB for the API and 700 MB for the site, and a growing wait between restarts.
- Time limits, from the inside out: a meal photo takes at most 35 s (15 s and 20 s, in sequence), a stop
  cuts what is still open after 45 s, PM2 kills after 50 s, systemd after 60 s, and nginx waits 60 s
  for an answer. A test holds the first three. A stop ends when its last request ends, so only a hung
  request reaches the limit. A scheduled job that is cut runs again at its next time. T-037 measures a
  release and a return with a request of 35 s and with a hung one, for NFR-002.
- The version of PM2 is fixed in the repository. Its web agent stays off, and no port is opened.
- `systemd` starts `pm2 start` with the file of the repository. `pm2 save` is not used.
- The logs of PM2 go to `journald`, with the limits of section 2.4.

**nginx.** One `upstream` for the API and one for the site, with `proxy_next_upstream error timeout` for
`GET` and `HEAD` only, `max_fails=2`, and `fail_timeout=5s`. In cluster mode the API has one port.

**Release, in place of steps 6 to 8 of section 2.8.**

1. Start the new version on a spare port, with its own PM2 name, and wait for its health.
2. Move `current` and run `pm2 reload`. PM2 changes one instance at a time.
3. Read the state of each instance, its version, and its health through nginx. The word of PM2 is not
   accepted: it reports success for a version that fails when it starts.
4. On any failure, move `current` back, reload, check again, and exit with an error.
5. Remove the spare process.

`infra/server/instances.sh` has these steps: `try <release>` is step 1 and 5, `reload` the second half of step
2, and `check` step 3. `xnurse-release` joins them with the package, the database, and the return (T-018).

**A stopped site (AC-016.5).** systemd calls a service that a command stopped `inactive`, and one that failed
`failed`. A release and a return leave out an `inactive` site: they reload and check only the API. The new site is
still tried, by a PM2 of its own in the unit `xnurse-site-trial`, which has the limits of `xnurse-site.service`.
So nginx has every public page of the new version, and the site stays stopped. When there is no trial, because the API
is stopped too or the version needs another Bun, `instances.sh pages` makes them right after the change. A site that somebody
starts during its trial ends the trial, and the release changes nothing.

**Step 7, 2026-12-27.** Measured with the real API, site, and PostgreSQL, in a disposable Ubuntu 24.04
(`infra/server/test/instances-drill.sh`).

| Case | Result |
| --- | --- |
| A release while 20 visitors send GET and POST through nginx, for 60 s | 415,295 answered, none failed |
| A POST of 35 s that started before the release | Answered by the former instance |
| A request that never ends | Cut after the limit of 45 s. The new version already answers during the wait |
| One of the two API instances killed | The other answers, and a new one starts by itself |
| A version that ends when it starts, and one that never answers | `try` refuses both, and the instances in use do not change |
| The broken version reloaded on purpose, then the return | PM2 reports success, `check` fails, and the former version is back in 7 to 12 s |
| `systemctl stop` with an open request | The request is answered |
| Memory, without visitors | 211 MB for the API with PM2, 102 MB for the site with PM2 |

What the tests decided:

- **No lost POST.** Six reloads lost 44 of 451,773 requests on new connections, the ones that waited in the queue of
  an instance when it closed its port. `net.ipv4.tcp_migrate_req = 1` hands them to the other instances of the
  port: 0 of 462,266. `setup.sh` sets it, so no instance needs to leave nginx before it stops.
- **The port is shared on purpose.** The instances of the API open the same port with `API_SHARED_PORT=on`, which only PM2
  sets. Without it a second API on the port is an error, as before.
- **PM2 keeps the script path of the first start.** Its files name `/opt/xnurse/current`, and never a release.
- **`systemctl stop` calls `pm2 kill`.** A signal to PM2 cuts the open requests.
- **PM2 lives in `/opt/xnurse/pm2`**, installed by `setup.sh` from its own lockfile, because it reads its files while it
  runs and a release is removed after three others.
- **A new version of Bun needs a stop.** PM2 starts the instances with the Bun it runs with. `try` refuses such a
  release. `xnurse-release <commit> --stop` stops the two services, changes the Bun and the version together, and starts
  them. Without `--stop` it refuses, so the administrator chooses an hour with few visitors. The return works the same way.
- **No command calls PM2 before its service listens.** A command of PM2 that finds none starts another one outside
  `systemd`, and both stop answering. `instances.sh` looks for the socket of the service first.
- **The site says that it is ready only after it answers by itself.** The former instance listens on the same port
  during a reload, so an answer from the port proves nothing. The drill reloads a site that takes 4 s to start.
- **The version is not in the health answer,** which is public. `check` reads the directory that each process has open.

**Memory for 4 GB.** Two API instances of 400 MB, one site instance of 700 MB, two PM2 of about 60 MB,
PostgreSQL with 1 GB, and 250 MB for the system: about 2.9 GB. A second site instance passes 80%
and needs a larger server. The load test of phase E measures it.

### 2.13 The panel (XNU-485)

`infra/server/panel/` has two programs, which `setup.sh` builds with Bun and runs under systemd, outside PM2 and outside
the releases (decision 0062).

| Part | Work |
| --- | --- |
| `xnurse-panel` | Its own user, without rights, on `127.0.0.1:8090` behind nginx. Account, session, pages, and the live stream |
| `xnurse-panel-agent` | Root. Answers only on a local socket that only the panel opens. Reads the two PM2 by their sockets, and runs the closed list of `actions.ts`, one at a time, each in a systemd unit of its own |
| `xnurse-panel-link EMAIL` | Makes the link of the first access. It also replaces a lost password or phone |

A restart is `instances.sh reload`, and never the restart of PM2, which cuts connections. A stop and a start use systemd.
A service that was stopped starts again with the next release or restart of the server, and the screen says so. One reading
each two seconds serves every open page. Without an open page there is none.

The account is in `/var/lib/xnurse-panel`, which only the panel reads: the e-mail, the Argon2 hash, and the key of the
codes. The panel stays outside the database of the product, so that it works without it.

| Screen | Where it reads | What it changes |
| --- | --- | --- |
| Visão geral | What the other screens read, the timers, and the queue of the mail | Nothing |
| Servidor | `/proc`, the two PM2, systemd | Restart, stop, and start of the API and of the site |
| Deploy | `update.json` (the last look at `main`), `releases.jsonl` (the last hundred results), the journal of `xnurse-release` | Install now, return, pause |
| PostgreSQL | The statistics views, each 10 s, as `postgres` by the local socket, in a read-only transaction with a limit of 2 s | Starts the count of the statements again |
| Dados | The names as `postgres`; the rows and the queries as `xnurse-viewer`, a member of `app_public`, by the local socket, through a cursor in a read-only transaction with a limit of 5 s | Nothing |
| Carga | The steps of the test that runs, and the last ten in `/var/lib/xnurse-load` | Stops the test |
| nginx | `stub_status` on the local listener, `xnurse.log`, the certificates | The values of `panel/nginx-settings.ts` |

The values that the owner chose for nginx stay in `/etc/xnurse/nginx.json`. `setup.sh` and the panel make the files of
nginx in the same way: the ones of `infra/server/files/nginx`, with these values in place of the present ones. Each value
is a number with limits, or a yes or no. There is no field for text: nginx starts as root, and a free line could read any
file or close the panel itself. nginx is never stopped from the panel, because the panel is behind it.

Slow statements come from `pg_stat_statements`, which keeps one line for each shape, with `$1` in place of a value. The
extension is in the database `postgres`, so the copies and the migrations of the product do not know it. Commands that
manage the database are not counted, because one can hold a password. The agent also takes out any text or number that is
left (`queries.ts`). `advice.ts` turns the measures into the cause, the repair, and the suggested values. It suggests a
higher limit only when few visitors were refused among many accepted: a robot is refused most of the time.

The stress test (decision 0065) has four parts:

| Part | Work |
| --- | --- |
| `.github/workflows/stress.yml` and `infra/server/stress.sh` | Started by a person. Asks GitHub for the signed identity, sends the order to `https://painel.x-coach.app/carga`, asks for the state each ten seconds, and writes the steps in the summary of the job |
| `panel/order.ts` | Checks the identity against the public keys of GitHub. `xnurse-github-keys.service` brings the keys, at most once a minute, only when an order names a key that is not here: the agent itself has no network |
| `panel/load-generator.ts` | The load, in the unit `xnurse-load`: a user without rights, a lower priority, and no network but the local one. Each step has twice the visitors of the one before, from 5 to the number of the order. A visitor asks for the next page when the last one arrived |
| `panel/load.ts` | Starts the unit with the lock of the releases, reads its state, and keeps the results |

A step ends the test when, for three readings of two seconds in a row, the slowest twentieth of the answers takes more
than three seconds, or more than one in twenty fails.

`infra/server/test/panel-drill.sh` drives the real panel with a browser, behind the real nginx and PM2, with a stand-in for
the product. `instances-drill.sh` covers the same reload with the real one.

### 2.14 Releases from a private repository (XNU-570, decision 0088)

**Build and publish, CircleCI.** Two jobs of `.circleci/pipeline.yml`, only on `main`, after `checks`,
`e2e`, and `zap-baseline`. `release-build` runs `infra/server/package.sh` with the build values of
`release-package.yml` and has no context, because it runs code of the repository and of its dependencies. It
refuses to build without `VITE_GOOGLE_CLIENT_ID`, a public value of the project settings. `release-publish`
has the context `x-nurse-release` and installs no dependency. It runs `.circleci/release-publish.sh`: the
check of the checksum, `infra/server/release-gate.sh`, the signature with `ssh-keygen -Y sign -n
xnurse-package`, and the release `package-<commit>` with the package, its checksum, and `<package>.sig`. The
release is a draft until its three files are there, so the server never sees a part of it, and a draft that
a stopped run left for the same commit is removed first. Both jobs take the commit and the branch from
`CIRCLE_SHA1` and `CIRCLE_BRANCH`, so that a variable of the project settings cannot name another commit.
`release-publish` still downloads Bun, for the gate, with the key in its environment: the download is checked
against its sha256. It does not take the Bun of `release-build`, which ran code of dependencies. The context holds
`XNU_RELEASE_SIGNING_KEY` and `XNU_RELEASE_TOKEN` (contents: write; commit statuses and actions: read), and is
limited by `pipeline.git.branch == "main" and not job.ssh.enabled`.

Both jobs stay off until T-044 proved the limit of the context: a job that names a missing context fails,
and that would stop `main`. The owner then sets the CircleCI project variable `XNU_RELEASE_PACKAGE` to `on`,
which `continue.sh` passes as the pipeline parameter `release-package`. No pull request is needed.

**Build and publish, GitHub Actions.** `release-package.yml` stays. Its `publish` job runs in the environment
`x-nurse-release` and signs with the secret `XNU_RELEASE_SIGNING_KEY` with the same namespace. It attests
only while the repository is public. A private repository without the key publishes nothing.

**The switch.** Prepare each provider once: the context and the two project variables on CircleCI, the
environment limited to `main` with the secret on GitHub. After that, `CI_PROVIDER` (`actions` or `circleci`)
is the only change, for the gates and for the package.

**Credential of the server.** `xnurse-settings github-token` reads the token from standard input and keeps it
in `/etc/xnurse/github.curl`, a `curl` config of mode 600, root. `update.sh` and `release.sh` give it to `git` and `curl` through
a file or the environment, never as an argument, so that the process list does not show it. A private
repository is read through `api.github.com`: the release by its tag, then each asset.

**Check.** `xnurse-settings release-key` puts the public key in `/etc/xnurse/release.signers`. `release.sh`
runs `ssh-keygen -Y verify -I xnurse-release -n xnurse-package` before it opens the package. The package already names its commit, and the script compares it. While both signatures exist, a
server with a signers file accepts only the SSH one.

**Warnings.** `update.sh` records `unreachable` for a token that is missing or refused. The date of the end of
the token comes from the header `GitHub-Authentication-Token-Expiration` of an answer
([changelog](https://github.blog/changelog/2021-07-26-expiration-options-for-personal-access-tokens/)). It is
not confirmed that a fine-grained token gets it, so T-049 checks it with the real token. Without the header,
the administrator gives the date with `xnurse-settings github-token`, and it stays beside the token. The panel
and the alert of FR-011 tell the owner 14 days before. The key of the panel is a separate one, and it also
needs read access to the private repository.

**Order of the change.** Merge the server scripts, run `setup.sh` from a copy of the commit, put the public key
and the token, then publish the first signed package. Until the last step, the product keeps the version in
use.

| Risk | Mitigation |
| --- | --- |
| A branch reaches the signing key | T-044 proves the limit of the context before the key is put in it |
| The token shows in the process list or a log | Read from a file of root; a test looks at the arguments and the output |
| The new script refuses a good package and releases stop | `xnurse-release return` and the former script from the setup copy; the release drill signs with a test key |
| CircleCI has no credits | No package is published, and the version in use stays |

### 2.15 The site runs only to make pages (XNU-571, decision 0089)

This replaces what 2.12 says about PM2, ports, and trials of the site. The API does not change.

**Services.** `xnurse-site.socket` listens on `127.0.0.1:3100`. It starts `xnurse-site-proxy.service`
(`systemd-socket-proxyd 127.0.0.1:3101`, `BindsTo=` and `After=` the site) and with it `xnurse-site.service`: the
launcher `infra/server/pm2/site.cjs` run by Bun without PM2, on 3101. The path of the launcher stays, so that the
unit also starts a former release. `ExecStartPost` waits until the port answers. The launcher ends the process with
code 0 when no request is open, none came for two minutes, and `StaticPages.busy()` is false. `Restart=on-failure`. The unit gives the wait in `SITE_IDLE_EXIT_SECONDS`;
without it the launcher stays up, as under PM2. The requests of the generator itself do not count.

**Catch-up.** A state made on trial or copied from the former version has `lastFullAt = null`. The first start of
the program in use then reads the list and makes only the lists, the pages whose content version differs, and every
page when header or footer differ; pages that are gone leave. It covers a publication made during a release. A state
with a run that did not end is not complete, and all pages are made. The release wakes the program after the change.

**Release.** `package.sh` writes `PAGES_FINGERPRINT`: a hash of `apps/site`, `apps/api`, `packages`, `bun.lock`, the
migrations, and the seeds. It is also the build id of Next, so equal sources give equal asset names. When the
fingerprint equals the one in use, and no migration and no seed ran, the release copies pages and state with
`cp -al` and sets `lastFullAt` to null; the store replaces files by rename, so the former pages stay as they are.
Otherwise a temporary unit (`xnurse-site-trial`, the limits of `xnurse-site.service`, port 4100) makes all pages with
the API on trial, `wait_pages` checks them, and the unit ends. A failure changes nothing in use.
Kept pages also need a run that ended and every script they name in the new package; otherwise all are made. The
fingerprint covers all files but the app, the backoffice, and `infra`, and the `NEXT_PUBLIC_` settings. `instances reload
site` restarts the service, which starts the version in use; `check site` asks that it answers through the socket.

**Stopped** means that the socket and the service are inactive. `release.sh` reads the socket. The panel reads the
state of the socket and never asks port 3100, which would start the program.

**nginx.** No location passes to the site. Comparisons: any pair gets `/pages/{xx}/{section}/compare.html`. Private
links: `/p/protocolo/{token}` and `/p/agenda/{token}` answer 302 to `/app/…`, without a log, with `noindex` and
`no-referrer`. `/convite/{code}` answers 307 to `/app/criar-conta?ref={code}`. The redirects of `next.config.mjs`
and the addresses without a language are maps; a test compares them with `SiteLocale`. A Portuguese word after
`/en` or `/pt` answers 308 to the English address. Redirects are built from the address as sent, never decoded. The
logs hide the token of `/app/p/…` and of the two public share routes of the API. `/v1/` goes to the API with
the limits of `api.x-coach.app`. Not found: `404.html` of the language, by `error_page`. A script of a former release
that is not there is 404. The 8081 listener sends `robots.txt` from the pages of the version in use.

**Transition.** `setup.sh` of this version installs the units, stops the former PM2 site, and enables the socket;
the release that follows has the comparison and not-found files that nginx expects. A return to a version from before
this one needs the `setup.sh` of that version.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | 2.5, 2.8, 2.10 | Playwright on the server, by tunnel and then by the real names |
| FR-002 | `infra/server/setup.sh` | Two runs in a disposable Ubuntu 24.04 |
| FR-003 | 2.4 | Port test from outside, IPv4 and IPv6; password, root, and an unknown key refused |
| FR-004 | 2.8 | Row counts against a clean local load |
| FR-005, FR-006 | `release-package.yml`, `xnurse-release` | Refused commit; a package with a broken health check |
| FR-007 | 2.9 | Restore drill; an old backup raises the alert |
| FR-008 | 2.9 | Rows of the job record after two hours |
| FR-009, FR-013, FR-015 | 2.6, 2.7 | Outside inboxes and their headers; five minutes with the port blocked |
| FR-010 | 2.11 | Architecture test that refuses the former names |
| FR-011 | 2.9 | Stop the API, and measure the time to the message |
| FR-012 | 2.7 | Public lookups |
| FR-016 | 2.12 | The same requests to both servers; reload and forced stop under load; a published page on two instances |
| FR-014 | 2.4, 2.7 | Burst from one address beside a second one; a direct call; a forged header |
| FR-018 | 2.14 | Release drill with a test key: a good, a changed, and an unsigned package; a branch run that cannot read the context; a write refused with the token of the server |

## 4. Data model

No change. The database starts from the committed migrations and catalog.

## 5. Interfaces and contracts

- New API settings: `SMTP_HOST`, `SMTP_PORT`, `SECURITY_MAIL_TO`, `SITE_INTERNAL_URL`. Removed: `GMAIL_USER`,
  `GMAIL_APP_PASSWORD`.
- Commands on the server: `setup.sh`, `xnurse-release <commit> [--stop]`, `xnurse-release return [--stop]`,
  `backup.sh backup`, `backup.sh restore <file> <database>`.
- No product route changes. `/internal/*` stops answering from outside.

## 6. Security and privacy

- Three barriers before the API: the company's protection and firewall, nftables, and nginx.
- Services have no shell, cannot write their own code, and see only their own secrets.
- Health fields stay sealed in the database, in the dumps, and in the backups. No
  other company reads the traffic between the visitor and the server.
- Logs hold method, path, status, and visitor address, for 14 days, and no body or query.
- The server address is public in the domain records, and is still not written in the repository or
  in Linear.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| 4 GB is not enough | Memory limits, load test before the cutover, and a larger size in the same panel |
| The relay suspends the account or reaches 100 messages a day | Queue of four hours, alert, and a written exchange of the relay |
| Sign-up is abused to send mail | Limits on the route at three layers, and an alert on the number of messages |
| The administrator is locked out | Five-minute automatic return of the rules, and the panel console, which does not use port 22 |
| The owner's network address changes | Nothing to do: access depends on the key |
| The key is lost or copied | Remove it from the server by the panel console, and add a new one. The present key has no passphrase: the owner adds one with `ssh-keygen -p` |
| A flood of valid requests | Limits at three layers, alerts, and the procedure of section 2.7 |
| A shared address of a mobile network reaches the limits | High starting values, adjusted with measured traffic |
| The certificate is not renewed | Alert 14 days before the end |
| A migration breaks the previous release | Additive migrations (0041), backup before each release |
| A stolen package or a wrong one | The command itself verifies the checksum and the attestation, before it opens the package |
| The server is lost | Setup from the repository, encrypted backup elsewhere, keys kept by the owner |
| The change of server alters a detail of an answer | The same requests to both adapters, compared, before the former one is removed |
| PM2 reports success for a version that fails | Own checks before and after the reload (2.12) |
| Elysia is abandoned or changes | One file imports it, behind the port |
| Two agents change the server | Only the agent the owner named. See section 9 |

## 8. Decisions

[0055](../../decisions/0055-own-server.md), [0057](../../decisions/0057-account-mail-relay.md), and
[0058](../../decisions/0058-server-protection.md). [0059](../../decisions/0059-elysia-pm2.md) is Accepted. 0056 (Jenkins) is on hold.

## 9. Rollout

Phases A, B, and D can start together after the approval. B2 needs B. C needs A and B. E needs A, B2, and C. F
needs E. G needs all of them. H needs G.

**To take over.** Only when the owner says so. Then:

1. Read `AGENTS.md`, spec 035, this plan, `tasks.md`, the three decisions, and the comments of
   XNU-366. In ai-memory, read `decisions/own-server-and-jenkins-2026-12-26.md`.
2. Ask the owner for the server address, the user, and the place of the key. They are written
   nowhere. Never copy the key.
3. Claim the Linear issue of one phase. Register an action there before running it.
4. Compare the state of the server with the last comment of the issue before changing anything.
5. After each phase, comment what changed, the result of its gate, and what is open. No address, no
   secret.
6. Stop and ask before creating, paying for, or removing something, before changing records or name
   servers, and before the cutover.

## 10. Not verified yet

| Point | Where it is settled |
| --- | --- |
| Size of the package, and whether the seed needs development dependencies | It does not: checked on 2026-12-27 with the package. 134 MB compressed |
| Rights the migrations need from the owner role | `CREATEROLE` and `BYPASSRLS`: checked on 2026-12-26 in PostgreSQL 16 |
| Whether the site build needs a running API | It does not: checked on 2026-12-26 with no API |
| Memory of the two Bun processes under load | Phase E |
| Values of the ImprovMX records | Phase D, from its panel |
| A real attestation of this repository, accepted by `xnurse-release` | First run of `release-package.yml`, after `dev` reaches `main`, and before T-019 |
| The setup, instances, and release drills on x86_64 | On the new server or in the Server setup workflow, before the cutover (XNU-373) |
| Whether the free relay accepts the domain without a manual review | Phase C |
