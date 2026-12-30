# Amendment to spec 005: home page editorial and living hero

- **Status:** Approved by Eduardo Almeida on 2026-12-30
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-30
- **Related:** [spec 005](spec.md) (FR-001, FR-002, FR-027, FR-032, FR-034), [spec 032](../032-language-en-pt/spec.md), [spec 039](../039-static-site-and-read-cache/spec.md), [decision 0026](../../decisions/0026-domain-scenes.md), [decision 0085](../../decisions/0085-home-scene.md), XNU-555
- **Layout prototype:** removed when the page was delivered; it stays in the history of this branch (`docs/layouts/home-hero-v1`).

Requirement numbers start at FR-050 and NFR-015. FR-038 to FR-049 and NFR-011 to NFR-014 are held by the
open amendment of XNU-552, which this one neither changes nor depends on.

## 1. Problem

Measured on 2026-12-30 with the complete seed, in a window of 1280×800.

| What the visitor finds | Cause |
| --- | --- |
| The hero has no food, no exercise, and no program, although 447 foods, 152 exercises, and 4 programs are published. The title says "treino e nutrição". | FR-027 asks for a map of six compound catalogs only. The page loads the nine catalogs, and the map discards three. |
| Food first appears about 3,200 px down, as one small card among tools. | FR-027 orders the page with compounds first and every other page after. |
| The page is 8,102 px tall. The compound catalogs appear in the hero and again in a section of 1,493 px. The list of 18 apps takes 2,619 px. | Each block was added on its own. No block has the task of telling the story. |
| The art is line icons in hexagons. It does not move and does not answer to the visitor. | The scenes of decision 0026 were made for guides, lists, and item pages, never for the home page. |
| A search for an exercise or a program finds nothing. | The search index has foods, compounds, and stacks, and no training record. |
| "Controle de danos" shows 70 records, and the center of the map says 499. | 70 counts the records with that use, and part of them is also counted in another catalog. |

The product joins what a person eats, takes, and trains in one record. No part of the page says that.

## 2. Goals

- In five seconds, the visitor understands that food, compounds, and training live in one place.
- The nine published catalogs are visible in the first screen, foods included.
- The first screen is alive: real objects, which answer to the choice of the visitor.
- The page tells one story, in at most 5,200 px at 1280 px wide.

## 3. Non-goals

- A human figure in the hero. That asset belongs to XNU-552 and has no approved look.
- New photographs, paid 3D generation, or a new 3D library.
- A change to the lists, guides, item pages, header, or footer.
- A change to the counts or to the rules of any catalog.

## 4. Requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-050 | The home page opens with one sentence that holds three choices: what the visitor eats, takes, and trains. Portuguese: "O que você come, toma e treina. Um só coach." English: "What you eat, take, and train. One coach." Each verb is a control. The choice brings its objects to the front, takes its color, and marks its catalogs in the map. "Eat" is the first choice. | Must |
| FR-051 | The opening shows a scene with a served plate, compounds in their published forms, and training equipment. The three groups are always in the picture; the chosen one is in front. A label on an object names a published record or catalog and one published fact. No label and no object shows a dose. | Must |
| FR-052 | The first screen has a map of every catalog with a published item, each one a link with its live count (FR-034), in three groups: eat (foods), take (peptides, supplements, steroids, SARMs, stacks, Controle de danos), and train (exercises and programs). The page shows no sum of the catalogs, because a record can be in two of them. | Must |
| FR-053 | After the opening, the page follows this order, and each block has one task: (1) eat: choose foods and see the plate and its nutrients; (2) take: the compound catalogs in one block, with one real sheet opened; (3) train: the muscle groups on the body, with the exercises and programs of the chosen one; (4) the day: how the three meet in the free app; (5) tools: calculators, comparison, reconstitution, and glossary; (6) questions and sign-up. Every page and app linked today stays linked. | Must |
| FR-054 | The search of the site finds published exercises and programs, by the names in the two languages of the site when they exist. | Must |
| FR-055 | The opening is born complete. Movement starts only from a choice or a pointer of the visitor, or as a slow idle movement that a visible control pauses. | Must |

Changes to approved requirements:

- **FR-027:** the opening map covers every published catalog, and foods open the page. This replaces "sells the
  published compound catalogs first" and "opens with an illustrated map of the peptide, steroid, SARM, supplement,
  supply, and stack catalogs". The four roles, the affirmative copy, and the ban on harm terms stay.
- **FR-032:** the first screen of the home page shows the title, the search, the scene, and the map of FR-052.
- **AC-027.1:** the order of the sections is the one of FR-053.

## 5. Acceptance criteria

- **AC-050.1** — Given the home page, when it opens, then the sentence is the only `h1`, "come" is the pressed control, and the plate is in front.
- **AC-050.2** — Given the opening, when the visitor chooses "toma" or "treina" by pointer, touch, or keyboard, then that control is pressed, its catalogs are marked, and the scene brings its objects to the front.
- **AC-051.1** — Given a published food named in a label, when an operator changes its value, then the next version of the page shows the new value.
- **AC-051.2** — Given a record named in a label that is archived, when the page is generated again, then a published record of the same catalog takes its place, or the label is absent.
- **AC-051.3** — Given the three choices, when their labels are read, then none has a dose, an amount to take, or a promised result.
- **AC-052.1** — Given the complete seed, when the page opens at 1280×800, then nine catalogs are visible without scrolling, foods first, each with the count of its list.
- **AC-052.2** — Given a catalog without a published item, when the page opens, then the map omits it, and the other groups keep their place.
- **AC-053.1** — Given the home page, when it is read from top to bottom, then the blocks follow FR-053, and every page and app linked before this amendment is still linked.
- **AC-053.2** — Given the eat block, when the visitor adds a published food, then the plate and the four totals change, and nothing is stored.
- **AC-053.3** — Given the train block, when the visitor chooses a muscle group, then the body lights it, and the exercises shown belong to it.
- **AC-054.1** — Given a published exercise, when its name is searched, then it is suggested, and it opens its page.
- **AC-055.1** — Given a visitor who asks for reduced motion or data saving, or a browser without WebGL, when the page opens, then the finished picture of each choice is shown, every link and count works, and nothing moves.
- **AC-055.2** — Given a stopped program (NFR-001), when the page is fetched, then the sentence, the map with its counts, the picture, and every link are in the HTML.
- **AC-055.3** — Given a 390 px wide screen, when the page opens, then nothing scrolls sideways, the plate appears in the first screen, and the page scrolls when a finger moves up over the scene.

| ID | Requirement | How it is checked |
| --- | --- | --- |
| NFR-015 | The scene does not delay the page. No 3D program is requested before the largest element is painted, and it adds at most 260 KB compressed. NFR-002 stays: LCP under 1.8 s and CLS under 0.05. | Network and trace test on the production build |
| NFR-016 | The home page has at most two live WebGL contexts and draws nothing while the scene is out of view or the tab is hidden. | Browser test |
| NFR-017 | The page is at most 5,200 px tall at 1280 px wide with the complete seed. | Browser test |

## 6. Edge cases

- Every compound catalog is empty: "toma" stays in the sentence as text, not as a control, and the map omits the group.
- The browser loses the WebGL context: the finished picture returns, with the same choice.
- A name too long for a label is cut with the full name in the accessible text of its link in the map.
- A count that changes while the page is open does not move the map (FR-034).
- The two appearances (030) and the enlarged text of 009/NFR-001 keep contrast and reflow.

## 7. Defaults chosen

The owner may reverse any of them; none blocks the work.

| Default | Reason |
| --- | --- |
| Foods are the first choice. | The owner named their absence. It is also the subject every visitor knows. |
| The hero has objects, not a person. | The human of XNU-552 was rejected on 2026-12-30 and stays apart. |
| The body appears once, in the train block, with the anatomical model already approved. | It loads only near the screen, because its file has 2.7 MB. |
| "Controle de danos" stays in the "take" group under its official name, without harm terms (AC-027.3). | FR-027 decides the copy of this page. |
| The scene does not change choice by itself. | A picture that changes alone competes with reading and needs a pause (WCAG 2.2.2). |

## 8. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-30 | First version. The owner asked on 2026-12-30 for a new editorial of the home page, a new hero, more illustration with life, a touch of WebGL, and foods in the hero (XNU-555) | Claude Code for Eduardo Almeida |
