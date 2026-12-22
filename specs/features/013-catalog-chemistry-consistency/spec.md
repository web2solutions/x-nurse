# Spec 013: Catalog chemistry consistency

- **Status:** Done
- **Owner:** Eduardo Almeida
- **Created:** 2026-12-16
- **Last updated:** 2026-12-21
- **Related:** [005 Public website](../005-public-site/spec.md), [006 Seed and catalog import](../006-seed-and-catalog-import/spec.md), Linear XNU-180

## 1. Problem

A published peptide record can carry a molar mass, and a 3D structure, that cannot
belong to its published amino-acid sequence. Two records found on 2026-12-16 (Linear
XNU-180):

- `adamax`: the published sequence has 8 residues, the record carries 108.14 g/mol and a
  3D structure that is a small aromatic alcohol, not a peptide at all.
- `igf-des`: the published sequence has 67 residues, the record carries 2140.43 g/mol; a
  chain of 67 residues weighs at least 3,819 g/mol.

The import that publishes these records checks names against a blocked list but has no
chemistry consistency check, so impossible chemistry reaches the public catalog
silently. A visitor comparing the mass and the drawing of a published peptide sees data
that contradicts itself, which undermines the catalog's harm-containment role
(constitution XIII).

## 2. Goals

- Every published peptide record whose sequence and molar mass are both present carries a
  mass that is physically possible for that sequence.
- A published molecule structure is the structure of the published sequence and names
  its source; when no source exists, no structure is published.
- The import refuses a record whose mass is impossible for its sequence, reports the
  refusal with the record and the reason, and leaves the rest of the import untouched.

## 3. Non-goals

- It does not change how the site draws a structure or a sequence; display behavior
  stays with the interface specs.
- It does not fetch structures or masses from a third party at run time or at seed time;
  sources stay the committed, named ones.
- It does not introduce a chemistry computation service; the only computed value is the
  per-record floor defined in FR-001.
- It does not re-validate any other scalar (formula, CAS, identifiers); those stay with
  the source data review.

## 4. Users and roles

| Role | Description | What they need here |
| --- | --- | --- |
| Visitor | Anyone reading a public peptide page | A mass and a structure that match the published sequence |
| Engineer | Runs the seed/import command | A refusal that names the record and the reason, instead of silent publication |

## 5. User scenarios

### Scenario 1: Import refuses an impossible mass

1. The engineer runs the import with a record whose mass is below the floor for its
   sequence.
2. The record is refused: nothing of it is written or published.
3. The command output lists the refusal with the record slug and the reason.
4. The remaining records apply normally.

### Scenario 2: A corrected record republishes

1. The adamax and igf-des records are corrected in the committed change set: each mass
   equals the mass of its published sequence; adamax's structure is the structure of its
   sequence or is absent; each value names its source.
2. The import applies the corrected records; the public read returns the corrected mass
   and structure (or no structure).

### Scenario 3: No source, no structure

1. A record whose sequence has no published 3D source carries no molecule structure.
2. The public page of that record shows no structure and no structure source.

## 6. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-001 | When a guide record carries both an amino-acid sequence and a molar mass, the mass must not be below 57 g/mol per residue of the sequence. 57 g/mol is the mass of one glycine residue. Each residue counts once, modifications included. | Must |
| FR-002 | The import refuses a record that violates FR-001. The refused record is not written; the refusal names the record and the reason; records that do not violate FR-001 still apply. | Must |
| FR-003 | A record's molecule structure must be the 3D structure of its published sequence, and the record names the structure's source. When no source exists for the structure of the published sequence, the record carries no structure. | Must |
| FR-004 | The `adamax` and `igf-des` records are corrected so each carries the mass of its published sequence; `adamax` carries the structure of its sequence with the source named, or no structure; `igf-des` keeps its structure only while it is the structure of the published sequence, with the source named. | Must |

### Acceptance criteria

- **AC-001.1** — Given a record whose sequence has 67 residues and whose mass is 2140.43
  g/mol, when the import runs, then the record is refused and nothing of it is written.
- **AC-001.2** — Given a record whose mass is at or above 57 g/mol per residue of its
  sequence, when the import runs, then the record applies normally.
- **AC-002.1** — Given an import that refuses a record, when the command finishes, then
  the output lists the refusal with the record slug and a reason that states the mass
  and the floor.
- **AC-002.2** — Given an import that refuses one record, when the command finishes,
  then the records without a violation are applied.
- **AC-003.1** — Given a record whose sequence has no published 3D source, when the
  record is published, then it carries no molecule structure and no structure source.
- **AC-003.2** — Given a record whose structure is not the structure of its published
  sequence, when the committed change set is corrected by hand and the import runs,
  then the import refuses the record only if it still violates FR-001.
- **AC-004.1** — Given a public read of the corrected `adamax` record, when the response
  is returned, then the mass equals the mass of the published 8-residue sequence and the
  structure is either the structure of that sequence with a named source or absent.
- **AC-004.2** — Given a public read of the corrected `igf-des` record, when the
  response is returned, then the mass equals the mass of the published 67-residue
  sequence.

## 7. Non-functional requirements

| ID | Requirement | Measure |
| --- | --- | --- |
| NFR-001 | The consistency check runs inside the existing import command and its test suites; no new service or command is added. | The import runs unchanged on the local PGlite suites and on the CI Postgres gate. |

## 8. Domain terms and data

| Term | Meaning |
| --- | --- |
| Amino-acid sequence | The ordered residues a peptide record publishes, modifications included. |
| Residue | One unit of the sequence; the floor counts one unit per residue. |
| Mass floor | 57 g/mol per residue of the published sequence (FR-001). |
| Molecule structure | The 3D model of the published sequence, in its stored format. |
| Structure source | The named origin of the structure (a public structure database entry or a stated generation method), already a record field. |

## 9. Health data and privacy

Not applicable: this feature touches catalog chemistry data, which is not personal or
health data.

## 10. Edge cases and errors

- Sequence present, mass absent: FR-001 does not apply; the record imports normally.
- Mass present, sequence absent: FR-001 does not apply; FR-003 still requires that any
  structure names its source.
- A modified residue (for example an adamantane-capped glycine): the floor still holds,
  because the modification replaces or adds to a residue and never subtracts mass.
- A record whose mass sits exactly at the floor: it is at or above the floor and
  imports normally.
- A second import run: a corrected record applies idempotently; a still-violating record
  is refused again.

## 11. Open questions

None. On 2026-12-19 the owner accepted the written defaults:

- The floor is 57 g/mol per residue, each residue counted once, modifications included.
- A violating record is refused on its own. Records that pass still apply.
- The published `adamax` sequence stays authoritative. Its mass is computed from that
  sequence. No published 3D source means the record publishes no structure.
- `igf-des` keeps the named source structure.
- The correction is the committed change set. There is no one-off migration.

## 12. Changelog

| Date | Change | Author |
| --- | --- | --- |
| 2026-12-16 | Created (draft for owner review, XNU-180) | Kimi |
| 2026-12-19 | Owner accepted the written defaults and approved the spec. | Grok Build for Eduardo Almeida |
| 2026-12-20 | Implemented the mass floor, the import refusal, and the adamax and igf-des corrections. PDB 1GZR was removed because its coordinates are not the published sequence. | Grok Build for Eduardo Almeida |
| 2026-12-21 | A leading H before a modified residue is a terminal group, and an unreadable sequence has no residue count. | Grok Build for Eduardo Almeida |
