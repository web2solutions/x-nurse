# 0027: Product is English-only

- **Status:** Accepted (the nutrition area of the customer app is an exception, decision 0043)
- **Date:** 2026-12-17
- **Deciders:** Eduardo Almeida (owner)
- **Related specs:** 001-mvp-domain (T-002, FR-041, NFR-007, AC-041.1), 005-public-site

## Context

The specs were written with Portuguese and English on equal footing: spec 001 asks for
the same flows in both languages (T-002, FR-041, NFR-007, AC-041.1), and the public
site work listed hreflang among its SEO tasks. Maintaining two locales doubles copy,
e2e and review work on every screen, and the owner decided the product does not need
it at this stage.

## Decision

The product is English-only. No i18n framework, no Portuguese locale, no hreflang,
no translated copy work. Spec 001's T-002 and the bilingual criteria (FR-041,
NFR-007, AC-041.1) are superseded: they no longer apply while this decision stands.
If a second language ever returns, T-002 reopens with its end-to-end proof.

## Consequences

Copy, e2e suites and reviews cover a single language. Specs and tasks that assumed
two languages are amended by supersession notes rather than rewritten. Portuguese
text that already exists in the member app is not actively removed by this decision;
it simply stops being a requirement and a test target.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep both languages per the original specs | Doubles copy, e2e and review cost for no decided need |
| Remove existing Portuguese strings in one sweep | Churn without a decided replacement need; revisit only if a locale returns |
