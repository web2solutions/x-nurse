# 0036: Prescription suggestions

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Eduardo Almeida
- **Related specs:** 025-personal-prescription, 001-mvp-domain, 021-nutrition-access-barcode-photo, constitution VI

## Context

On 2026-12-22 the owner banned the former rule that the product does not prescribe.
The owner then fixed the first behavior: the product suggests a prescription, and a
suggestion is not an acceptance. The member may accept. A Coach may suggest to a
client who consented. A credentialed professional may suggest to a member with
access in force. Backoffice operators credential, manage, and invite professionals.
The platform is not Brazil-only, so credentialing is not a closed list of Brazilian
councils.

Spec 024 and decision 0035 are already the faster-verification work. This record
uses the next free numbers.

## Decision

The signed-in platform suggests a prescription from the member's stored records and
from the catalog. Showing the suggestion writes nothing.

The member may accept or dismiss. Only that acceptance writes the accepted part.

A Coach owns a supervision group of clients who consented. The Coach suggests and
supervises. The Coach does not write the client's diary, plan, protocol, or dose.

A professional account is one of physician, nutrologist, nutritionist, or personal
trainer. The credential stores kind, country, authority, and number. An operator
invites the professional, checks the credential, and manages the account. The
professional does not open the account by public sign-up.

A suggested dose uses, in order: the dose already recorded on the member's protocol;
otherwise the catalog common dose when it is one value; otherwise the low end of the
published range, with the range still shown. A missing value stays missing. A missing
price stays missing. The arithmetic of decision 0007 does not change.

Catalog data will be improved later, including by credentialed professionals, before
suggestions go to production. This decision does not build that curation.

## Consequences

- Screens that said a calculation was not a prescription now label a suggestion that
  has not been accepted.
- Decision 0007 stays accepted. Its sentences that a suggestion is not a prescription
  are superseded by this record.
- Decision 0032 stays accepted. Its sentence that the professional only reads is
  superseded for prescription suggestions. Direct writes to the member's records stay
  refused.
- Public catalog pages still do not address a visitor with a personal suggestion.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Keep the ban on prescription | The owner banned that rule and asked the product to suggest prescriptions. |
| Write the suggestion as if the member had accepted | The owner said a suggestion is not an acceptance. |
| Let the Coach or the professional write the plan directly | Only the member accepts. |
| Limit credentials to Brazilian councils | The platform is not Brazil-only. |
| Keep public professional sign-up | Operators send the invitations and credential the accounts. |
| Treat every household owner as a Coach | A Coach is the owner who added clients with their consent. |
| Wait for catalog curation before suggesting | The owner asked the product to start suggesting from current data and from data users produce in tests. |
