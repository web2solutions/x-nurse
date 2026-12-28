# Plan 041: Lake translation ingestor

- **Spec:** [spec.md](spec.md) (`Approved`)
- **Status:** Approved
- **Author:** Cursor for Eduardo Almeida
- **Last updated:** 2026-12-27

## 1. Constitution check

| Principle | Status | Notes |
| --- | --- | --- |
| I. Spec first | Pass | Owner approved 041 on 2026-12-27 |
| II. Spec is source of truth | Pass | This plan adds no behavior beyond 041 |
| III. Testable requirements | Pass | Each AC has a Go test or a Playwright test |
| IV. Traceability | Pass | Tasks and tests name 041/FR and 041/AC |
| V. Explicit uncertainty | Pass | Spec section 11 has no open marker |
| VI. Health data is sensitive | Pass | Catalog texts only; customer zone refused |
| VII. Simplicity | Pass | One Go worker; Qwen stays on loopback |
| VIII. Decisions are recorded | Pass | 0071 |
| IX. Public artifacts stay neutral | Pass | No host name in findings |

## 2. Approach

`lake translate EXPORT ROOT GUARD` is a separate process. The console starts it through the same detached worker and loopback gRPC path as the glycemic-index crawl. One enhancement job runs at a time.

The worker reads only the export. It lists translation gaps of FR-002 in the families of FR-003. A Portuguese exercise step, tip, or mistake with no English sibling is a gap. A product category whose `name_pt` equals `name_en` is a gap. A food category that exists only in Portuguese is a gap. A bilingual pair is left alone. An empty family writes no finding.

Each gap becomes a pending finding with record, family, field, source language, target language, source text, and proposed translation. The source text stays. The product database is not opened.

The translator is local Qwen on `127.0.0.1:11434`. The lake process does not load the model. `LAKE_TRANSLATE_MODEL` names the trained general model. A code model, a review model, or a missing trained model refuses the start. Continuous integration sets `LAKE_TRANSLATE_FIXTURE=1` and does not call Qwen.

The judge flags a translation finding. It does not approve and does not reject. A person decides on the console. Approval writes lake evidence only.

The console shows start, stop, live progress, remaining gaps, findings, and whether the trained Qwen is ready. Visible text is Portuguese. The approved UX plan names every screen, button, and refusal.

## 3. Requirement coverage

| Requirement | Design element(s) | Test strategy |
| --- | --- | --- |
| FR-001 | `translate` reads export, writes findings | `TestTranslateWritesPendingFinding` AC-001.1 |
| FR-002 | gap scan | `TestTranslateEqualCategory`, `TestTranslateBothEmpty` AC-002.1–3 |
| FR-003 | first families | `TestTranslateExerciseStep` AC-003.1 |
| FR-004 | finding fields | `TestTranslateFindingFields` AC-004.1 |
| FR-005 | skip existing different translation, scientific name, empty pair | `TestTranslateKeepsExistingEnglish` AC-005.1 |
| FR-006 | judge flags only | `TestTranslateJudgeDoesNotDecide` AC-006.1 |
| FR-007 | console approve/reject | Playwright AC-007.1–3 |
| FR-008 | named Portuguese button | Playwright AC-008.1 |
| FR-009 | customer zone refused | `TestTranslateRefuseCustomerZone` AC-009.1 |
| FR-010 | immutable run, skip decided | `TestTranslateSkipsDecided` AC-010.1 |
| FR-011 | no-proposal gap | `TestTranslateNoProposal` AC-011.1 |
| FR-012 | local Qwen; refuse missing or code/review model | `TestTranslateFixtureNoNetwork`, refuse tests AC-012.1–3 |
| FR-013 | console start/stop/progress | Playwright AC-013.1–7 |
| FR-014 | trained model required for live start | refuse when model missing AC-014.2; holdout check AC-014.1 |
| NFR-005 | fixture translator | CI env |

## 4. Data model

Translation run directory: `findings.jsonl`, `gaps.jsonl`, `progress.json`, `complete.json`. No `quality.jsonl`. Finding fields: finding id, record id, family, field, source language, target language, source text, proposed translation, state.

Gap reasons: `no-proposal`, `both-empty`, `already-translated`, `guard`.

## 5. Interfaces and contracts

```
lake translate EXPORT ROOT GUARD
```

Console action `translate`. Stop uses `POST /api/jobs/stop`. Snapshot adds translate progress, remaining gaps, translator readiness, and translation findings.

## 6. Security and privacy

Loopback only. No product database credential. Customer zone refused. Name guard on findings. Weights stay on the Mac.

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| CI calls Qwen | `LAKE_TRANSLATE_FIXTURE=1` |
| Untrained model | FR-014 refuse start |
| Product write | findings only; evidence after a person approves |
| Console invents copy | approved UX plan; Playwright reads those Portuguese strings |

## 8. Decisions

[0071](../../decisions/0071-lake-qwen-data-enhancement.md).

## 9. Rollout

No product migration. Owner trains Qwen on the Mac, then starts translation from the console.

## 10. File list

x-extract: `cmd/lake/translate.go`, judge path, console snapshot, jobs, worker, tests, `LAKE.md`.

x-nurse: this plan, tasks, console copy and screens, Playwright.
