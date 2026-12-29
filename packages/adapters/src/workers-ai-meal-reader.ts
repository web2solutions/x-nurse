import type { MealReaderPort, SeenFood } from '@x-nurse/application';
import { BackendError } from '@x-nurse/domain';
import type { HttpFetch } from './photo-reader-client';
import SeenFoods from './seen-foods';

/**
 * Reads a meal photo with an open model on Workers AI (decision 0033). Its free allocation
 * renews every day, and the provider does not keep the photo or train on it. The endpoint is
 * the chat completions address of the account.
 */
export default class WorkersAiMealReader implements MealReaderPort {
  static readonly model = '@cf/google/gemma-4-26b-a4b-it';

  static readonly timeoutMs = 20_000;

  readonly #fetchImpl: HttpFetch;

  readonly #endpoint: string;

  readonly #key: string;

  readonly #timeoutMs: number;

  constructor(
    fetchImpl: HttpFetch,
    endpoint: string,
    key: string,
    timeoutMs = WorkersAiMealReader.timeoutMs,
  ) {
    this.#fetchImpl = fetchImpl;
    this.#endpoint = endpoint;
    this.#key = key;
    this.#timeoutMs = timeoutMs;
  }

  async read(jpeg: Buffer): Promise<readonly SeenFood[]> {
    const answer = await this.#fetchImpl(this.#endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(this.#timeoutMs),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.#key}` },
      body: JSON.stringify({
        model: WorkersAiMealReader.model,
        max_tokens: 4_000,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` },
            },
            { type: 'text', text: SeenFoods.instruction },
          ],
        }],
      }),
    });
    if (!answer.ok) {
      throw new BackendError('dependency', 'meal_reader.refused', `meal reader answered ${answer.status}`);
    }
    return SeenFoods.parse(WorkersAiMealReader.#text(await answer.json()));
  }

  static #text(body: unknown): string {
    const { choices } = body as { choices?: { message?: { content?: unknown } }[] };
    const text = choices?.[0]?.message?.content;
    if (typeof text !== 'string') {
      throw new BackendError('dependency', 'meal_reader.malformed', 'meal reader answered no text');
    }
    return text;
  }
}
