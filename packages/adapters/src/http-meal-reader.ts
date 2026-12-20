import type { MealReaderPort, SeenFood } from '@x-nurse/application';
import PhotoReaderClient, { type HttpFetch } from './photo-reader-client';

/**
 * The meal reader of decision 0032: a vision model on a no-training tier, set by environment.
 * Only a name, an amount in grams, and the confidence are taken; a nutrient or any other field
 * the reader sends is dropped (021/FR-012).
 */
export default class HttpMealReader implements MealReaderPort {
  readonly #client: PhotoReaderClient;

  constructor(fetchImpl: HttpFetch, endpoint: string, key: string, timeoutMs = 20_000) {
    this.#client = new PhotoReaderClient(fetchImpl, endpoint, key, timeoutMs);
  }

  async read(jpeg: Buffer): Promise<readonly SeenFood[]> {
    const { foods } = await this.#client.send({ contentType: 'image/jpeg', bytes: jpeg });
    if (!Array.isArray(foods)) {
      throw new Error('meal reader answered no list of foods');
    }
    return foods.flatMap((one: unknown) => HttpMealReader.#seen(one));
  }

  static #seen(one: unknown): SeenFood[] {
    if (typeof one !== 'object' || one === null) {
      return [];
    }
    const { name, grams, confidence } = one as Record<string, unknown>;
    const text = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    return text === '' ? [] : [{
      name: text,
      grams: typeof grams === 'number' && Number.isFinite(grams) ? grams : null,
      confident: confidence === true,
    }];
  }
}
