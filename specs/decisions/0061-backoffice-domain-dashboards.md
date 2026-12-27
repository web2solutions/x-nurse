# 0061: Backoffice dashboards by product domain

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 003-backoffice, 009-interface-experience, 023-harm-control
- **Amends:** 0060 (domain menu)

## Context

Decision 0060 grouped the operator menu by Nutrição, Farmacologia, Medicina esportiva, and Controle de danos. The owner then required a dashboard for each of those domains: functional, of the facts that matter, and illustrated. The home dashboard of 003/FR-021 stays the aggregate operator home and shows no personal data.

## Decision

1. Each product domain has a dashboard at the domain address: `/nutricao`, `/farmacologia`, `/medicina-esportiva`, and `/controle-de-danos`.
2. Each domain group in the menu starts with Painel.
3. The dashboard opens with the catalog records the household already uses, then lists the catalog outside that use. Household use shows aggregate counts only. A count alone does not stand in for the catalog outside that use, and it does not stand in for the records that lack a fact the member use needs. It shows no member name, e-mail, account, house, diary line, dose value, load, or health datum.
4. A catalog name opens the record. A catalog count opens the subdomain desk filtered to those records.
5. `/controle-de-danos` opens the Controle de danos dashboard. Contextos stays at `/controle-de-danos/contextos`.

## Consequences

- Decision 0060 still governs the domain groups, the subdomain entries, and the ban on empty menu entries.
- Spec 009/FR-020 names the dashboard facts and the acceptance criteria.
