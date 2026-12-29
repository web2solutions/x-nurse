# Tasks 040: Server panel, second version

| ID | Task | Covers | Linear | Proof | Done |
| --- | --- | --- | --- | --- | --- |
| T-001 | Live connection by topics, kept history, React screens, charts | FR-001 to FR-003, NFR-001 | XNU-500 | `tools/tooling/src/server-panel*.test.ts`; panel drill, with a page open for ten minutes (AC-001.1) | [x] |
| T-002 | Uptime, processes, PostgreSQL, nginx | FR-004 to FR-007 | XNU-500 | Panel drill | [x] |
| T-003 | pg-view behind the session | FR-008 | XNU-500 | Panel drill | [x] |
| T-004 | Requests, origin, attacks, firewall | FR-009 to FR-011 | XNU-500 | Panel drill | [x] |
| T-005 | Logs of the services, and the errors and traces of spec 038 | FR-015, 038 | XNU-500 | Panel drill, API suite | [x] |
| T-006 | Problems, issues, and the new check | FR-012, FR-013 | XNU-500 | Unit; panel drill against a stand-in of Linear | [x] |
| T-007 | CI window | FR-014 | XNU-500 | Panel drill | [x] |
| T-008 | A notice when the public site is down, on every screen and by e-mail | FR-016 | XNU-500 | `server-panel-live.test.ts`; panel drill | [x] |
| T-009 | Two numbers for the memory of a service, and a mark between the lines of a former program and of the one in use | FR-005, FR-015 / AC-005.2, AC-015.2 | XNU-500 | `server-panel-live.test.ts`; panel drill | [x] |
