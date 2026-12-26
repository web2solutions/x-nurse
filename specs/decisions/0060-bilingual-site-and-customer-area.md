# 0060: Site and customer area speak English and Portuguese

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 032-language-en-pt, 005-public-site, 001-mvp-domain, 033-professional-clinic

## Context

Decision 0027 made the product English-only on 2026-12-17. The signed-in customer area and the published site today render Portuguese (`pt-BR`). The professional dashboard is Portuguese. The patient list and the patient chart are English. On 2026-12-25 the owner decided that the product offers English and Portuguese, and that the person chooses the language with a selector in the shell. The owner limited that selector to the whole customer area and the public site. The backoffice stays out of this change.

Spec 005 already required both languages, language-prefixed addresses, and language alternates (FR-016, FR-017). The 2026-12-17 amendment superseded those requirements while 0027 stood, and said they return in full if a second language launches.

## Decision

1. The public site and the signed-in customer area offer English and Portuguese.
2. A selector in the customer shell and in the site header switches the language of that surface.
3. The site keeps the language in the address, as 005/FR-016 states. A language switch lands on the same page in the other language. The site sets no cookie of its own for this choice (005/FR-024).
4. A signed-in customer account stores the chosen language. A signed-out visitor of the customer app may keep the choice on the device. That preference is not health data.
5. The default language of the customer area is Portuguese, matching the screens people already use. The first visit to the site follows the browser language and falls back to English, as 005/FR-016 already states.
6. Numbers, dates, the document language, and fixed copy follow the chosen language. Names and text that people enter stay as entered.
7. The backoffice is not part of this decision.
8. Decision 0027 is superseded for the site and the customer area. Spec 001 T-002 and the bilingual criteria reopen with end-to-end proof, as 0027 itself required when a second language returned.

## Consequences

- Copy, end-to-end suites, and reviews of the site and the customer area cover both languages.
- Spec 032 states the behavior. Spec 033 writes the professional clinic copy in both languages.
- The backoffice keeps its current language until a later decision.
- Published catalog texts that exist in only one language stay unpublished in the missing language, as 005/FR-023 already requires.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep English-only (0027) | The owner asked for both languages and a selector. |
| Translate only the professional clinic | The owner asked for the whole customer area and the site. |
| Put the site language only in a cookie | 005/FR-024 forbids a site cookie of its own; the address already carries the language. |
| Include the backoffice in the same change | The owner limited the selector to the customer area and the site. |
