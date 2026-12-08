# Layout approval v1 (superseded for guide)

Status: rejected for the peptide guide by the owner; retained for audit history. The guide reference is superseded by `../guide-approval-v2/`. These are image references only; they do not alter runtime code.

## Scope

This first approval set covers five representative surfaces:

- public peptide catalog;
- public peptide guide;
- private Today/training dashboard;
- private nutrition diary;
- private inventory.

The set keeps the approved "Laboratório escuro" identity: `#0b1220` background, `#111b30`
cards, `#60a5fa` primary, `#38bdf8` accent, `#f59e0b` warning, Inter text and JetBrains Mono
for measurements. Existing actions remain represented; the redesign adds hierarchy, clear states,
and responsive intent without removing capabilities.

## Review order

1. Compare desktop composition at 1440 × 900.
2. Check the mobile behavior notes in the board and confirm no capability is removed.
3. Approve or annotate page-level changes before any `components/UI` or runtime edit.

## State coverage in this set

- catalog: search, filters, result count, published cards, empty/error placeholders;
- guide: missing-data omission, evidence/safety context, general clinical guidance, calculator
  validation, related products and mobile section index;
- Today: pending/completed/rejected dose, low stock, empty schedule, retry;
- nutrition: zero distinct from null, macro totals, empty search and snapshot-preserving diary;
- inventory: loading catalog, no published product prerequisite, active/archive, destructive discard.

## Supporting media

`assets/molecule-guide.png` is an abstract, unlabelled molecular illustration. It must not be
treated as verified molecular structure or a clinical claim.

No layout is approved for implementation until the owner confirms the set in chat.
