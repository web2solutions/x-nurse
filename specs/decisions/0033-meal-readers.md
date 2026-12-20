# 0033: Claude Haiku 5.5 reads the meal photo, with a free reader as fallback

- **Status:** Accepted <!-- Proposed | Accepted | Superseded by NNNN -->
- **Date:** 2026-12-19
- **Deciders:** Eduardo Almeida
- **Related specs:** 021-nutrition-access-barcode-photo

## Context

Decision 0030 put the meal photo behind a reader with a request format of its own. No model
provider speaks that format, so the photo could not be turned on with an address and a key.
On 2026-12-19 the owner chose Claude Haiku 5.5 as the reader, and asked for a free alternative
for when its credit runs out.

## Decision

1. **Claude Haiku 5.5** reads the photo through the official SDK, `@anthropic-ai/sdk`, with the
   answer held to a JSON schema. `MEAL_READER_KEY` alone turns it on.
2. **Gemma 4 on Cloudflare Workers AI** reads the photo when Claude cannot answer, for any
   reason: no credit, an outage, a refusal, or a timeout. `MEAL_READER_FREE_URL` and
   `MEAL_READER_FREE_KEY` turn it on. It also works with no Claude key.
3. Both readers get the same thing: the photo without metadata and one fixed instruction. Both
   answers pass through one parser that keeps only the name, the grams, and the confidence.
4. The rules of decision 0030 stay: credentials on the server, a no-training tier, nothing
   stored or logged, and "unavailable" when no reader answers.

The documentation of Workers AI, read on 2026-12-19, gives 10,000 neurons per day at no charge,
renewed at 00:00 UTC. It states that inputs, images included, do not train models and are not
kept after the request. On the Workers Free plan, a request above the allocation fails and is
not charged.

## Consequences

- The private request format of the meal reader is gone. The label reader of decision 0029 keeps
  its own.
- The product gains one dependency, only on the server.
- The free model may recognize less than Claude. The review before saving (021/FR-011) covers a
  wrong food or amount from either reader.
- The free allocation belongs to the whole product. The limit of 10 photos per person per day
  (021/FR-015) slows its use, and the screen offers the search when it ends.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Claude Opus 5.5 | Better at estimates and more expensive. The owner chose Haiku. |
| Free tier of the Gemini API | Its terms let the provider use the photo to improve its products, which breaks decision 0030. |
| An open model on our own server | No provider sees the photo, but the API host has no GPU and the server would cost money. |
| Fall back only on the credit error | An outage would leave the member without the photo while a working reader is available. |
