# 0047: Separate palette and appearance preferences

- **Status:** Accepted
- **Date:** 2026-12-24
- **Deciders:** Eduardo Almeida
- **Related specs:** 030, 009, 0017 (decision)

## Context

Four surfaces include a non-React model viewer. The owner approved all three palettes in both appearances.

## Decision

Preserve decision 0017 as the default. Apply two independent origin-local preferences through shared UI tokens. Keep the official mark and semantic state meanings constant.

## Consequences

The preference never travels with health records. Each origin remembers its own choice. Unsupported storage falls back to the current page.

## Alternatives considered

A server preference would require an account and would exclude anonymous visitors. Separate controls per app would duplicate fallback behavior.
