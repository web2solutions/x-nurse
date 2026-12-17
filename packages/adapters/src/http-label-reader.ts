import type { LabelReading, LabelReaderPort } from '@x-nurse/application';

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

const quantity = (value: unknown): number | null => (
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000
    ? value
    : null
);

/**
 * The label-photo extraction client (001/FR-027, decision 0029): the managed vision model on
 * a no-training API tier, configured by environment. Only the label image bytes leave the
 * server, only at proposal time, only through this adapter. Any failure — timeout, non-200
 * answer, malformed body — throws: the use case fails closed and never fabricates a proposal.
 */
export default class HttpLabelReader implements LabelReaderPort {
  readonly #fetchImpl: HttpFetch;

  readonly #endpoint: string;

  readonly #key: string;

  readonly #timeoutMs: number;

  constructor(fetchImpl: HttpFetch, endpoint: string, key: string, timeoutMs = 15_000) {
    this.#fetchImpl = fetchImpl;
    this.#endpoint = endpoint;
    this.#key = key;
    this.#timeoutMs = timeoutMs;
  }

  async read(input: { contentType: string; bytes: Buffer }): Promise<LabelReading> {
    const answer = await this.#fetchImpl(this.#endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(this.#timeoutMs),
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.#key}`,
      },
      body: JSON.stringify({
        contentType: input.contentType,
        dataBase64: input.bytes.toString('base64'),
      }),
    });
    if (!answer.ok) {
      throw new Error(`label reader answered ${answer.status}`);
    }
    const body: unknown = await answer.json().catch(() => {
      throw new Error('label reader answered a malformed body');
    });
    if (typeof body !== 'object' || body === null) {
      throw new Error('label reader answered a malformed body');
    }
    const fields = body as Record<string, unknown>;
    if (typeof fields.productName !== 'string' || fields.productName.trim() === '') {
      throw new Error('label reader answered no product name');
    }
    if (fields.quantityMode !== 'mass' && fields.quantityMode !== 'liquid') {
      throw new Error('label reader answered no usable quantity mode');
    }
    return {
      productName: fields.productName.trim(),
      quantityMode: fields.quantityMode,
      totalMg: quantity(fields.totalMg),
      concentrationMgPerMl: quantity(fields.concentrationMgPerMl),
      volumeMl: quantity(fields.volumeMl),
      needsReconstitution: fields.needsReconstitution === true,
      confidence: fields.confidence === true,
    };
  }
}
