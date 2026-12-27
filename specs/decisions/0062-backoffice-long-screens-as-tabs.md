# 0062: Long backoffice screens as tabs

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida
- **Related specs:** 003-backoffice, 009-interface-experience, 023-harm-control
- **Amends:** 0061 (domain dashboards)

## Context

The owner required long backoffice screens to be divided into tabs. The peptide desk stacked the filtered list, a raw provenance list, and the import runs on one screen. The provenance list named a gap or a conflict and the product, and did not say what the operator does with that fact. The owner called that list a magic widget.

## Decision

1. A catalog desk opens on the list. Provenance and import runs are separate tabs.
2. The provenance tab groups each open conflict, gap, and uncertain pair under the product, names the fact in Portuguese, and says what that fact does in the domain.
3. A domain dashboard opens on the records already in use. The catalog outside that use, the named gap records, and the chart are separate tabs.
4. A product sheet opens on identity. Use, texts, guide, and provenance are separate tabs. The form stays mounted.
5. Harm-control contexts open on the stored contexts. Control stacks are a separate tab.
6. The provenance list and the import runs of 003/FR-030 and FR-031 stay. Support does not see those tabs.

## Consequences

- Spec 009/FR-022 names the tab split and the acceptance criteria.
- Decision 0061 still governs the dashboard facts, the aggregate counts, and the ban on member identity.
