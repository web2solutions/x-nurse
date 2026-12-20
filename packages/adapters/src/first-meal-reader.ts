import type { MealReaderPort, SeenFood } from '@x-nurse/application';

/**
 * Asks the readers in order and keeps the first answer (021/FR-017). The next one is asked only
 * when the one before cannot answer, such as when its credit ran out.
 */
export default class FirstMealReader implements MealReaderPort {
  readonly #readers: readonly MealReaderPort[];

  constructor(readers: readonly MealReaderPort[]) {
    this.#readers = readers;
  }

  async read(jpeg: Buffer): Promise<readonly SeenFood[]> {
    return this.#readers.reduce<Promise<readonly SeenFood[]>>(
      (previous, reader) => previous.catch(() => reader.read(jpeg)),
      Promise.reject(new Error('no meal reader')),
    );
  }
}
