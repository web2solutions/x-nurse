# Plan 013: Catalog chemistry consistency

- **Spec:** [spec.md](spec.md) (Approved)
- **Status:** Approved
- **Author:** Grok Build for Eduardo Almeida
- **Last updated:** 2026-12-20

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Spec 013 is Approved. The owner accepted the written defaults on 2026-12-19. |
| II. Spec is source of truth | Pass | The import refuses only FR-001. Formula and CAS stay with the source-data review named in the non-goals. |
| III. Testable requirements | Pass | Each acceptance criterion has an automated test. |
| IV. Traceability | Pass | Tasks, tests, and the pull request name FR-001 to FR-004 and AC-001.1 to AC-004.2. |
| V. Explicit uncertainty | Pass | No open question remains. |
| VI. Health data is sensitive | N/A | Catalog chemistry is not personal or health data. |
| VII. Simplicity | Pass | One domain class, the existing importer, and the committed change set. No new command. |
| VIII. Decisions are recorded | Pass | No new architecture decision. The floor stays the accepted 57 g/mol default. |
| IX. Public artifacts stay neutral | Pass | The refusal names the slug, the mass, and the floor. It names no commercial source. |

## 2. Approach

`PeptideMassFloor` in `packages/domain` counts the residues of one readable chain and
returns the floor of 57 g/mol per residue. A blend, a note, or a sequence the counter
cannot read returns no count, and FR-001 then does not apply. That keeps a record the
counter cannot read from being refused for a guessed length.

`GuideImporter` refuses a record whose mass is below that floor before any write. The
refusal names the slug, the mass, and the floor. Other records still apply. The existing
`import:guides` command prints each refusal after the counts.

The committed change set is corrected by hand:

- `adamax` keeps `Ac-Met-Glu-His-Phe-Pro-Gly-Pro-AdGly-NH2`. Its mass is the average
  mass of that sequence: residue averages of Met, Glu, His, Phe, Pro, Gly, and Pro, plus
  an adamantyl glycine residue (glycine plus C10H14), plus water, plus N-terminal acetyl
  (42.037), minus the C-terminal amide (0.984). The result is 1046.25 g/mol. No published
  3D source exists for that sequence, so the structure, the structure source, the format,
  the status, and PubChem CID 244 are cleared. CID 244 is benzyl alcohol, the drawing
  that does not belong to the sequence.
- `igf-des` keeps the published 67-residue sequence. Its mass is the average mass of that
  sequence, 7371.46 g/mol. The stored coordinates of PDB 1GZR are not that sequence: the
  chain has 61 residues, starts at Glu, and differs from the published chain. FR-003 and
  the condition in FR-004 therefore remove the structure and its source. The earlier
  default to keep the named source assumed the coordinates were the published sequence.
  They are not, so the structure is absent.

The description of `igf-des` currently says the mass is not in the catalog. After the
mass is published, that sentence would be false, so it is rewritten to say only that the
dose is absent.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `PeptideMassFloor` | Unit tests of the 67-residue floor and of a mass at the floor |
| FR-002 | `GuideImporter` refusal and `ImportGuidesCli` output | Importer test and CLI test: the violating record is not written, the others apply, the output names slug, mass, and floor |
| FR-003 | Corrected `adamax` and `igf-des` records | Public read and the adamax page show no structure and no structure source |
| FR-004 | Corrected masses in `seed/peptide-guide.json` | Public read of both records |
| NFR-001 | The check runs inside `GuideImporter` | The existing PGlite guide-seed suite and the CI Postgres e2e |

## 4. Data model

No migration. The change set already stores sequence, mass, structure, and source.

## 5. Interfaces and contracts

`import:guides` keeps the JSON count line. Each chemistry refusal adds one line:

`refused <slug>: mass <mass> is below the floor <floor>`

The public product read is unchanged. The corrected records return the new mass and a
null structure.

## 6. Security and privacy

Not applicable. The import still refuses a guarded name before any write.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| A blend or a modified sequence is counted wrong and a valid record is refused | The floor applies only to one readable chain. The committed seed is scanned so that, after the two corrections, no remaining record sits below its floor. |
| PDB 1GZR is kept because the owner default named it | The coordinates are compared with the published sequence. They differ, so FR-003 removes the structure. |
| The `igf-des` page says the mass is absent after the mass is published | The description is rewritten in the same change set. |
| Formula and CAS of the two records still come from the wrong source rows | The spec leaves formula and CAS to the source-data review. The structure that contradicted the sequence is removed, and the mass is the mass of the published sequence. |

## 8. Decisions

None.

## 9. Rollout

The next seed import applies the corrected change set. There is no one-off migration.
Rollback is the previous change set.
