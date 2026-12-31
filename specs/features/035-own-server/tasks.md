# Tasks 035: Own server

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-27

> The owner approved the spec on 2026-12-26. **Owner** marks a step that waits for the
> owner's action or explicit yes. The Linear issue is claimed and updated before the step runs.

| ID | Task | Covers | Depends on | Linear | Verification |
| --- | --- | --- | --- | --- | --- |
| T-001 | **Owner:** approve spec 035 and decisions 0055 and 0058 | All | — | XNU-368 | Status changed in the files |
| T-002 | **Owner:** approve and create the Ubuntu 24.04 server | FR-002 | T-001 | XNU-369 | Gate of plan 2.3 |
| T-003 | Cloud firewall: 22, 80, and 443 only | FR-003 / AC-003.1 | T-002 | XNU-370 | Port test from outside |
| T-004 | `infra/server/setup.sh` and its test in a disposable Ubuntu | FR-002, NFR-004, NFR-005 / AC-002.1 | T-001 | XNU-370 | Second run changes nothing |
| T-005 | Apply the setup, nftables, `fail2ban`, and key-only administration | FR-003 / AC-003.1, AC-003.2 | T-003, T-004 | XNU-370 | Password and root refused; ports closed; swap and `sysctl` values |
| T-006 | Tests, then code: addresses from settings only | FR-001, FR-010 | T-001 | XNU-384 | Build fails without an address |
| T-007 | Tests, then code: `smtp` transport in place of Gmail | FR-009 | T-001 | XNU-384 | Unit tests; browser suite with Mailpit |
| T-008 | Tests, then code: `SITE_INTERNAL_URL` | FR-003 | T-001 | XNU-384 | Signed refresh by the local address |
| T-009 | Tests, then `infra/server/backup.sh` | FR-007 | T-001 | XNU-384 | Dump, encrypt, open, restore |
| T-010 | **Owner:** approve the Resend records (account, key, and domain are ready). Postfix | FR-009, FR-013, FR-015 / AC-009.1, AC-013.1, AC-015.1 | T-005 | XNU-371 | Outside inbox headers; blocked port |
| T-011 | **Owner:** approve the records of `api`, `office`, and CAA at DigitalOcean | FR-012 | T-002 | XNU-385 | Public lookup, IPv4 and IPv6 |
| T-012 | **Owner:** ImprovMX account, MX and SPF records | FR-013 | T-001 | XNU-385 | Public lookup |
| T-013 | Contact addresses forwarded to the owner | FR-013 / AC-013.2 | T-012 | XNU-385 | Message from outside arrives |
| T-014 | nftables limits, unknown names, and `fail2ban` | FR-014 / AC-014.2 | T-005 | XNU-385 | An insistent address is closed, and opens after ten minutes |
| T-015 | nginx limits and visitor address | FR-014 / AC-014.1, AC-014.3 | T-005 | XNU-385 | Burst beside a second visitor; forged header |
| T-029 | Certificates of `api` and `office`, and their renewal | FR-001 / AC-001.1, AC-001.2 | T-005, T-011 | XNU-385 | Valid certificate; renewal test |
| T-016 | PostgreSQL, roles, migrations, catalog | FR-004, NFR-006 / AC-004.1, AC-004.2, AC-004.3 | T-005, T-009 | XNU-372 | Row counts; a sign-up with the final roles |
| T-017 | `release-package.yml`: gates, build, checksum, attestation | FR-005 / AC-005.1, AC-005.2 | T-006, T-007, T-008 | XNU-373 | Commit without gates refused |
| T-018 | `xnurse-release` and its automatic return | FR-006, NFR-002 / AC-006.1 | T-016, T-017, T-037 | XNU-373 | Broken package returns |
| T-019 | First release and browser suite by tunnel | FR-001 / AC-001.1, AC-001.2, AC-001.3 | T-010, T-015, T-018 | XNU-373 | Playwright on the server |
| T-020 | Load test, memory limits, and the number of `DATABASE_POOL_MAX` (plan 2.12, step 5) | NFR-001 | T-019 | XNU-373 | Recorded numbers |
| T-021 | Timers of the jobs | FR-008 / AC-008.1 | T-018 | XNU-374 | Two hourly runs recorded |
| T-022 | **Owner:** backup keys and storage. Daily backup and drill | FR-007, NFR-003 / AC-007.1, AC-007.2 | T-016 | XNU-374 | Drill recorded |
| T-023 | Alerts for availability, disk, memory, queue, and backup | FR-011 / AC-011.1 | T-021, T-022 | XNU-374 | API stopped; message in five minutes |
| T-024 | **Owner:** Google client allows the final address | FR-009 / AC-009.2 | T-001 | XNU-375 | Sign-in after the cutover |
| T-025 | **Owner:** approve the cutover. Record and certificate of `x-coach.app` | FR-001, FR-012 / AC-001.1, AC-012.1 | T-013, T-014, T-019 to T-024, T-029 | XNU-375 | Browser suite on the real names |
| T-030 | **Owner:** approve FR-016 and decision 0059 | FR-016 | T-001 | XNU-406 | Status changed in the files |
| T-031 | Tests, then `Application` and the `Server` port, over the present server | FR-016 / AC-016.4 | T-030 | XNU-406 | Present tests; a stop finishes the open request |
| T-032 | Divide `Container` into composition classes by area | FR-016 / AC-016.4 | T-031 | XNU-406 | Same list of routes |
| T-033 | Tests of equal answers, then `RequestPipeline` and `ElysiaServer`; remove the former server | FR-016 / AC-016.4 | T-031 | XNU-406 | Both adapters compared; browser suites |
| T-034 | Remove the function of the former host from the API | FR-010 | T-033 | XNU-406 | Architecture test |
| T-035 | Import of guides as a step of the release; `DATABASE_POOL_MAX` | FR-004, FR-016 | T-031 | XNU-406 | Two instances start and write nothing |
| T-036 | Site refresh to every instance | FR-016 / AC-016.3 | T-008 | XNU-406 | Two real site instances |
| T-037 | PM2 files, systemd units, nginx upstreams, and the checks of the release, with every site instance in `SITE_INTERNAL_URL` | FR-006, FR-016 / AC-016.1, AC-016.2 | T-004, T-033 | XNU-406 | Reload, forced stop, and a broken version, in a container |
| T-026 | Remove the former providers from the repository | FR-010 / AC-010.1 | T-025 | XNU-376 | Architecture test |
| T-027 | `_dmarc` to `reject` after 14 clean days | FR-013 | T-025 | XNU-376 | Reports without a genuine failure |
| T-038 | The panel of the processes (plan 2.13) | FR-017 / AC-017.1 to AC-017.10 | T-037 | XNU-485 | `server-panel.test.ts`; `panel-drill.sh` with a browser |
| T-039 | Slow statements, screens that say what to do, fields that explain themselves, and the refusal of robots (plan 2.13) | FR-017 / AC-017.11 to AC-017.14 | T-038 | XNU-493 | `server-panel.test.ts`; `panel-drill.sh` with a browser |
| T-040 | The timer of the daily copy (plan 2.9). The copy outside the server stays in T-022 | FR-007 | T-009 | XNU-493 | `panel-drill.sh` starts the unit |
| T-041 | The screen of the data (plan 2.13, decision 0064) | FR-017 / AC-017.15 | T-038 | XNU-495 | `server-panel.test.ts`; `panel-drill.sh` with a browser |
| T-042 | The stress test: the workflow, the order, the load, and its screen (plan 2.13, decision 0065) | FR-017, NFR-001 / AC-017.16 to AC-017.19 | T-038 | XNU-496 | `server-load.test.ts`; `panel-drill.sh` with a browser and a signed order |
| T-043 | A release and a return keep a stopped site, and try the new one all the same (plan 2.8) | FR-016 / AC-016.5 | T-018, T-037 | XNU-500 | `release-drill.sh` stops the site, releases, returns, and fails the site by force |
| T-028 | **Owner:** approve the removal of the old server | — | T-025 | XNU-386 | Panel shows one server |
| T-044 | **Owner:** make the CircleCI context limited to `main`, and prove that a branch cannot read it | FR-018 / AC-018.3 | pull request 396 | XNU-570 | A branch run that asks for the context is refused |
| T-045 | Signature check in `release.sh`, and `xnurse-settings release-key` | FR-018 / AC-018.2 | — | XNU-570 | Tests first; `release-drill.sh` with a good, a changed, and an unsigned package |
| T-046 | Token of the server: `xnurse-settings github-token`, and its use in `update.sh` and `release.sh` | FR-018 / AC-018.1, AC-018.6 | T-045 | XNU-570 | Tests first; no token in arguments or output |
| T-047 | Warnings for a token that is missing, refused, or near its end, also for the key of the panel | FR-018, FR-011 / AC-018.5 | T-046 | XNU-570 | `server-panel.test.ts` and the alert drill |
| T-048 | Jobs `release-build` and `release-publish` on CircleCI: package, gate, signature, release; off by parameter until T-044 | FR-018 / AC-018.1, AC-018.3 | T-044, T-045 | XNU-570 | `release-publish.test.ts`, `provider-parity.test.ts`; the first run on `main` |
| T-051 | The workflow of the package signs with the same key, attests only while public; CircleCI turns on by a project variable | FR-018 / AC-018.1, AC-018.3 | T-048 | XNU-570 | `release-publish.test.ts`, `provider-scripts.test.ts` |
| T-049 | **Owner:** make the signing key, the token that publishes, and the token of the server, and put them in place | FR-018 / AC-018.4 | T-044, T-046 | XNU-570 | A write with the token of the server is refused |
| T-050 | First signed promotion with the repository private | FR-018 / AC-018.1 | T-047, T-048, T-049 | XNU-570 | The server installs the commit without a command |

## Progress

Linear holds the progress. T-001, T-006, T-007, T-008, and the script of T-009
were done on 2026-12-26 (XNU-368, XNU-384). T-030 to T-035 were done on the same day (XNU-406, pull request 339 for T-035), and T-036 is merged (pull request 341). T-004, T-017, and T-037 are merged (pull request 343). T-018 is merged (pull request 345). T-002, T-003, T-005, and T-028 were done on 2026-12-27 (XNU-369, XNU-370, XNU-386): the new server is in use and the old one was removed. The files of T-010, T-014, T-015, T-016, and T-021, the demo data, and the automatic release are in one pull request (XNU-371 to XNU-374, XNU-385). The first run of the workflow
of T-017 needs it on `main`, and so does the first real attestation that T-018 checks. The instances drill and the release drill must
pass on x86_64 before the cutover. Of AC-002.1, the second half is proven in a container, and the first half, the product that
answers, belongs to T-019. T-005 also checks the swap and the
`sysctl` values, which a container cannot show. The proof on the server belongs to T-010, T-019, and T-022.

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing test or a recorded drill
- [ ] Spec status set to `Done` and `specs/README.md` index updated
