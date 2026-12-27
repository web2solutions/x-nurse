# Spec 037: Recipe review in the backoffice

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-26
- **Last updated:** 2026-12-27
- **Related:** Linear XNU-405. Specs 003 (backoffice), 020 (diet recipes and menus), 029
  (nutrition experience, FR-033, FR-034, FR-042), 019 (hosted catalog). Decisions 0020 and 0054.

> Owner order, 2026-12-26: the recipe reviewer must be an app in the backoffice, and the
> backoffice must reach every recipe, not only the published ones. Second order, the same day,
> after the approval: the preparation can be edited right there.

## 1. Problem

A catalog recipe is published only after a person reviews it (029/FR-033). That review has no
place in the product. It was done on a standalone page, and an agent copied the answers by hand
into the committed recipe file. Four things follow from that:

- A decision changes nothing by itself. It needs a new file, a new import, and an agent.
- Of the 95 recipes, 25 were read one by one. The other 70 were approved together, with the
  promise of reading them later. No screen lists the ones still to read. 40 of these 70 are in
  the menus of the diets.
- A recipe that breaks a catalog rule is named in the output of the import and is not stored, so
  nobody can open it.
- The reviewer is a name typed in a field, not a person who signed in.

## 2. Goals

- An operator reviews recipes in the backoffice, and the member catalog follows the decision.
- Every recipe is there: published, waiting, to correct, refused, retired, and blocked by a rule.
- The operator decides at a glance: the dish is drawn, its numbers stand beside the limits they
  must respect, and what deserves attention is said first.
- Each decision says who took it, when, about which version of the recipe, and why.
- A small fault in the preparation is fixed where it is found, by the person who found it.
- The 70 recipes approved together get read, and the remaining number is always visible.

## 3. Non-goals

- Editing the name, the diets, the portions, or the foods of a recipe in the backoffice. Such a correction is asked for in a note and arrives with the recipe file.
- Creating a recipe, and reviewing recipes that a member wrote. Those are private to the member.
- Changing the review rules of 029/FR-033, FR-034, and FR-042, or the limits of a diet. The minimums
  stay the same. What changes is only what members see while a new version breaks a rule: the
  version they had (section 10).
- An API or a service of its own. The area is part of the backoffice: its routes are routes of the backoffice API (`/v1/admin`), with the operator session, the role matrix, and the audit of 003.
- Any change to the hosted database. It is written only when the owner turns that on (019/FR-011).

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Catalog editor | Operator who maintains the catalog | See every recipe and decide |
| Super admin | The owner's operator | The same, and the audit of all operators |
| Support, affiliate finance | Other operators | No access |
| Member | Person who uses the nutrition area | Only published recipes, with no trace of the review |

This adds one row to the role matrix of 003 section 6.1:

| Area | Super admin | Catalog editor | Support | Affiliate finance |
| --- | --- | --- | --- | --- |
| Recipe review | Write | Write | — | — |

## 5. User scenarios

### Scenario 1: read the recipes approved together

1. The operator opens Receitas in the backoffice and sees that 70 are to read again.
2. The first one is open: the plate, the foods, the numbers, the steps, and what to look at.
3. The operator approves it. The number falls to 69 and the next one opens.
4. The operator leaves. On returning, the same filter opens on the next recipe to read.

### Scenario 2: ask for a correction

1. The preparation does not say that the salmon values are of raw food.
2. The operator chooses Corrigir, writes that, and saves.
3. The recipe leaves the list to read and enters the list to correct, with the note.
4. A corrected version arrives with the recipe file. It waits for review, and the operator sees
   what changed since the version that was read.

### Scenario 3: fix the preparation

1. A step does not say that the salmon is raw, and another one lacks its time.
2. The operator opens the preparation, changes the first step, and gives the other its minutes.
3. The operator saves and approves. Members read the new preparation.

### Scenario 4: refuse a recipe that members see

1. The operator chooses Recusar on a recipe that is in two menus.
2. Before confirming, the screen names both menu days and offers dishes that can take the place.
3. The operator picks one for each day and confirms.
4. Members no longer find the recipe. Both menu days stay complete.

### Scenario 5: bring a recipe back

1. The operator filters by refused, opens a recipe, reads the reason, and approves it.
2. Members find it again.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | The backoffice has an area named Receitas, in the group Conteúdo, for the roles of section 4. The backend refuses every other role and every customer account, on reads and on writes. | Must |
| FR-002 | The area holds every catalog recipe, in every state of section 8, and says of each one whether members see it. A recipe that the import refuses for a rule of 029 or for a missing food is kept there with the reason. | Must |
| FR-003 | The operator finds a recipe by a part of its name or of a food, without regard to accents or case, and filters by state, occasion, and diet. Each state shows how many recipes it has. The filters and the open recipe are in the address, so a reload or a shared link opens the same view. | Must |
| FR-004 | One recipe is open at a time, with: the plate drawn from its foods and grams; the foods and grams of one portion and of the whole recipe; energy, protein, carbohydrate, fat, fiber, and sodium of one portion; the occasion, the diets, and the Atkins phase; and the steps with their minutes. A value that some food lacks says so and is never shown as zero. | Must |
| FR-005 | Each number that has a limit is shown against it: the minimum energy of the occasion (029/FR-034), and the carbohydrate and sodium limits of each diet of the recipe. The screen says which one is close, within 10% of the limit, and which one is broken. | Must |
| FR-006 | What deserves attention comes before the numbers: a rule that the recipe breaks, a value close to a limit, a food without a known value, and the notes already written about it. The points listed in `recipes.md` of 029 enter as the first notes of their recipes. | Must |
| FR-007 | The operator approves, asks for a correction, or refuses. A correction and a refusal need a note of 3 to 1,000 characters. The effect of each decision is in section 8. | Must |
| FR-008 | A recipe that breaks a rule cannot be approved. The screen names the rule and what breaks it. | Must |
| FR-009 | Approving and asking for a correction are saved at once, say what was saved, and can be undone for six seconds on the screen. The server accepts that undo for up to 15 seconds after the decision, so that a slow connection does not lose it, and refuses it later. After saving, the next recipe of the current filter opens. | Must |
| FR-010 | A refusal asks for confirmation. When members see the recipe, the confirmation first names each menu day that uses it and how many recipes each of its diets keeps. | Must |
| FR-011 | For each menu day that would lose the recipe, the confirmation offers published recipes of the same occasion and diet that keep the day inside 029/FR-042, and the operator may choose one. A day left without a choice is shown to members as in review until it is complete again. | Should |
| FR-012 | A refusal that would leave a diet without any published recipe is not accepted, and the screen names the diet. | Must |
| FR-013 | The reviewer is the operator who is signed in. No field asks for a name. | Must |
| FR-014 | Each recipe keeps its history: every decision with the operator, the date and time, the note, and the version that was read. A decision is never edited. A new one is added after it. | Must |
| FR-015 | Each decision, each undo, and each replaced menu dish enters the audit of 003/FR-018, with the state before and after. | Must |
| FR-016 | A decision applies only to the version that the operator had on the screen. If the recipe or its state changed meanwhile, the decision is not saved, and the screen shows what changed. | Must |
| FR-017 | After an operator decided about a recipe, or saved an edited preparation of it (FR-027), the import never changes the state of that recipe on its own. When the file brings the same version, nothing changes. When it brings another version, members keep the version that they had, approved or to read again, and the new one waits for review beside it, with the differences marked. A recipe that members did not see stays out of the member catalog until it is approved. | Must |
| FR-018 | Until an operator decides about a recipe or edits it, the review written in the file counts: read one by one is approved, and approved together is to read again. Both stay published, as the owner ordered on 2026-12-25. | Must |
| FR-019 | A recipe that left the file is retired. If the last decision of an operator was to approve it, it stays published. The import reports each recipe whose state differs from what the file asks for. | Must |
| FR-020 | A recipe is never deleted. When it leaves the catalog, the diary keeps its entries, a planned meal keeps its foods, and an old link still opens it, as today (029/T-021). | Must |
| FR-021 | A decision reaches the member lists, the dishes that Agora and Semana suggest, the menus, and the suggestions of spec 025 on their next read. Public pages that change follow 003/FR-029. | Must |
| FR-022 | No member response has the state of the review, a note, or the name of a reviewer. | Must |
| FR-023 | The fixed texts exist in Portuguese and English (003/FR-023). Recipes and notes stay in the language they were written in. | Must |
| FR-024 | The whole review can be done with the keyboard: move between recipes, decide, write the note, and undo. The keys are shown on the screen, and they do nothing while a text field has the focus. | Should |
| FR-025 | The operator edits the preparation of a recipe where it is read: the text and the minutes of each step, their order, new steps, and removed steps. The rest of the recipe stays as it is. | Must |
| FR-026 | While the preparation is edited, a food that no step names is pointed out before it is saved. | Must |
| FR-027 | An edited preparation is a new version, with the operator who wrote it. It is saved to wait for review, or saved and approved in one action. Until it is approved, members keep the version they had. | Must |
| FR-028 | A preparation has from 1 to 12 steps of 3 to 400 characters. A step has no time, or from 1 to 1,440 whole minutes. | Must |

### Acceptance criteria

- **AC-001.1** — Given a support operator, when they open the address of Receitas, then they see access denied, and the backend refuses the read and the write. Given a customer account, then the backend refuses both.
- **AC-002.1** — Given one recipe in each state of section 8, when a catalog editor opens Receitas, then all of them are found, and each one says whether members see it.
- **AC-002.2** — Given a file with a recipe below the minimum energy, when the import runs, then the recipe is in Receitas as blocked, with the rule and the value, and members do not find it. When members already see an earlier version of it, they keep that version (section 10).
- **AC-003.1** — Given a recipe with Brócolis, when the operator searches for "brocolis", then it is found. When the page is reloaded, then the same search and the same recipe are open.
- **AC-004.1** — Given a recipe that yields two portions, when it is opened, then the plate and the numbers are those of one portion, and the grams of the whole recipe are stated.
- **AC-004.2** — Given a recipe with a food without a known fiber value, when it is opened, then the fiber names that food and is not zero.
- **AC-005.1** — Given a Cetogênica recipe with 9.5 g of carbohydrate for a limit of 10 g, when it is opened, then the screen says that it is close to the limit.
- **AC-006.1** — Given a recipe listed in `recipes.md` of 029 as one to look at, when it is opened, then that point is shown before the numbers.
- **AC-007.1** — Given a recipe that waits for review, when the operator approves it, then a member finds it.
- **AC-007.2** — Given a published recipe, when the operator asks for a correction with a note, then it is listed as to correct with the note, and members still see it.
- **AC-007.3** — Given an empty note, when the operator asks for a correction or refuses, then nothing is saved and the screen asks for the note. The backend refuses it too.
- **AC-008.1** — Given a blocked recipe, when an approval is sent, then it is refused with the name of the rule.
- **AC-009.1** — Given the filter to read again, when the operator approves a recipe, then the number falls by one and the next recipe opens. When they undo in time, then the recipe has its previous state and the number returns.
- **AC-010.1** — Given a published recipe in two menu days, when the operator chooses to refuse it, then both days and the recipes left in each diet are named before anything is saved. When they cancel, then nothing changed.
- **AC-011.1** — Given that refusal, when the operator chooses a dish for one day and none for the other, then the first menu shows the new dish, and the second one says that it is in review.
- **AC-012.1** — Given the last published recipe of a diet, when the operator refuses it, then the refusal is not accepted and names the diet.
- **AC-013.1** — Given a signed-in catalog editor, when they decide about a recipe, then the history names that operator, no field asked for a name, and a name sent in the request is ignored.
- **AC-014.1** — Given a recipe that was refused and then approved, when its history is opened, then both decisions are there with the operator, the time, the note, and the version.
- **AC-015.1** — Given a refusal with a replaced dish, when a super admin opens the audit, then both changes are there with the state before and after.
- **AC-016.1** — Given two operators with the same recipe open, when the first one refuses it and the second one approves it, then the approval is not saved, and the second screen shows the refusal.
- **AC-017.1** — Given a refused recipe, when the import runs with the same file, then it stays refused.
- **AC-017.2** — Given an approved recipe, when the import brings it with other grams, then members see the approved grams, and Receitas shows the new version to review with the change marked. When it is approved, then members see the new grams.
- **AC-018.1** — Given a new database with the committed catalog, when Receitas opens, then each recipe that the file says was read one by one is approved, every other one is to read again, and members find the 95.
- **AC-019.1** — Given an approved recipe, when the import runs with a file without it, then members still find it, and the import names it as a difference.
- **AC-020.1** — Given a member who logged and planned a recipe, when it is refused, then the diary and the plan keep the foods, and the link opens the recipe.
- **AC-021.1** — Given a dish that Agora suggests, when it is refused, then the next read of Agora does not suggest it.
- **AC-022.1** — Given a reviewed recipe with a note, when a member reads the list and the recipe, then neither response has the state, the note, or the reviewer.
- **AC-023.1** — Given Portuguese, when the operator changes to English, then the fixed texts change and the recipe does not.
- **AC-024.1** — Given the keyboard alone, when the operator approves one recipe, corrects the next with a note, and undoes it, then each step works, and typing the note triggers no decision.
- **AC-025.1** — Given an open recipe, when the operator changes a step, adds one, moves it, and removes another, and saves and approves, then a member reads exactly those steps.
- **AC-026.1** — Given an open preparation, when the operator removes the only step that names a food, then the screen names that food before anything is saved, and approving is not possible.
- **AC-027.1** — Given a published recipe, when an edited preparation is saved without approval, then members keep the earlier one, and the recipe waits for review with the operator who wrote it.
- **AC-027.2** — Given an edited and approved preparation, when the import runs with the same file, then the edited one stays.
- **AC-028.1** — Given an empty step, or a preparation without steps, when it is sent, then it is refused with the name of the field, and nothing changes.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | Fast to go through | With 500 recipes, the next recipe is on the screen within 1 second of a decision on the end-to-end environment |
| NFR-002 | Usable on a laptop and on a phone | At 1280 px the plate, the points to look at, and the three decisions are visible without scrolling. At 375 px there is no side scroll |
| NFR-003 | Accessible | WCAG 2.1 AA. State, limit, and difference are never told by color alone. The plate has a text equivalent |
| NFR-004 | Proven on the real product | Each acceptance criterion passes through the real screen, API, and Postgres |
| NFR-005 | Safe writes | The state, the history, the menu, and the audit are saved together or not at all |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Version | The content of a recipe that a person can read: name, occasion, portions, diets, phase, foods and grams, and steps. Any change of these makes another version |
| Decision | What an operator chose about one version: approve, correct, or refuse, with a note |
| Published | Members find the recipe in lists, menus, and suggestions |

| State | Meaning | Members see it |
| --- | --- | --- |
| Aguarda revisão | No person decided about this version | No, or the version that they had before (FR-017, FR-027) |
| Reler | Published by the owner's order for the whole set, and not read one by one | Yes |
| Aprovada | An operator approved this version, or the file says that it was read one by one | Yes |
| Corrigir | An operator asked for a change | As before the request |
| Recusada | An operator refused it | No |
| Retirada | It left the file, and no operator had approved it | No |
| Bloqueada | It waits, and it breaks a rule of 029 or names a food that the catalog lacks. A published recipe that comes to break one keeps its state (section 10) | No, or the version that they had before |

Any state may receive a new decision, except that Bloqueada cannot be approved.

## 9. Health data and privacy

- **Data involved:** no member data and no health data. The name of the operator who decided is
  personal data of an operator.
- **Who can see it:** super admins and catalog editors, in the history and in the audit. Members
  never see it (FR-022).
- **Retention and deletion:** history and audit follow the retention of the audit in 002. A
  deactivated operator stays named in them, as in the rest of the backoffice.

## 10. Edge cases and errors

- The session ends while a note is being written: the note stays on the screen, and it is saved
  only after the operator signs in and confirms.
- The connection fails while a decision is saved: the recipe keeps its previous state on the
  screen, the note is kept, and the operator can try again. Sending twice records one decision.
- A filter has no recipe left: the screen says so and offers the next state that has one.
- The file brings a new version of a published recipe, and it breaks a rule: the new version waits,
  blocked, and members keep the version they had.
- A food of a published recipe leaves the food catalog: the recipe becomes a point to look at. It
  is not hidden on its own.
- The rules or the limits of a diet change: published recipes that break the new ones are shown as
  points to look at. The import does not hide a version that members already see.
- Two operators edit the same preparation: the second one to save is told that the recipe changed,
  and the text they wrote stays on the screen (FR-016).
- A step names a food, and its removal leaves that food without a step: the rule of the steps
  (029/FR-033) blocks the approval and names the food.
- The connection fails while an undo is sent: the screen says that nothing was undone, and offers it
  again while the server still accepts it (FR-009).
- A menu day cannot be offered for a time: the dish that an operator chose for it is kept, and comes
  back with the day (FR-011).
- An undo comes after another operator decided: the undo is not accepted (FR-016).
- An undo comes after the time of FR-009: the undo is not accepted, and the screen shows the current state.
- The hosted database is not refreshed: the area does not work there until the owner turns the
  refresh on (019/FR-011). No step of this spec turns it on.

### Changes to other specs

They take effect when this spec is approved, and the first task writes them in each spec.

| Spec | Today | Change |
| --- | --- | --- |
| 003/FR-022 | Every change asks for confirmation, and a destructive one asks to type the name | In this area, approve and correct are saved at once and can be undone within the times of FR-009. A refusal asks for confirmation without typing, because approving brings the recipe back |
| 003 section 6.1 | No row for recipes | The row of section 4 |
| 020/FR-014, 029/T-022 | The import writes the recipes of the file and retires the others | FR-017, FR-018, and FR-019 |
| 029/FR-034, AC-034.1 | A recipe below the minimum energy is not published | The same for the new version. Members keep the version they already see (section 10) |
| 029/T-024 | Review on a standalone page and in the file | Review in the backoffice. The standalone page is no longer used |

## 11. Open questions

None is left open. Each default below is part of the approval, and the owner can reverse any of
them.

| Question | Default | Why |
| --- | --- | --- |
| Do members keep seeing a recipe that is to correct? | Yes | Hiding it would break menu days for a small correction. A recipe that should not be seen is refused |
| Do the 70 recipes approved together stay published while they are read? | Yes | It is the owner's order of 2026-12-25 |
| Which one wins, the file or the backoffice? | The backoffice, for each version that was read | A new import must not undo what a person decided |
| What can the operator edit? | The preparation | It is the owner's second order. Foods and grams change diets and menus, so they come with the file |
| Does refusing offer another dish for the menu? | Yes (FR-011) | 62 of the 95 recipes are in a menu, so most refusals would leave a day incomplete |
| Does support read this area? | No | It is the rule that Alimentos has today |

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-26 | Created, In Review | Claude Code for Eduardo Almeida |
| 2026-12-26 | Approved by the owner with every default of section 11 | Eduardo Almeida |
| 2026-12-26 | Amended by order of the owner: the preparation is edited in the backoffice (FR-025 to FR-028). Salt was considered and left out by the owner | Claude Code for Eduardo Almeida |
| 2026-12-26 | The owner states that the reviewer has no API of its own, because it is part of the backoffice (section 3) | Claude Code for Eduardo Almeida |
| 2026-12-26 | FR-009 states the bound of the undo on the server, which the plan already had. The six seconds on the screen do not change | Claude Code for Eduardo Almeida |
| 2026-12-27 | A new version of a published recipe that breaks a rule waits, and members keep the one they had (section 3, AC-002.2, section 10, and 029/FR-034). The owner was asked: "Se a versão nova de uma receita publicada quebra o mínimo, os membros ficam com a antiga?". The three answers offered were "Aprovo, 037 Done" (record the approval of the rule and of 037 as Done), "Aprovo só a regra" (037 returns to Implementing), and "Esconder a receita" (hide it from members). Claude Code recommended keeping the earlier version. The owner answered in free text: "arrume tudo e termine". It was read as the first answer | Claude Code for Eduardo Almeida |
| 2026-12-27 | Done, by that same answer. Pull request 340 is merged only with green CI | Claude Code for Eduardo Almeida |
