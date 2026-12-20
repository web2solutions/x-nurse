# 0032: Professional access, barcode on own foods, and meal-photo proposals

- **Status:** Accepted <!-- Proposed | Accepted | Superseded by NNNN -->
- **Date:** 2026-12-19
- **Deciders:** Eduardo Almeida
- **Related specs:** 021-nutrition-access-barcode-photo, 008-nutrition, 014-nutrition-follow-up

## Context

Spec 014 kept three subjects out of scope until the owner decided them (XNU-188). On
2026-12-19 the owner chose a professional account, a barcode kept on the member's own
food, and the meal photo. On the photo the owner stated that models are authorized to make
proposals that are analyzed and reviewed.

Decision 0002 says that health content is not sent to an outside model. Decision 0029
opened one exception, for the label photo only.

## Decision

1. **Professional account.** It is an audience of its own, separate from the customer and
   the operator. It reads nutrition through a grant that the member creates, confirms,
   limits by section and period, and ends. The database enforces the grant.
2. **Barcode.** The code is an attribute of the member's own food. There is no outside
   product database, so there is no license to follow and no code leaves the product.
3. **Meal photo.** A model may name the foods of a photo and suggest
   their grams, marked as an estimate. The member reviews the proposal
   before anything is saved. The model never supplies a nutrient. Reading runs behind a
   server-side port, with the rules of decision 0029: credentials on the server, a
   no-training tier, nothing stored, and a closed failure when no reader is configured.
   This is a second exception to decision 0002, limited to the image of the meal and to a
   member who accepted the notice.

## Consequences

- The product gains a third audience over health data. Sign-in, authorization, audit, and
  the backoffice change, so this is the last and largest delivery.
- A support operator has to check registrations by hand.
- A packaged food still has to be copied from the label once.
- The meal photo has a cost per use, held by the daily limit.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Temporary read-only link for the professional | Smaller and recommended in the analysis. The owner chose the account, which identifies the reader. |
| Only the printed report and the CSV | They stay available, but the professional cannot follow the member between appointments. |
| Open product database for barcodes | Community data of uneven quality and a share-alike license. |
| A model that estimates nutrients from the photo | It breaks 008/FR-018 and puts unproven numbers in the diary. |
