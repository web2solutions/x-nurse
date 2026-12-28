# Plan 032: Language English and Portuguese

- **Spec:** [spec.md](spec.md) (must be `Approved`)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-28

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec is Approved by the owner on 2026-12-25 |
| II. Spec is source of truth | Pass | Plan covers only spec 032 |
| III. Testable requirements | Pass | Each AC is Given/When/Then |
| IV. Traceability | Pass | Tasks name 032/FR and 032/AC |
| V. Explicit uncertainty | Pass | Section 11 is empty |
| VI. Health data is sensitive | Pass | Language switch rewrites no health record |
| VII. Simplicity | Pass | Reuse `packages/i18n`; site language stays in the address |
| VIII. Decisions are recorded | Pass | Decision 0061 |
| IX. Public artifacts stay neutral | Pass | No external product is named |

## 2. Approach

`packages/i18n` already holds `en` and `pt`. The customer app gains a locale provider. The shell selector writes the account preference when signed in, and a device preference when signed out. `apps/web/src/format.ts` and the professional `EnglishFormat` read the active locale. `document.documentElement.lang` follows it.

The site restores `/en/...` and `/pt/...`. The header switch replaces the prefix and keeps the rest of the path. First visit without a prefix follows the browser language and falls back to English. No language cookie.

The public path mapper must round-trip the actual filesystem route names. The
reconstitution guide lives at `/guia/reconstituicao`; both language addresses use
`/guide/reconstitution`. Regression verification checks the mapper, the real guide
response, canonical and alternate links, and sitemap entries (032/FR-004, FR-006;
XNU-522). A typo in either mapping direction must not create a second public path.

Fixed strings move into locale tables. Entered text is rendered as stored.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | Shell selector; locale provider | Playwright AC-001.1, AC-001.2 |
| FR-002 | Account preference; device preference | Playwright AC-002.1, AC-002.2 |
| FR-003 | Copy tables; formatters; `lang` | Playwright AC-003.1, AC-003.2 |
| FR-004 | Site language prefix and header switch | Playwright AC-004.1 |
| FR-005 | Browser language; no cookie | Playwright AC-005.1 |
| FR-006 | Canonical and hreflang | Playwright AC-006.1 |
| FR-007 | Fallback for a missing string | Playwright AC-007.1 |
| FR-008 | Session kept across switch | Playwright AC-008.1 |

## 4. Data model

- Customer account gains a language preference: `en` or `pt`, default `pt`.
- Unknown stored values read as `pt`.
- No health table changes.

## 5. Interfaces and contracts

- `GET`/`PUT` of the signed-in account language, authorized by the customer session.
- Site routes under `/en` and `/pt`.
- Shell control with accessible name in the active language.

## 6. Security and privacy

The preference is not health data. The write requires the customer session. The site sets no language cookie.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Partial translation leaves mixed screens | FR-003 requires every customer screen; e2e covers Hoje, the clinic, and one site catalog |
| Site cookie returns | FR-005 and 005/FR-024 |
| Existing e2e expects one language | Suites assert the active locale; default remains Portuguese for the customer area |

## 8. Decisions

- [0061](../../decisions/0061-bilingual-site-and-customer-area.md)

## 9. Rollout

No feature flag. Existing accounts without a preference open in Portuguese.
