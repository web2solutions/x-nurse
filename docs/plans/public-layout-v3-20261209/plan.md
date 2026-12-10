# Plan: Public layout v3

- **Specs:**
  - [005 public website](../../../specs/features/005-public-site/spec.md) (Approved)
  - [009 interface experience](../../../specs/features/009-interface-experience/spec.md) (Implementing)
- **Status:** Approved by owner instruction, 2026-12-09. Delivered in five pull requests, listed in section 3. No gap-matrix item is open.
- **Owner lane:** XNU-52 (product guide) and XNU-53 (home, catalog, utilities).
- **Takes over from:**
  - the design-delivery plan of 2026-12-09 (`../design-delivery-2026-12-09/`);
  - the public home and catalog plan (`../public-home-catalog-20261209/`).
- **Last updated:** 2026-12-09

## 1. Goal and rule

This plan brings the public site up to the published guide data. It also adds the patterns of the reference
guide sites that the product lacked.

The owner set one rule: **no feature or piece of information is removed; work only improves and adds.**

Every pull request in this plan keeps all of the following:
- every rendered field and section id;
- the inventory and sign-up CTAs;
- the informational notice, JSON-LD and breadcrumb;
- related products;
- the empty and not-found states;
- the coming-soon page.

## 2. Invariants (unchanged from earlier plans)

| Invariant | How it is kept |
| --- | --- |
| Neutrality | No reference or source name on a public surface. The list index added in W6 goes through the same `PublicNameGuard` as the product read. |
| No commerce | No price, cart or buy action. Combination and comparison views link only to catalog pages. |
| Local calculators | All calculators run in the browser. The share link uses only the URL fragment. The compare tray uses `localStorage`. A cited dose never fills a calculator (009/AC-010.1). On the home, the dose lab starts at a neutral example. |
| No fabricated data | Charts read typed fields only. Models (half-life levels, accumulation) are labelled "Modelo calculado — não é medição" and have a table next to them. Sections with no data are omitted. |
| Rendering safety | Markdown stays sanitized. Reduced motion is respected (beads, transitions). Keyboard use works. Every visual has a text or table equivalent. |
| Clinical gate | No personal recommendation (XNU-104). The guides are educational and say so. |

## 3. Waves and delivery

| Wave | Pull request | Scope |
| --- | --- | --- |
| W1–W5 | #99 | Product page. Section index with scrollspy, share/print, at-a-glance tiles, evidence and safety ladders, science-vs-community card, review metadata, sequence beads, technical IDs, blend picker, cited syringe card (G26 fix), dose matrix and spectrum, calculator upgrade (slider, 30/50/100 U syringe, scenarios, fragment share link), safety board, route matrix, timing strip, cycle strip and local `.ics` planner, both effects timelines, mechanism term chain, benefits by study type, half-life model, discard date, combination network, reference list with DOI/PubMed links. Widgets ship from `@x-nurse/ui/guide`. |
| W6 | #100 | Catalog: wide search (synonyms, CAS, class, mechanism), sort, URL facets, count tiles, richer cards, grid/table view with an A–Z index. The public list gains a guarded `index` per product. |
| W7 | #103 (stacked on #100) | Comparison page and compare tray, `/guia`, `/guia/reconstituicao`, `/glossario`, six working calculators. Header, footer and sitemap links. |
| W8 | #104 (stacked on #103) | Home: dose lab (H1), sequence beads (H2), goal finder (H3), tools grid (H4). Product URLs in the sitemap. Visual audit. This document and the 009 matrix update. |
| W9 | this PR (#99 merged with #104) | G20 FAQ topic chips and a six-question preview (a linked question still opens), G11 body map with front/back views, rotation order and the stated needle angle, G23 compare toggle and pair links on the product page. The home beads reuse the shared residue classes from `@x-nurse/ui/guide`. |

## 4. Gap matrix status

Codes:
- G = product page
- C = catalog
- P = new pages
- K = calculators
- H = home

| Item | Status | Note |
| --- | --- | --- |
| G1–G10, G12–G19, G21, G22, G24–G26 | Delivered (#99) | — |
| G11 SVG body map | Delivered (W9) | Same component, labels, status message and caption. Sites, angles and rotation come only from the published text. |
| G20 FAQ topic chips | Delivered (W9) | The existing search, deep link and copy are kept. |
| G23 compare CTA on the product page | Delivered (W9) | Toggle and tray on the sheet, plus links to each same-category pair. |
| C1–C6, C8 | Delivered (#100) | — |
| C7 compare tray | Delivered (#103) | — |
| P1–P4 | Delivered (#103) | — |
| K1–K4 | Delivered (#103) | — |
| K5 automatic syringe | Delivered (#99) | — |
| H1–H4 | Delivered (this PR) | — |
| Product URLs in the sitemap | Delivered (this PR) | — |

The plan also left out some items: affiliate and buy boxes, outcome projections, the effectiveness radar, community polls, and Ask AI. They stay out because they need invented data, commerce or a backend that does not exist.

## 5. Verification per wave

- `vitest run` with the 99% line gate, `tsc` for root and site, and `eslint .`.
- `pnpm e2e --workers=1` on the isolated database.
  - The public specs, plus one spec per wave: `public-layout-v3-w7`, `public-layout-v3-w8`, `public-layout-v3-w9`.
  - On a loaded machine, the parallel default can time out in `next dev`. Run serially.
- Browser checks at 1440, 1024 and 390 px. Also 390 px with 200% text for the new pages. The W8 audit found no horizontal overflow on home, catalog grid and table, product, comparison, calculators, guide, reconstitution guide, glossary or coming-soon.

## 6. Changed e2e expectations

The old assertions measured placeholders that are now real. Their substance is kept:
- `/calculadoras`: "Em breve" was 3 and is now 0. The test now checks that the three tools work.
- Footer: "Em breve" was 7 and is now 5, because Guia and Glossário are real pages.
