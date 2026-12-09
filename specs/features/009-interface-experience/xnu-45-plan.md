# Plan 009: Shared identity and public typography slice

- **Spec:** [spec.md](spec.md) (Implementing, owner approved)
- **Status:** Approved presentation slice, coordinated through XNU-45
- **Author:** Codex
- **Last updated:** 2026-12-09

## 1. Constitution check

Spec 009 authorizes presentation changes without changing domain behavior. This slice
follows 009/T-002, 009/T-003 and 009/T-009. Linear XNU-45 owns shared components;
this plan does not close its unverified dialog, form, toast or masked-field scope.
No schema, personal-data access, source content or feature behavior changes. Existing
exports remain compatible. Architecture and identity follow accepted decisions 0008
and 0017; 0017 is maintained by the coordinating agent, not duplicated here.

## 2. Approach

Use the existing shared stylesheet exported by `@x-nurse/ui/styles.css` to retain
the dark surface family and set the official identity blue to `#4265f9`. Provide
readable semantic text and focus variants: identity graphics and filled actions
are different contrast contexts. Preserve every existing component property and
utility class. White action text on the official blue is measured, not assumed;
hover and focus colors receive their own checks.

On the public site, use actual self-hosted Inter for reading and controls, Orbitron
for the wordmark and short display headings. Distinct font-loader variable names
avoid circular theme aliases. Keep dense subheadings and long editorial headings
in the reading face. Set line heights, wrapping and text sizing that survive
Portuguese accents, narrow screens and enlarged text. Guide-specific compositions
and `guide-*` classes belong to the separate guide lane.

## 3. Requirement coverage

| Requirement | Design element | Verification |
| --- | --- | --- |
| 009/FR-001, 009/AC-001.1 | Shared official blue and unchanged dark surfaces | Actual computed styles on public and customer screens |
| 009/FR-003, 009/AC-003.1, 009/AC-012.2 | Compatible shared action, text and focus semantics | Keyboard focus and equivalent primary action colors |
| 009/NFR-001 | Readable typography, text contrast and reflow | Loaded-font evidence, AA contrast, 390/1024/1440 widths and 200% text resizing |
| 009/NFR-005 | Existing real API/catalog reads | Playwright real site/API/isolated Postgres, no mocked responses |

## 4. Data model

No schema, migrations, seeds, records or contracts change. Existing page requests
continue to read the real API and database.

## 5. Interfaces and contracts

Shared CSS tokens and existing component exports remain usable by public, customer,
operator and model consumers. No prop or route changes. Self-hosted font assets
remain versioned and require no external font request.

## 6. Security and privacy

Presentation does not change authorization or introduce storage. Tests use the
existing isolated real-stack harness and reserved offsets 1150–1159. Never test
against the shared development database.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Official blue fails small-text contrast on dark cards | A separate readable primary-text token retains existing text-primary utility compatibility. |
| Font loader collides with theme variables | Distinct loader aliases, with actual font loading and rendered-family assertions. |
| Enlarged display type clips content | Test all target widths and 200% text resizing; repair wrapping without hiding overflow. |
| Shared tokens regress another surface | Retain APIs and run the customer primary-action regression in addition to public checks. |
| Parallel guide changes conflict | Own only shared CSS and public globals/layout/fonts; guide classes remain separate. |

## 8. Decisions

[0008](../../decisions/0008-shared-interface-composition.md) defines shared composition;
decision 0017 defines current identity and typography. The parent delivery change
supplies decision 0017; this change depends on it before merge.

## 9. Rollout

No migration or flag. Land through a reviewed PR with real-stack CI green. Rollback
is the stylesheet/layout change; no user data needs reversal. This slice does not
declare spec 009 or the broader XNU-45 issue complete.
