import type { MealReaderPort, SeenFood } from '@x-nurse/application';
import { BackendError } from '@x-nurse/domain';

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
    // Expected: the next reader answers in its place. The failure of each one is kept by its watch.
    return this.#readers.reduce<Promise<readonly SeenFood[]>>(
      (previous, reader) => previous.catch(() => reader.read(jpeg)),
      Promise.reject(new BackendError('dependency', 'meal_reader.none', 'no meal reader')),
    );
  }
}
