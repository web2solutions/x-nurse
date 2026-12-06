---
name: python-best-practices
description: >-
  Apply Python best practices to the development-time data pipeline of
  decision 0007: collectors, the trainable extractor, and the resolver. Use
  when writing, editing, or reviewing that pipeline. It runs outside this
  repository and outside the product.
---

# Python best practices

Decision 0007 puts the collectors, the trainable extractor, and the resolver in Python. The pipeline runs during development, outside this repository and outside the product, and it never opens the product database. The resolver is the only writer of the change set. Constitution VI, IX, and XI, and OWASP ASVS 4.0.3 Level 2, win if this skill conflicts with them.

Each stage is a class with one responsibility. Dependencies arrive through `__init__`. A `Protocol` exists only as a port: the real adapter and a test fake both implement it. Do not add a protocol that has one caller and no fake.

## Rules

- Pin the Python version and every dependency with hashes (`uv lock` or `pip-compile --generate-hashes`). Do not install an unpinned package.
- Type every public signature. `mypy --strict` and `ruff` pass. No `Any` at a stage boundary.
- Parse untrusted input at the edge into frozen dataclasses or Pydantic models. A bad row becomes a gap in the evidence. It is never a nearby record and it is never a crash in the middle of a run.
- A collector writes evidence only: opaque source key, class, locator, and text span. It does not resolve identity and does not choose a working value.
- The extractor proposes a fact only together with the span of the evidence that states it. A proposal with no span, or with a span not found in the evidence, is rejected. A model never fills a food number.
- A new model version emits nothing until it passes the check on compounds it was not trained on. The training data and the version used are recorded with each run.
- The resolver keeps every matched citation, flags a conflict instead of merging it, runs the name guard, and refuses a change set that names a benchmark, a reference peptide app, or a catalog host.
- Collect only public pages. Respect `robots.txt`, throttle requests per host, cache responses, and set a timeout on every request. Do not log in, and do not follow links the decision does not allow. Store the fact and its citation, never the raw page.
- Secrets come from the environment, once, at startup. A missing secret stops the run before any fetch. Never print a credential or write one into evidence, a model artifact, or a log.
- No `eval`, no `exec`, no `pickle` of untrusted data, and no `shell=True`. Load model weights only from files this pipeline produced.
- A cited dose range is educational harm-reduction information. It never becomes a member's dose. The cycle estimate uses the working dose: a protocol row or the common dose, or a publication or stack dose only after an operator confirms it. The estimate is labeled an estimate. It is not an offer and it does not open a checkout.

## Checks before finishing

- `ruff`, `mypy --strict`, and `pytest` pass.
- A test fails if a stage starts writing the change set, or if a fact without a span gets through.
- Evidence and change sets from the new code contain no host name, no raw page, and no secret.
