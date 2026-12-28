# Spec 045: Owner-Mac lake console session

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-28
- **Last updated:** 2026-12-28
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [039](../039-lake-gap-crawlers/spec.md) FR-011, FR-017, FR-023, FR-035, NFR-002, NFR-006; [043](../043-lake-mac-menu/spec.md); [decision 0034](../../decisions/0034-no-vercel-sso.md); [decision 0070](../../decisions/0070-lake-console-portuguese.md); [decision 0073](../../decisions/0073-lake-mac-menu.md); Linear [XNU-520](https://linear.app/jumentix/issue/XNU-520)

> Owner on 2026-12-28: the local secret form is counterproductive. The owner then wrote that the console must not ask for login, because only the owner uses this Mac.

## 1. Problem

The lake console on the owner Mac asks for a local secret before any screen. That secret is not the owner's product credentials and is not something the owner already uses. The owner is the only person who uses this Mac. The extra form blocks work and does not add a second person.

## 2. Goals

- Opening the local console shows the signed-in lake screens at once.
- There is no Entrar form, no local-secret field, and no product e-mail or password prompt.
- Loopback binding stays the access gate.
- Writes still ask for confirmation. A decision still records that it was made on this Mac.

## 3. Non-goals

- Product login, Google login, or backoffice second factor on the lake console.
- Touch ID, a Mac user password, or a multi-user access list.
- Binding the console to a public or LAN address.
- Removing CSRF protection or confirmation on writes.
- Writing the product database.
- Sharing the console with a catalog editor on another machine.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | The only person who uses this Mac | Open the console and work without a login form |
| Catalog editor | Operator named in 039 | Unchanged on this Mac; this spec does not add a remote editor |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: open from the menu

1. The owner chooses to open the console from the icon near the clock.
2. The local browser opens the loopback console.
3. The panel is visible. There is no Entrar screen.

### Scenario 2: open the loopback address

1. The owner opens the console loopback address in the local browser.
2. The signed-in screens appear.
3. There is no field for a local secret and no field for product credentials.

### Scenario 3: reload

1. The owner reloads a signed-in screen.
2. A Portuguese restore sentence may appear while the session cookie is checked.
3. The same screen returns. Entrar does not appear.

### Scenario 4: approve a finding

1. The owner opens a pending finding.
2. The owner confirms the approval.
3. The decision records the owner on this Mac. The console did not ask for a password.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | On the owner Mac, opening the lake console shows the signed-in screens. The console does not present a sign-in form, a local-secret field, a product e-mail field, or a product password field. | Must |
| FR-002 | Access is the loopback bind of 039/NFR-002. A request that is not from this Mac never reaches the console. | Must |
| FR-003 | A write still asks for confirmation. The identity of a decision is the owner on this Mac. Identity never comes from a client header. | Must |
| FR-004 | The console process still requires the local session secret in the owner-only environment file of 043. The person never types that secret. The secret is not shown on any console screen. | Must |
| FR-005 | A reload of a signed-in screen may show the Portuguese restore sentence of 039/FR-035. It does not flash a sign-in form. | Must |
| FR-006 | Opening the console from the Mac menu of 043 shows the signed-in screens. The menu does not ask the owner to type a secret. | Must |
| FR-007 | Visible console text stays Portuguese. Copy that tells the owner to enter a local secret is removed. | Must |

This spec amends 039/FR-023: the local sign-in secret field is no longer a console control. It amends 039/FR-035: the restore path must not flash a sign-in form, including when there is no prior cookie. It amends the 039 edge case that the operator posts the secret in the browser; that post is gone. 039/FR-017 still forbids a product database credential. 039/NFR-006 still requires confirmation and a local session, not a client header.

### Acceptance criteria

- **AC-001.1** — Given the console listening on loopback, when the owner opens that address in the local browser, then the panel is visible and the labels Entrar, Segredo local, and Abrir console are absent.
- **AC-001.2** — Given the same open console, when the owner reads the first screen, then there is no e-mail field and no password field.
- **AC-002.1** — Given a start that names a non-loopback listen address, when the console starts, then it refuses to serve.
- **AC-003.1** — Given a pending finding, when the owner approves it, then the console asks for confirmation and records the owner on this Mac.
- **AC-004.1** — Given a start without the local session secret in the environment, when the console starts, then it refuses to serve and no screen is shown.
- **AC-004.2** — Given a running console, when the owner reads any screen, then the local session secret is not displayed.
- **AC-005.1** — Given the signed-in panel, when the owner reloads, then the restore sentence may appear and the sign-in form does not appear.
- **AC-006.1** — Given a running menu and a running console, when the owner opens the console from the menu, then the browser shows the signed-in panel with no sign-in form.
- **AC-007.1** — Given the sign-in copy of 039, when this spec is implemented, then that copy is absent from the console.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The console binds no public port. | Existing listen refusal |
| NFR-002 | Playwright drives the real console screen and reaches the panel without filling a secret. | `e2e/lake-console.spec.ts` |
| NFR-003 | Confirmation and CSRF on writes remain. | Existing write tests |
| NFR-004 | The local environment file stays outside the repository, readable only by the owner. | 043/AC-009.1 |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Owner-Mac session | The local console session issued because the request is on this Mac's loopback console, not because a person typed a secret |
| Local session secret | The environment value that binds cookies and CSRF to this console process. It is not a login |

## 9. Health data and privacy

- **Data involved:** none beyond catalog names already on the lake console. No member record. No product password.
- **Who can see it:** the person sitting at this unlocked Mac.
- **Retention and deletion:** the session cookie lives in the local browser. The environment secret stays in the owner-only file of 043 until the owner deletes it.

The owner accepted that anyone at this unlocked Mac can operate the lake. Mitigation: the console still listens only on loopback, writes still confirm, and the environment secret is never typed or shown.

## 10. Edge cases and errors

- A missing environment secret still refuses process start, in Portuguese in the menu of 043.
- A stale session cookie from an older console process is replaced by a new owner-Mac session on the next load. Entrar does not appear.
- Sleep of the Mac may stop the console. Starting it again from the menu opens the signed-in screens.
- A catalog editor on another machine has no access. This spec does not add one.

## 11. Open questions

None. Owner 2026-12-28: do not ask for login; only the owner uses this Mac. Defaults that close leftover choices:

- No product credentials.
- No Touch ID.
- The environment secret stays for cookie and CSRF binding and is never a form field.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-28 | Created after the owner refused the local-secret form and then refused any login form on this Mac. Status In Review. | Cursor for Eduardo Almeida |
| 2026-12-28 | Owner approved and chose implement now. Status Implementing. | Cursor for Eduardo Almeida |
| 2026-12-28 | Playwright 31 passed. Status Done. | Cursor for Eduardo Almeida |
