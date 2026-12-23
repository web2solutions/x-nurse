# Spec 007: Weight training

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-06
- **Last updated:** 2026-12-22
- **Related:** decision 0007, 001-mvp-domain, 002-platform-backend, 003-backoffice, 005-public-site, 008-nutrition, XNU-164

Weight training for x-coach. Decision 0007 is accepted. The owner approved this spec on 2026-12-06. Linear tracks the work (label "007 Weight training"). Implementation follows the prerequisites in plan §10.

Amendment 2026-12-08, decision 0014. Completing a session writes the history-backed load suggestion without a separate accept step. Epley still does not set the next load. A post includes the reaction count of its stored rows. A ranking of completed sessions and reactions exists. An exercise video is a server row; the page states when no rights-cleared file is stored. Diary and training stay server records.

Amendment 2026-12-12, XNU-164. The owner requested activation of the footer entries shown as “Em breve”. Public exercise and program catalog pages connect visitors to the existing detail pages. The launch, confirmation, retirement, indexing, sitemap, and privacy rules of FR-009 apply to both catalogs and details.

## 1. Problem

A signed-in member needs routines, sessions, and history for weight training, plus published programs they can start from. The existing product has no exercise, set, rep, or load. The old workout note in another app by the same authors stores only a type, a duration, and calories, and it lives on the device. That note is not imported.

## 2. Goals

- A member keeps routines and sessions on the server, in the group's time zone.
- A published program can be copied into a routine that stays detached from the catalog.
- History, volume, and personal records use only that member's completed work.
- Completing a session writes the history-backed next load onto the routine line. The next session's set inputs stay empty.
- A completed session can be published to accepted followers without loads or measurements.
- Library exercises and published programs have public pages whose indexing and contents follow the launch switch.
- Visitors can browse real exercise and program catalogs and open their public detail pages from the site footer.

## 3. Non-goals

- Filling the next session's set inputs from a suggestion, or writing a load the member's history does not support.
- Importing another person's logged session or a social post as a program.
- Video, and photographs of people. Original drawings made for this product are allowed (amended by spec 016 on 2026-12-18).
- The member publishing a routine back into the shared catalog.
- Reading a member's session from the backoffice.
- The development-time pipeline. It stays outside this repository. This spec covers the change set the product applies.
- Renaming the repository, the packages, or the Linear key.
- Nutrition, which is spec 008. The group activity feed of 001/FR-025 is a different feed.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Member with an account | Signed-in adult who trains | Routines, sessions, history, an optional feed |
| Group owner | Account owner of the group | Another member's sessions only after that member shares them |
| Member without an account | Dependent recorded for doses | No training log, and nobody creates one for them |
| Follower | A member whose follow was accepted | A completed-session post, a short comment, one reaction |
| Catalog editor | Operator | Edit or retire a shared program or library exercise, and see provenance |
| Visitor | No session | Public exercise and program pages, under the launch rules |

## 5. User scenarios

### Scenario 1: Start a program

1. The member opens a published program.
2. They start it. The product copies every day and exercise line into a new routine.
3. An operator later edits the catalog program. The member's routine does not change.

### Scenario 2: Log a session

1. The member starts a routine day. A draft session is stored on the server.
2. They log sets. The screen shows their previous completed set as history and does not fill the inputs.
3. They complete the session. It enters history. If they abandon the draft for 24 hours, it is deleted and never enters history.

### Scenario 3: Suggestion and feed

1. After completion, the product suggests a next load from that session.
2. Completion writes that suggestion as the routine line's target load. The next session's sets still start empty. There is no separate accept or dismiss step.
3. The member may publish the completed session. Accepted followers see the post without loads. A pending follower sees nothing.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | A program is a shared template: a title, an ordered list of days, and on each day an ordered list of exercises with a target set count, a rep range (low and high, low ≤ high, both ≥ 1), and an optional rest in seconds. It carries an opaque source key and that source's external id. Those two identifiers are not shown on the public page. A retired program is hidden from the catalog and from the public page. | Must |
| FR-002 | Starting a program copies it into a new routine owned by that member. The copy keeps the days and lines and stores the exercise name as it was. It keeps no link to the program. A later catalog edit, rename, or retirement does not change the copy. The member can also build a routine with one or more days without starting a program, and can reorder, add, and remove lines. A routine the member builds becomes the active plan. | Must |
| FR-003 | A session is a draft or completed, owned by one member and one local day. A completed session is an ordered list of exercises, each with ordered sets. A set stores the load in kilograms (0 to 1000 inclusive, at most three decimal places), the reps (integer 0 to 100), the kind (work, warm-up, drop, or failure), an optional RPE integer from 1 to 10, and the superset group when sets are grouped. The exercise name and the primary muscle are copied onto the set. Completing a session with no sets is refused. A draft is excluded from history, volume, records, the previous-set display, suggestions, and the feed. | Must |
| FR-004 | The set being logged shows that member's latest completed set for the same exercise, with its load, reps, and kind, labeled as history. It does not fill the inputs and it is not a target. Volume for a muscle is the count of completed work sets whose snapshotted primary muscle is that muscle. Warm-up, drop, and failure sets are not counted. An exercise with no primary muscle is excluded. A personal record is that member's best load, best reps at a load, or best estimated one-rep max, taken from completed work, drop, and failure sets. Warm-up sets are excluded. The estimate is load × (1 + reps / 30) for reps ≥ 1, shown to one decimal place, halves away from zero, and labeled estimated. Reps of 0 have no estimate. The estimate never writes a target load. | Must |
| FR-005 | After a completed session, each exercise in it that has a work set may show one suggested next load, computed only from that member's sets in that session. Let L be the highest work-set load of that exercise in that session. If the session line has a rep range and every work set's reps is at least the high end, the suggestion is L plus the member's load step. Otherwise the suggestion is L. The step is a member preference, starts at 2.5 kg, must be greater than 0, and the member can change it. Completing the session writes that suggestion as the routine line's target load and does not fill any set. A free session with no routine line writes no target. The next session's set inputs start empty. The Epley estimate is not the suggestion. The screen states that the load is a suggestion that has not been accepted as a prescription, and that completion already stored the target when a routine line exists. Spec 025 lets the member accept a training suggestion. | Must |
| FR-006 | Training preferences are server records. The bar weight starts at 10 kg and the member can change it to a value from 0 to 1000 kg. The rest timer and the plate calculator write onto the set when the member uses them. Rest is the elapsed whole seconds, from 0 to 86400. Unused, the rest field stays empty. The plate breakdown stores the bar weight, the plates on one side, and the remainder. Plates, heaviest first, are 25, 20, 15, 10, 5, 2.5, and 1.25 kg. Arithmetic is in integer grams. The per-side mass is half of load minus bar. If the load is below the bar, or the difference does not split into two equal gram amounts, no plate is invented: the remainder is the whole difference. Otherwise plates are taken greedily and anything under 1.25 kg stays the remainder. Both sides use that same list. | Must |
| FR-007 | Body weight logged from training writes the existing weight record of spec 001: one row per member per local day. A second log on that day updates the row. It does not create a training-specific weight table. A weight above 700 kg is refused, as in spec 001. | Must |
| FR-008 | The member may publish one completed session. Publishing is off unless they turn it on for that session. The post includes the local date, the routine title if it has one, the exercise names, the set count, and the reps. It does not include load, rest, plates, RPE, meals, measurements, or body weight. Only followers that member has accepted can see the post. A follow starts pending. A pending or rejected follower sees nothing. The member can revoke a follower, and a follower can withdraw. Either one removes access immediately. A comment is plain text of 1 to 280 characters after trimming, with no attachment and no fetched link. It is stored and rendered as escaped plain text, never as HTML. The author can delete any comment on their own post. Comments and reactions are visible only to accepted followers. Each follower has at most one reaction on a post. No response includes a reaction count or a ranking. A follow starts only from a link or code the author shares. There is no member search. A code that does not match gets the same denial as a request to an account the caller cannot see. Rejection or revocation blocks that account from every code until the author lifts the block for that account. Issuing a new code invalidates the earlier ones. Follow requests and comments use the rate limits of 002/FR-021, and exceeding them saves nothing. This feed is not the group feed of 001/FR-025. There is no leaderboard. | Must |
| FR-009 | The public site has a page for a library exercise and a page for a published program. A private exercise has no public page. The product launch switch defaults to off and only a super admin can turn it on. Turning it on or off requires the current password again (002/FR-029) and writes an audit record. While it is off, these pages send `noindex`, are absent from the sitemap, and show every kind of value the record holds, each labeled: working, snapshot, default, estimate, conflict, and gap. A visitor without an account can open them. The owner required that reachability so the process and the screens can be reviewed before launch, which reverses a login gate. The mitigation that remains is `noindex`, exclusion from the sitemap, labeled values, and the absence of source keys, hosts, raw pages, and media. They do not show an opaque source key, a host, a raw page, or media. A program page is the title and the structure only. When the switch is on, a page shows only fields an operator has confirmed. An unconfirmed field is omitted, not replaced by the unconfirmed working value. A page with no confirmed field is not found and is not listed. Confirmed pages may then be indexed and listed. The customer app does not show the backoffice consistency analysis. | Must |
| FR-010 | The product applies a program change set. It does not run the pipeline and does not open an external catalog. The file carries, for each program, the source key, the external id, the title, the day labels, and for each exercise the name, the set count, the rep range, and the optional rest. It has no image, video, biography, or description field. A string other than those fields, or a title, day label, or exercise name longer than 120 characters, rejects that program and reports it. Upsert is by source key and external id. A program an operator has edited is skipped and reported. A row marked as a logged session or a social post is rejected and reported. Retiring a program hides it and leaves copied routines. An exercise name that normalizes to a new name (case, whitespace, and hyphens) is created in the library with the muscle and equipment when the file has them, and with no media. An exercise with no primary muscle stays out of the volume chart until an operator sets one. A different muscle on an existing name does not replace an operator-confirmed muscle; it is kept as a conflicting value. If any string matches the confidential deny list, the whole file is rejected and nothing is written. A member cannot publish a routine into the shared catalog. | Must |
| FR-011 | Sessions, sets, routines, preferences, follows, posts, comments, and reactions are server records. Nothing from them is written to browser storage or the service-worker cache. A member reads and writes only their own training records, except the feed rules and the share rule. Sharing with the group owner defaults to off. Only that member can turn it on. While it is off, the owner is denied and the response has no session values and no count. While it is on, the owner can read that member's sessions, including loads, rest, and plates. Turning it off denies access again. The share does not publish the feed and does not include measurements or the diary. A member without an account has no training log. The owner and every other member are refused if they try to create one. Application logs do not contain loads, reps, rest, plates, or measurements. Account deletion and the export of 001/FR-049 and 002/FR-031 include these records. | Must |
| FR-012 | The session day is the group's time zone, not the UTC date. A session logged just before local midnight stays on that local day. | Must |
| FR-013 | A catalog editor can edit and retire a shared program and a library exercise, including the primary muscle and the equipment. The edit is what makes the next import skip that program (FR-010). Provenance for imported fields is 003/FR-031. An operator cannot open a member's session, routine, post, or measurement. | Must |
| FR-014 | History and records are labeled as the member's own record. A load suggestion is labeled as a suggestion that has not been accepted. Spec 025 names an accepted suggestion as accepted. | Must |
| FR-015 | The public site has an exercise catalog at `/exercicios` and a program catalog at `/programas`, and the footer links to them without an “Em breve” badge. Each catalog reads the current shared catalog through the public API and links only to a detail page a visitor can open. Before launch, every non-retired public detail is listed and both catalogs send `noindex` and stay out of the sitemap. After launch, a catalog lists only pages eligible under FR-009, may be indexed, and enters the sitemap only when it has at least one entry. Catalog responses contain only the public identifier, the display title or name, and the facts the list draws (005/FR-029): the main muscle and the equipment of an exercise, and the number of days and sets of a program. After launch a fact is present only when an operator confirmed it. A muscle with two disputed values stays out of the list; the detail labels both. They contain no source key, external source id, host, raw page, media, or member data. An empty catalog shows an honest empty state. | Must |

### Acceptance criteria

- **AC-001.1** — Given a program file with two days and a rep range, when it is imported, then the catalog shows the title, the day order, the set count, the range, and the optional rest, and the public page does not show the source key.
- **AC-001.2** — Given a started copy, when the operator retires the program, then the catalog and the public page hide it and the copy still opens.
- **AC-002.1** — Given a published program, when the member starts it, then the new routine has the same days and lines and no link back to the program.
- **AC-002.2** — Given that routine, when an operator renames the catalog program, then the routine's names stay as copied.
- **AC-002.3** — Given a member, when they build a routine without a program, then the routine is saved with the days they entered.
- **AC-003.1** — Given a draft, when the member logs a work set of 100 kg for 6 reps at RPE 8 in a superset, then the set stores those values and the exercise name.
- **AC-003.2** — Given RPE 0 or 11, a load above 1000 kg, or reps above 100, when the member saves, then the set is refused.
- **AC-003.3** — Given a draft with no sets, when the member completes it, then completion is refused and it stays a draft.
- **AC-003.4** — Given a draft and a completed session, when the member opens history, volume, or records, then the draft is absent.
- **AC-003.5** — Given a draft last updated more than 24 hours ago, when the scheduled job runs, then the draft is deleted and still absent from history.
- **AC-004.1** — Given a previous completed set of 80 kg for 5 reps, when the member logs that exercise again, then the screen shows 80 kg and 5 reps labeled as history, and the load stepper starts at 80 kg; nothing is saved until the member confirms (amended by spec 016 FR-012 on 2026-12-18).
- **AC-004.2** — Given two completed work sets for a muscle and one warm-up, when volume is read, then the count is 2.
- **AC-004.3** — Given a completed work set on an exercise with no primary muscle, when volume is read, then that set adds nothing.
- **AC-004.4** — Given a completed work set of 100 kg for 6 reps, when records are read, then the estimated one-rep max is 120.0, labeled estimated, and the routine target is unchanged.
- **AC-004.5** — Given a warm-up at 200 kg and a work set at 100 kg, when the best load is read, then it is 100 kg.
- **AC-005.1** — Given a line whose rep range ends at 8, every work set at 8 or more, a top load of 100 kg, and a step of 2.5 kg, when the session is completed, then the suggestion is 102.5 kg.
- **AC-005.2** — Given one work set below the high end, when the session is completed, then the suggestion equals that session's highest work-set load.
- **AC-005.3** — Given a suggestion on a routine line, when the session is completed, then the routine line's target load is the suggestion, the next session of that day starts the load stepper at the target, and the screen has no accept control (amended by spec 016 FR-012 on 2026-12-18).
- **AC-005.4** — Given a completed session that already wrote a target, when the member opens it, then there is no dismiss control and the target load stays the suggestion completion wrote.
- **AC-005.5** — Reversed by decision 0014. Given a completed session whose history supports a load, when the member does not press accept, then that load is already the target. A session with no work set writes no target. Dismiss does not erase the target the completion wrote.
- **AC-006.1** — Given a member's first training use, when preferences are read, then the bar is 10 kg and the step is 2.5 kg.
- **AC-006.2** — Given those preferences, when the member sets the bar to 15 kg and the step to 5 kg, then both are stored on the server.
- **AC-006.3** — Given a running rest timer, when the member stops it at 90 seconds, then the set stores 90 and a reload shows 90.
- **AC-006.4** — Given a bar of 10 kg and a load of 60 kg, when the calculator is applied, then each side stores one 25 kg plate and the set keeps that breakdown. Given a load of 61 kg, when it is applied, then no plate smaller than 1.25 kg is invented and the remainder is stored.
- **AC-006.5** — Given a logged set, when the client storage and the service-worker cache are inspected, then they contain no load, rest, or plates.
- **AC-007.1** — Given no weight yet today, when the member logs 82 kg from training, then the spec 001 weight record for that member and local day is 82 kg.
- **AC-007.2** — Given that record, when they log 81 kg again on the same local day, then one row remains and it reads 81 kg.
- **AC-008.1** — Given a completed session, when the member has not published it, then followers see no post. When they publish it, then the post has the exercise names, the set count, and the reps, and it has no load, rest, plates, RPE, meal, or measurement.
- **AC-008.2** — Given a pending follow, when that person opens the author's feed, then they are denied. When the author accepts, then the post opens.
- **AC-008.3** — Given a comment of 281 characters or a comment with an attachment, when it is sent, then it is refused. Given a 20-character comment, when an accepted follower opens the post, then they see the text. A non-follower is denied.
- **AC-008.4** — Reversed by decision 0014. Given three reactions, when the author or a follower reads the post, then the response says whether the caller reacted and the count is 3.
- **AC-008.5** — Reversed by decision 0014. Given completed sessions and reactions, when a member opens the ranking, then each row is the stored session count and the stored reaction count.
- **AC-008.6** — Given an accepted follower, when the author revokes them, then the next read of the post is denied.
- **AC-008.7** — Given a comment by a follower, when the author deletes it, then the comment is gone for every reader.
- **AC-008.8** — Given a rejected or revoked person, when they request again with any code, including a new code the author issued for other people, then the request is refused until the author lifts the block for that account. Issuing a new code invalidates the earlier ones.
- **AC-008.9** — Given comments past the rate limit of 002/FR-021, when the next comment is sent, then it is refused and nothing is saved.
- **AC-008.10** — Given a comment that contains a script tag, when an accepted follower reads it, then the tag is shown as text and does not run.
- **AC-008.11** — Given no member search, when a caller submits an unknown code, then the denial is the same as for an account they cannot see, and no account list is returned.
- **AC-008.12** — Given follow requests past the rate limit of 002/FR-021, when the next request is sent, then it is refused and nothing is saved.
- **AC-008.13** — Given the author has lifted the block for that account, when the person requests with the current code, then the request is pending. When they use an earlier code, then the request is refused.
- **AC-009.1** — Given the launch switch off and a program field in conflict, when a visitor opens the page, then the response is `noindex`, the sitemap omits the page, and both values are shown with their labels.
- **AC-009.2** — Given that page, when its body is read, then it contains no source key, no raw page, and no media.
- **AC-009.3** — Given the launch switch on and one confirmed field and one unconfirmed field, when a visitor opens the page, then only the confirmed field is present.
- **AC-009.4** — Given a program whose file had no description, when the public page is rendered, then the body is the title, the days, the exercises, the set counts, the rep ranges, and the optional rest.
- **AC-009.5** — Given the launch switch, when a super admin changes it without the current password, then the change is refused. When they confirm with the password, then the switch changes and the audit record names who changed it and when.
- **AC-009.6** — Given the launch switch off, when a visitor without an account opens a program page that has a conflict, then the page is shown, both values are labeled, and the response is `noindex`.
- **AC-010.1** — Given the same source key and external id imported twice, when the second run finds no operator edit, then the program is updated and keeps its identifier.
- **AC-010.2** — Given an operator edit after import, when the import runs again, then the program is unchanged and the report lists it as skipped.
- **AC-010.3** — Given a row marked as a logged session, when the import runs, then that row is rejected, the report says so, and no session is created.
- **AC-010.4** — Given a file whose text matches the deny list, when the import runs, then nothing is written and the report names the field and not the term.
- **AC-010.5** — Given a new exercise name with no muscle, when the import runs, then the library has the name, no media, and a later work set on it adds nothing to volume.
- **AC-010.6** — Given a member routine, when the member tries to publish it to the catalog, then the action is refused.
- **AC-011.1** — Given member A's session, when member B requests it, then access is denied and no load is returned.
- **AC-011.2** — Given sharing off, when the group owner requests A's sessions, then access is denied and the response has no count.
- **AC-011.3** — Given A turns sharing on, when the owner reads A's sessions, then the loads are visible. When A turns it off, then the owner is denied again.
- **AC-011.4** — Given a member without an account, when the owner tries to create a session for them, then the action is refused and no row is stored.
- **AC-011.5** — Given sessions and posts, when the account is exported, then they are in the file. When the account is deleted and no other member has an account, then those rows are gone.
- **AC-011.6** — Given a completed set of 100 kg and 90 seconds of rest, when the application log of that request is read, then it contains neither 100 nor 90.
- **AC-011.7** — Given member A and member B in the same group, when A's account is deleted and B's account remains, then A's sessions, posts, comments, reactions, and follows are gone, and B's sessions and the group remain.
- **AC-012.1** — Given a group time zone where local midnight is 03:00 UTC, when the member completes a session at 02:30 UTC, then the session day is the local day that is ending, not the next UTC day.
- **AC-013.1** — Given an imported program, when the editor changes the title, then the edit is recorded and the next import skips it.
- **AC-013.2** — Given a published program, when the editor retires it, then members no longer see it in the catalog.
- **AC-013.3** — Given a member session, when a catalog editor requests it, then access is denied.
- **AC-014.1** — Given a record and a suggestion on screen, when the text is read, then the record is labeled as history and the suggestion is labeled as not accepted.
- **AC-015.1** — Given a non-retired exercise and program before launch, when a visitor opens either catalog from the footer, then its real title or name links to the existing detail, the response is `noindex`, and neither catalog nor detail is added to the sitemap.
- **AC-015.2** — Given a retired or nonexistent record, when a catalog is read, then it has no link to that record; given an empty catalog, then the page explains that no public entry is available instead of inventing one.
- **AC-015.3** — Given launch is on, when programs and exercises have different confirmation states, then each catalog contains only the detail pages eligible under FR-009, and a nonempty catalog and its entries are in the sitemap.
- **AC-015.4** — Given a catalog API response or rendered page, when its fields and text are inspected, then no source key, external source id, host, raw page, media, or member value is present.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Training records are encrypted in transit and at rest with the same duty as doses (001/NFR-001). Another member, another group, and an operator cannot read them except where FR-008 or FR-011 allows. | AC-011.1, AC-011.2, AC-013.3 |
| NFR-002 | Application logs and client storage do not contain loads, reps, rest, plates, or measurements. | AC-006.5, AC-011.6 |
| NFR-003 | 99% line coverage of the training production code (001/NFR-006). | Suite report |
| NFR-004 | New training screens meet WCAG 2.1 AA. | Automated check and manual review |
| NFR-005 | Every fixed training text exists in English and in Portuguese. | AC of one flow in each language |
| NFR-006 | The rules live in use cases the later mobile adapter can call. No rule exists only in the browser. | Architecture test: the domain package does not import a client |
| NFR-007 | Every acceptance criterion is proven end to end: a Playwright test drives the real screen, through the real API, against real Postgres (AGENTS.md section 9). A unit test alone does not close a criterion. | Phase B end-to-end tasks in tasks.md |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Program | Shared template. Title, ordered days, source key, external id, retired or not, operator-edited or not. |
| Public training catalog | A visitor-facing list of navigation summaries for currently visible exercise or program details. It follows the same launch and retirement rules as the detail. |
| Routine | A member's detached copy or their own plan. Ordered days and lines. Optional target load per line, empty until a completed session writes a history-backed suggestion. |
| Session | Draft or completed. Member, local day, optional routine day. Deleted while still a draft after 24 hours without an update. |
| Set | Order, snapshotted exercise name, snapshotted primary muscle, load kg, reps, kind, optional RPE, optional superset, optional rest seconds, optional plate breakdown. |
| Plate breakdown | Bar kg, plates per side, remainder kg. Empty when the calculator was not used. |
| Training preferences | Bar weight, default 10 kg. Load step, default 2.5 kg. |
| Personal record | Derived. Best load, best reps at a load, best Epley estimate. Not stored as a target. |
| Muscle volume | Derived count of completed work sets by snapshotted primary muscle. |
| Follow | From one member to another. Pending, accepted, or rejected. Not to oneself. |
| Session post | One completed session the author published. Withdrawn with its comments and reactions. |
| Launch switch | One product flag, default off. Super admin only. Shared with spec 008. |
| Change set | A file of program templates. Applied by the product. Produced outside it. |
| Deny list | The same confidential terms as spec 006, kept outside the repository. |

Epley, for reps ≥ 1: `load × (1 + reps / 30)`. One decimal place, halves away from zero.

Normalization of an exercise name changes case, collapses whitespace, and treats hyphens as spaces. It does not treat a shared stem as the same exercise.

## 9. Health data and privacy

- **Data involved:** routines, sessions, sets, loads, reps, rest, plates, body weight written from training, preferences, follows, posts, comments, and the share flag. Posts omit loads and measurements. Public pages show catalog templates only, never a member's session.
- **Who can see it:** the member; accepted followers for a published post only, without loads; the group owner for sessions only while sharing is on. Operators see catalog programs and exercises, not member logs. Sharing defaults to off.
- **At rest and in transit:** as 001/NFR-001 and 002/NFR-001.
- **Retention and deletion:** drafts die 24 hours after the last update. Account and member deletion remove these rows. Export includes them before deletion.

## 10. Edge cases and errors

- A program day with no exercises is rejected on import.
- A rep range with low greater than high is rejected.
- Two members starting the same program get two routines.
- The author deleting a post removes comments and reactions.
- A follow of oneself is refused.
- The job deletes only drafts. It never deletes a completed session, including one older than 24 hours.
- A deny-list match names the field in the report and does not print the term.
- The plate calculator is not run for a set the member did not apply it to.
- Weight logged from training on a day that already has a spec 001 weight updates that row rather than refusing.

## 11. Open questions

None. The owner settled these choices in decision 0007 on 2026-12-06, and decision 0014 on 2026-12-08 reversed the accept-before-target rule: detached program copy, 24-hour drafts, completion writes the history-backed target and the next set stays empty, bar starting at 10 kg, rest and plates stored on the session, feed without loads for accepted followers, comments and one reaction without a count, public pages before launch with `noindex`, and only confirmed values after launch.

The load step starts at 2.5 kg so the suggestion written on completion has one defined increase. It is a preference the member can change. Spec 025 labels a training suggestion as not accepted until the member accepts. Completion writes the target from that session's history. It does not fill the next set.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-06 | Written from accepted decision 0007. Status In Review. | Eduardo Almeida |
| 2026-12-06 | Review mitigations: the author can delete a comment, a revoked person needs a new code, follows and comments are rate-limited and escaped, a follow starts from the author's code, deleting one member removes only that member's rows, and the launch switch requires the password again and an audit record. Pages stay reachable before launch because the owner required that; indexing stays off. | Eduardo Almeida |
| 2026-12-06 | A revoked account stays blocked on every code until the author lifts that block, and a new code invalidates the earlier ones. Follow requests have their own rate-limit criterion. AC-011.7 follows AC-011.6. | Eduardo Almeida |
| 2026-12-06 | Rejection is blocked the same way as revocation. Lifting the block accepts only the current code. Schema files come before every task that stores a training row. | Eduardo Almeida |
| 2026-12-06 | NFR-007: every acceptance criterion is proven by a Playwright test through the real screen, API, and Postgres, as AGENTS.md section 9 requires. | Eduardo Almeida |
| 2026-12-06 | Approved by the owner | Eduardo Almeida |
| 2026-12-07 | Done: PR #35 merged as cef180b; every acceptance criterion is green on main through Playwright against Postgres (T-110..T-117 checked, NFR-007 added to the Phase B covers). | Eduardo Almeida |
| 2026-12-18 | Spec 016: sets are composed by taps; AC-004.1 and AC-005.3 start the load stepper at the history or target load instead of an empty input. | Eduardo Almeida |
| 2026-12-11 | FR-005, AC-005.3, and AC-005.4 follow the 2026-12-08 amendment: completion writes the target, and the screen has no accept or dismiss step. | Eduardo Almeida |
| 2026-12-12 | XNU-164: the owner requested activation of the training footer links. FR-015 and AC-015.1 through AC-015.4 add real public catalogs while preserving launch, indexing, sitemap, and privacy controls. | Eduardo Almeida |
| 2026-12-12 | XNU-164: T-030 through T-032 and T-118 pass. Real Postgres browser proofs cover navigation, detail access, retirement, launch, sitemap, privacy, empty states, and mobile/desktop overflow; status returns to Done. | Eduardo Almeida |
| 2026-12-16 | XNU-179: FR-015 lets the two catalogs return the main muscle, the equipment, and the number of days and sets, which the illustrated lists of 005/FR-029 draw. The muscle and the equipment are in the plan the owner approved on 2026-12-16; the days and sets follow the approved bar of plates. | Claude Code for Eduardo Almeida |
| 2026-12-18 | Spec 016 amends this spec: original exercise drawings are allowed, and programs gain goal, level, days per week, and equipment. | Eduardo Almeida |
| 2026-12-19 | FR-002: a routine the member builds becomes the active plan. | Eduardo Almeida |
| 2026-12-22 | Spec 025: a load suggestion is labeled as not accepted until the member accepts. | Grok Build for Eduardo Almeida |
