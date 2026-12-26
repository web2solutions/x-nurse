# 0060: The recipe review lives beside the catalog

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** Eduardo Almeida (spec 037), Claude Code
- **Related specs:** 037, 020, 029

## Context

Operators must see every recipe, decide about each version, and edit its preparation. Members
must see only what was approved, and no trace of the review. Eight member reads use the recipe
tables today. The recipe file is imported again and again.

## Decision

- The recipe tables keep the version that members see. No member read changes.
- Versions, states, decisions, and menu replacements have their own tables, which members have no
  grant to read. Publishing copies a version into the recipe tables.
- One policy of the domain says what follows a decision and what follows an import.
- After an operator decided about a recipe or edited it, the file only proposes a new version.

## Consequences

- A member query cannot leak a note or a reviewer by mistake.
- The content of a published recipe exists twice. Only the publishing step writes the second copy.
- The recipe file and the database may differ, and the import reports where.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| State and note as columns of the recipe tables | Every member read would have to filter them, and a pending version has no place |
| The backoffice writes the recipe file | A running product does not write to its repository |
| The file always wins | It would undo what a person decided |
