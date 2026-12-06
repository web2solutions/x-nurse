---
name: typescript-best-practices
description: >-
  Apply TypeScript best practices for this repository: strict compiler
  settings, SOLID classes, and ports as interfaces. Use when writing,
  editing, or reviewing TypeScript, types, use cases, entities, or adapters.
---

# TypeScript best practices

`tsconfig.base.json` is strict: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`. Product behavior is a class. A port is an interface. A React view may be a function and must not own a business rule.

Layers: `packages/domain` imports nothing; `packages/application` imports only the domain; `packages/adapters` implement ports; `apps/*` compose them. Constitution XI and decision 0005 win if this skill conflicts with them.

## Rules

- No `any`. No `as` escape unless the boundary is proven and the cast is one line next to that proof. Prefer `unknown` and a narrowing check.
- No `!` non-null assertion. Narrow, or model the absence. Indexed access is `T | undefined`.
- Export types that cross a port. Infer locals.
- `import type` for types. Value imports stay value imports.
- A use case is a class with `execute(command)`. Dependencies arrive through the constructor. The class depends on port interfaces, never on PostgreSQL, HTTP, React, or Supabase.
- An adapter is a class that implements one port. A test fake is the other implementation. Do not invent an interface that has only one caller and no fake.
- An entity method enforces an invariant the entity owns. A rule that spans entities is a domain service class, not a free function.
- Do not return a password hash, a session secret, an encryption key, or an internal persistence row from a use case. Map to an explicit result type.
- Discriminate failures with a result type or a typed error. Do not signal failure with `null` when several causes exist.
- Exhaust unions with `never` in the default arm.
- No `ts-ignore` and no `ts-expect-error` without a one-line reason and a removal condition.
- Public method signatures name their inputs. A boolean flag that switches behavior becomes two methods.
- Optional properties respect `exactOptionalPropertyTypes`: omit the property instead of assigning `undefined` unless the type allows it.

## SOLID

- One reason to change per class.
- A port is small. Do not grow one interface so every adapter must stub methods it does not use.
- A subclass must honor the contract. Prefer composition when the child would refuse the parent method.
- High-level use cases import interfaces. Adapters sit at the edge.

## Checks before finishing

- The strict base config would accept the file.
- The core module does not import an adapter, a framework, or a view.
- A new product rule is covered by a test that fails if the class is removed.
