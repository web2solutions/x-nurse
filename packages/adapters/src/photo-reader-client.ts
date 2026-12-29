import { BackendError } from '@x-nurse/domain';

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The one request the photo readers make (decisions 0029 and 0032): the picture alone, to the
 * endpoint of the environment. Any failure throws, so the caller answers "unavailable".
 */
export default class PhotoReaderClient {
  readonly #fetchImpl: HttpFetch;

  readonly #endpoint: string;

  readonly #key: string;

  readonly #timeoutMs: number;

  constructor(fetchImpl: HttpFetch, endpoint: string, key: string, timeoutMs: number) {
    this.#fetchImpl = fetchImpl;
    this.#endpoint = endpoint;
    this.#key = key;
    this.#timeoutMs = timeoutMs;
  }

  async send(input: { contentType: string; bytes: Buffer }): Promise<Record<string, unknown>> {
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
      throw new BackendError('dependency', 'photo_reader.refused', `photo reader answered ${answer.status}`);
    }
    // Expected: a body that is not JSON is refused below.
    const body: unknown = await answer.json().catch(() => null);
    if (typeof body !== 'object' || body === null) {
      throw new BackendError('dependency', 'photo_reader.malformed', 'photo reader answered a malformed body');
    }
    return body as Record<string, unknown>;
  }
}
