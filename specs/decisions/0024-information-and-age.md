# 0024: Information access and the customer-area age gate

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Eduardo Almeida
- **Related specs:** 001-dominio-mvp, 002-backend-plataforma, 005-public-site, 007-weight-training, 008-nutrition

## Context

Decision 0023 records that X-Coach is one coach for nutrition, personal training,
harm containment, and high-performance coaching. On the same day the owner added
how that coach behaves and who may enter the customer area.

The owner's words: as a coach, it is better to give access to the information than
to withhold it and leave the person being coached ("assistido") running the risk.
Only people aged 21 or older. Age verification is mandatory for the customer area.
AI is used to identify that age.

The customer area is the signed-in product, not the public reading pages. No screen
asks for this verification today. A birth date stored for a nutrition target is not
this gate.

## Decision

The coach gives access to the published information of the four roles. Withholding
that record leaves the person being coached to face the risk without it.

The customer area admits only a person aged 21 or older. Age verification is
mandatory before that area. AI identifies whether the person is 21 or older.

This decision records the rule. The verification screen, the model, and the stored
result belong to a later approved spec. Until that spec exists, the customer area
stays as it is.

## Consequences

- Later specs for the customer area start from a passed AI age identification.
- A person under 21 does not enter the customer area.
- Public reading pages are outside this gate.
- The four roles in decision 0023 are unchanged.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| A birth date typed by the person, with no AI identification | The owner said AI identifies the age. |
| The same gate on every public reading page | The owner named the customer area. |
| Build the verification screen in this decision | The owner stated the rule. The screen needs its own spec. |
