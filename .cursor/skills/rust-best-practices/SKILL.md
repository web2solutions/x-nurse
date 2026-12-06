---
name: rust-best-practices
description: >-
  Apply Rust best practices when a collector cannot be written in Python
  because the library does not exist there. Use when writing, editing, or
  reviewing that collector. The trainable extractor and the resolver stay
  Python, as decision 0007 records.
---

# Rust best practices

Decision 0007 puts the trainable extractor and the resolver in Python. Rust is only a collector whose library does not exist in Python. That collector writes evidence: opaque source key, class, locator, and text span. It does not resolve identity, choose a working value, or write a change set. It runs during development, outside this repository and outside the product, and it does not open the product database. Constitution XI and OWASP ASVS 4.0.3 Level 2 win if this skill conflicts with them.

Rust has no classes. A struct with its methods is the unit of behavior, and dependencies arrive through `new`. A trait exists only as a port: the real adapter and a test fake both implement it. Do not add a trait that has one caller and no fake.

## Rules

- Stable toolchain and an edition pinned in `Cargo.toml`. No nightly feature without a one-line reason and a removal condition.
- A fallible boundary returns `Result`. Do not `unwrap` or `expect` on input, I/O, or a parse. `expect` is only for an invariant the type cannot express, and the message states that invariant.
- A bad source row is a gap in the evidence. It is not a panic and it is not a nearby record. This collector does not turn that gap into a working value.
- Parse untrusted text at the edge into an owned evidence record: source key, class, locator, and span. Do not resolve identity here.
- The evidence has no catalog-host name, no catalog-host address, and no raw page. The name guard rejects it if it names a benchmark or a reference peptide app.
- Secrets come from the environment, once, at startup. A missing secret aborts before any fetch. Do not print a credential, and do not write one into the evidence.
- Outbound HTTP has a timeout. Do not follow a link the decision does not allow.
- No `unsafe` unless the invariant is local and the safe alternative was rejected in a comment. Prefer the standard library over a crate that only renames it.
- `rustfmt` is clean. Clippy denies `unwrap_used`, `expect_used`, and `panic` on the library path.

## Checks before finishing

- The collector still does not open the product database and does not write a change set.
- A removed rule fails a test that asserts the gap stays evidence, not a merged fact.
- The evidence from the new path contains no host name, no raw page, and no secret.
