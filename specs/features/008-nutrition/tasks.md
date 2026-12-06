# Tasks 008: Nutrition

- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)
- **Last updated:** 2026-12-06

Do not start these tasks until the owner sets spec 008 to Approved. Decision 0007 forbids Linear issues before that approval. Approving this spec is also the change that adds the food snapshot to spec 006. This file only traces requirements to tests.

Write each test before the code that makes it pass. Check a box only when its verification passes.

| ID | Task | Covers | Depends on | Verification |
| --- | --- | --- | --- | --- |
| T-001 | Tests for the nutrient allowlist, a kept zero, and a kept null | FR-001, AC-001.1, AC-001.2, AC-001.3 | — | Tests fail without `Food` |
| T-002 | `Food` | FR-001 | T-001, T-037 | T-001 passes and the nutrition schemas exist |
| T-003 | Tests for ounces to grams and a refused scoop on a default serving | FR-002, AC-002.1, AC-002.2 | T-002 | Tests fail without `Portion` |
| T-004 | `Portion` | FR-002 | T-003 | T-003 passes |
| T-005 | Tests for the diary snapshot and amino acids kept out of protein | FR-003, FR-004, AC-003.1, AC-004.1 | T-004 | Tests fail without `DiaryEntry` |
| T-006 | `DiaryEntry` | FR-003, FR-004 | T-005, T-037 | T-005 passes and the nutrition schemas exist |
| T-007 | Tests for Mifflin 1780.0 and a missing input with no invented number | FR-005, AC-005.1, AC-005.2 | — | Tests fail without `MifflinStJeor` |
| T-008 | `MifflinStJeor` | FR-005 | T-007 | T-007 passes |
| T-009 | Tests for the athlete default, a kept edit, and a refused factor | FR-006, AC-006.1, AC-006.2, AC-006.3 | T-008 | Tests fail without `ActivityFactor` |
| T-010 | `ActivityFactor` | FR-006 | T-009 | T-009 passes |
| T-011 | Tests for 1636 / 176.0 / 45.4 / 130.8, a negative carbohydrate, and a kept adjustment | FR-007, AC-007.1, AC-007.2, AC-007.3 | T-010 | Tests fail without `DailyTarget` |
| T-012 | `DailyTarget` | FR-007 | T-011 | T-011 passes |
| T-013 | Tests for Deurenberg 20.7, absent Navy, manual-only for `other`, and labeled lean mass | FR-008, AC-008.1, AC-008.2, AC-008.3, AC-008.4 | T-008 | Tests fail without the formula classes |
| T-014 | `NavyBodyFat`, `DeurenbergBodyFat`, `JacksonPollock`, and the manual value | FR-008 | T-013 | T-013 passes |
| T-015 | Tests for one measurement row per day and a refused skinfold | FR-009, AC-009.1, AC-009.2 | — | Tests fail without `Measurement` |
| T-016 | `Measurement` | FR-009 | T-015, T-037 | T-015 passes and the nutrition schemas exist |
| T-017 | Test that a Suplementos diary line creates no stock, dose, or compound link | FR-010, AC-010.1 | T-006 | Test fails if a catalog use case is called |
| T-018 | Diary save of a Suplementos food | FR-010 | T-017 | T-017 passes |
| T-019 | Tests for twin collapse, differing nutrients, default portion, calorie flag, negative gap, confirmed value, and unknown category | FR-011, AC-011.1, AC-011.2, AC-011.3, AC-011.4, AC-011.5, AC-011.6, AC-011.7 | T-002 | Tests fail without `FoodImporter` |
| T-020 | `FoodImporter` | FR-011 | T-019, T-037 | T-019 passes and the nutrition schemas exist |
| T-021 | Tests for an estimate kept apart and an estimate outside bounds refused | FR-012, AC-012.1, AC-012.2 | T-020 | Tests fail without `NutrientEstimate` |
| T-022 | `NutrientEstimate` | FR-012 | T-021 | T-021 passes |
| T-023 | Test that a member cannot create a shared food | FR-013, AC-013.1 | T-002 | Test fails if the route exists for a customer token |
| T-024 | Food creation limited to operators | FR-013 | T-023, T-037 | T-023 passes and the nutrition schemas exist |
| T-025 | Tests for the food page before and after launch, a visitor without an account, and no product link | FR-014, AC-014.1, AC-014.2, AC-014.3, AC-014.4 | T-020, 007/T-016 | Tests fail without the public read |
| T-026 | Public food page on the spec 007 launch switch | FR-014 | T-025 | T-025 passes |
| T-027 | Tests for share denial, diary visible and measurements hidden, member without an account, local day, log redaction, export, deletion of the last account, and deletion of one member while the group remains | FR-015, NFR-001, NFR-002, AC-015.1, AC-015.2, AC-015.3, AC-015.4, AC-015.5, AC-015.6, AC-015.7 | T-006, T-016 | Tests fail without the guards |
| T-028 | Diary authorization, group clock, export, deletion, and log redaction | FR-015 | T-027 | T-027 passes |
| T-029 | Tests for provenance confirmation and a denied diary | FR-016, AC-016.1, AC-016.2 | T-022 | Tests fail without the editor |
| T-030 | Backoffice food editor | FR-016 | T-029 | T-029 passes |
| T-031 | Test that the target and body fat are not labeled as a prescription | FR-017, AC-017.1 | T-012, T-014 | Test fails without the notice |
| T-032 | Notice, English and Portuguese | FR-017, NFR-005 | T-031 | T-031 passes in both languages |
| T-033 | Test that the importer has no x-synth call and no model call, and a missing file writes nothing | FR-018, AC-018.1 | T-020 | Test fails if a network or model port is wired; missing file leaves the database unchanged |
| T-034 | Importer wiring with a file port only | FR-018 | T-033 | T-033 passes |
| T-035 | WCAG check of the new screens | NFR-004 | T-026, T-032 | Automated check and the review note |
| T-036 | Coverage of the nutrition production code and the architecture import test | NFR-003, NFR-006 | T-028, T-034 | Suite report at 99%; domain imports no client |
| T-037 | Schema files for the nutrition entities in spec 004, before any nutrition row is persisted. The catalog test includes them | 004/FR-001, 004/FR-002 | T-001 | `apps/model/src/read-schemas.test.ts` lists the new entities and no nutrition row exists before this task |

## Progress

- [ ] T-001
- [ ] T-002
- [ ] T-003
- [ ] T-004
- [ ] T-005
- [ ] T-006
- [ ] T-007
- [ ] T-008
- [ ] T-009
- [ ] T-010
- [ ] T-011
- [ ] T-012
- [ ] T-013
- [ ] T-014
- [ ] T-015
- [ ] T-016
- [ ] T-017
- [ ] T-018
- [ ] T-019
- [ ] T-020
- [ ] T-021
- [ ] T-022
- [ ] T-023
- [ ] T-024
- [ ] T-025
- [ ] T-026
- [ ] T-027
- [ ] T-028
- [ ] T-029
- [ ] T-030
- [ ] T-031
- [ ] T-032
- [ ] T-033
- [ ] T-034
- [ ] T-035
- [ ] T-036
- [ ] T-037

## Done when

- [ ] Every `FR`/`NFR` in the spec is covered by at least one task
- [ ] Every acceptance criterion has a passing automated test
- [ ] Spec status set to `Done` and `specs/README.md` index updated
- [ ] Spec 006 contains the food-snapshot amendment described in spec 008
