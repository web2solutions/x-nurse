# Spec 043: Lake console menu on the owner Mac

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-27
- **Last updated:** 2026-12-27
- **Related:** [constitution](../../constitution.md) VI, VII, IX; [039](../039-lake-gap-crawlers/spec.md); [034](../034-catalog-data-lake/spec.md); [042](../042-lake-gi-source-quality/spec.md); [decision 0053](../../decisions/0053-catalog-data-lake.md); [decision 0066](../../decisions/0066-lake-console-control-plane.md); [decision 0068](../../decisions/0068-lake-console-react-shadcn.md); [decision 0070](../../decisions/0070-lake-console-portuguese.md); [decision 0073](../../decisions/0073-lake-mac-menu.md)

> Owner request of 2026-12-27: there must be a native Mac application with an icon near the clock, with access to the lake app, and with restart, stop, and start. The owner then chose to open the current console in the browser, and to stop and restart only the console. Crawlers and translation keep running. Spec 039 stays the console. This spec adds the menu that controls that console process.

## 1. Problem

The lake console runs as a local process on the owner Mac. Today the owner starts, stops, and restarts that process from a terminal, and opens the browser by hand. There is no icon near the clock that shows whether the console is running or that offers those actions.

## 2. Goals

- A native Mac application shows an icon near the clock.
- From that icon the owner opens the lake console in the local browser.
- From that icon the owner starts, stops, and restarts the console process.
- Stopping or restarting the console does not stop a crawl or a translation that is already working.

## 3. Non-goals

- A native window that replaces the React console.
- Crawl, translation, approve, or reject controls in the menu.
- A Dock icon, a login item, or a store listing.
- A hosted lake service, or a console on the product server.
- Writing the product database.
- Managing a lake root other than the one named in the local environment file.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Owner | Runs the lake on the Mac | See whether the console is running; open it; start, stop, and restart it |
| Catalog editor | Operator of the console | Unchanged; still uses the browser console |
| Member | Signed-in customer | No access |

## 5. User scenarios

### Scenario 1: open the console

1. The owner clicks the icon near the clock.
2. The menu shows whether the console is running or stopped.
3. The owner chooses to open the console.
4. If the console was stopped, it starts first.
5. The local browser opens the console.

### Scenario 2: stop the console while a crawl works

1. A crawl is working.
2. The owner stops the console from the menu.
3. The console process ends.
4. The crawl keeps working.

### Scenario 3: restart the console

1. The console is running.
2. The owner restarts it from the menu.
3. The console process ends and a new console process starts on the same loopback address.
4. A crawl or a translation that was working keeps working.

### Scenario 4: quit the menu

1. The console is running.
2. The owner quits the menu application.
3. The icon leaves the clock.
4. The console keeps running.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A native Mac application shows an icon near the clock. The application does not appear in the Dock. | Must |
| FR-002 | The menu text is Portuguese. It shows whether the console is running or stopped, and it offers open, start, stop, restart, and quit. | Must |
| FR-003 | Open starts the console when it is stopped, then opens the local browser at the console loopback address. | Must |
| FR-004 | Start launches the console with the local environment file. It does not enable a local-only crawl. | Must |
| FR-005 | Stop ends only the console process of the configured lake root. A crawl or a translation that is working keeps working. | Must |
| FR-006 | Restart stops the console and starts it again on the same loopback address. A crawl or a translation that is working keeps working. | Must |
| FR-007 | Quit closes the menu application and does not stop the console. | Must |
| FR-008 | The menu manages only the configured lake root. It does not stop a console of another root or another port. | Must |
| FR-009 | The console secret and the lake paths stay out of version control, in a local file readable only by the owner. | Must |
| FR-010 | Start refuses when the console port is already held by a process that is not this root's console, and the menu says so in Portuguese. | Must |

### Acceptance criteria

- **AC-001.1** — Given the menu application is running, when the owner looks at the clock area, then the lake icon is present and the application is absent from the Dock.
- **AC-002.1** — Given the menu is open, when the owner reads it, then the state and the actions are Portuguese: open, start, stop, restart, and quit.
- **AC-003.1** — Given a stopped console, when the owner opens the console from the menu, then the console starts and the browser opens the loopback console address.
- **AC-004.1** — Given a valid local environment file, when the owner starts the console from the menu, then the console listens on the loopback and the local-only crawl flag is unset.
- **AC-005.1** — Given a running console and a working crawl, when the owner stops the console from the menu, then the console process is gone and the crawl process is still alive.
- **AC-006.1** — Given a running console, when the owner restarts it from the menu, then the old console process is gone, a new console process listens on the same loopback address, and a working crawl is still alive.
- **AC-007.1** — Given a running console, when the owner quits the menu application, then the icon is gone and the console still answers on the loopback.
- **AC-008.1** — Given a console of another lake root on another port, when the owner stops the configured console, then the other console keeps running.
- **AC-009.1** — Given the repository, when it is read, then the console secret is absent and the local environment file is outside the repository.
- **AC-010.1** — Given the console port held by a process that is not this root's console, when the owner starts from the menu, then no second console starts and the menu shows a Portuguese refusal.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The console still listens only on the local loopback. | Existing console listen test and menu start test |
| NFR-002 | Menu text is Portuguese. | Menu copy test |
| NFR-003 | Linux continuous integration does not need the Mac menu runtime. The Mac process test is the gate of this spec. | Extract check stays green on Linux; Mac test runs on the owner Mac |
| NFR-004 | The React console Playwright suite still drives the real console screen. | `e2e/lake-console.spec.ts` |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Menu application | The native Mac process that owns the clock icon and the console lifecycle actions |
| Console | The lake console process of spec 039, used in the local browser |
| Local environment file | The owner-only file that names the lake root, the guard, the export, the console secret, and the other console settings |

## 9. Health data and privacy

- **Data involved:** none beyond the local console secret and lake paths. The menu does not read findings, catalog rows, or the customer zone.
- **Who can see it:** the owner on this Mac.
- **Retention and deletion:** the local environment file stays on the Mac until the owner deletes it. Quitting the menu does not delete lake files.

## 10. Edge cases and errors

- A missing local environment file or a missing console secret refuses start and says so in Portuguese.
- A stale process id of a dead console is ignored. Start launches a new console.
- A process id that belongs to another binary or another root is not signalled.
- If the console does not answer after start, the menu says the start failed and does not open the browser.
- Sleep of the Mac may stop the console. The owner starts it again from the menu.

## 11. Open questions

None. The owner chose browser access and console-only stop and restart on 2026-12-27.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-27 | Created from the owner request for a Mac clock icon with open, start, stop, and restart. Status Approved after the owner confirmed the plan. | Cursor for Eduardo Almeida |
| 2026-12-28 | Done after LakeMenuCheck and the live accessory process on the owner Mac | Cursor for Eduardo Almeida |
