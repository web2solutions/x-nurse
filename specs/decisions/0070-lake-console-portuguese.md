# 0070: Lake console is Portuguese and shows the object each action changes

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** Eduardo Almeida (owner request of 2026-12-27), recorded by Cursor
- **Related specs:** 039-lake-gap-crawlers, decision 0027, decision 0068

## Context

Decision 0027 keeps product screens in English, with the nutrition exception in decision 0043. The lake console is a local operator screen on the Mac. The owner then wrote that this UI is in Portuguese, and that it has no forms and no magic screens. The current jobs screen is one form: an action menu, a blank run field, and a blank query field. That form does not show which export or run the action will change.

## Decision

- Visible console text is Portuguese.
- Product screens stay English. This record is only the local lake console.
- The console does not use a generic form for lake work.
- Each lake action is a named button on the screen that already shows the run, finding, food, or loaded export it will use.
- A write still asks for confirmation.

## Consequences

- The operator sees the lake object before starting a worker.
- Playwright reads Portuguese labels.
- Decision 0027 still governs the product.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep the English jobs form | The owner asked for Portuguese and refused forms and magic screens |
| Translate the product | Decision 0027 still holds outside this console |
| Hide the target and ask for a path | That is the blank form the owner refused |
