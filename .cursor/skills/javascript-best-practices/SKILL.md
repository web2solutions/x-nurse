---
name: javascript-best-practices
description: >-
  Apply JavaScript best practices for this repository: Airbnb style, clear
  control flow, and safe async. Use when writing, editing, or reviewing
  JavaScript, including language patterns inside TypeScript files.
---

# JavaScript best practices

Match Airbnb style (`airbnb-base` and `airbnb-typescript/base` in `.eslintrc.cjs`). A product rule belongs in a class in `packages/domain` or `packages/application`, not in a loose helper. React views may stay functions. Constitution XI and an approved spec win if this skill conflicts with them.

## Rules

- `const` by default. `let` only when the binding changes. Never `var`.
- `===` and `!==` only.
- Semicolons, single quotes, and trailing commas where Airbnb requires them.
- One job per function or method. Name it for the outcome, not the mechanism.
- Guard clauses over nested `if`.
- Do not mutate a function argument. Return a new value, or change the receiver's own field inside a method.
- Do not swallow an error. Catch only to add context or to translate it into a refusal the caller handles. Always rethrow or return that failure.
- `await` or return every promise. No floating promise.
- No implicit global. No `eval`. No `with`. No `Function` constructor.
- Default parameters and destructuring stay shallow. Do not destructure three levels in the signature.
- A number or string the spec names is a named constant. Do not leave it inline.
- Delete dead code. Do not comment it out.
- Do not build HTML or SQL by concatenating untrusted input.

## Checks before finishing

- No unused binding.
- Every `catch` either rethrows or produces an explicit failure.
- No new product rule hidden in a view, a script, or a free function.
