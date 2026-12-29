# 0075: Backoffice menu by product domain

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 003-backoffice, 009-interface-experience, 023-harm-control
- **Amends:** 0020 (sidebar groups)

## Context

Decision 0020 grouped the operator sidebar by Clientes, Conteúdo, and Operação. The owner rejected that catalog grouping on 2026-12-27. The member and the professional use Nutrição, Farmacologia, Medicina esportiva, and Controle de danos. Autocuidado, skin care, and estética will come later and must not appear as empty entries.

## Decision

1. The sidebar groups are Clientes, Nutrição, Farmacologia, Medicina esportiva, Controle de danos, Publicação, and Operação.
2. Each subdomain with a real screen has its own menu entry. There is no "em breve" entry.
3. The previous catalog addresses redirect to the domain and subdomain address.
4. Roles, publication, and the ban on editing a member record stay in spec 003.

## Consequences

- Decision 0020 still governs the operator shell, the workspace kit, density, language, and seed.
- Spec 009/FR-019 names the subdomains and the trail.
