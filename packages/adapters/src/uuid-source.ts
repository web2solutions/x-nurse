import { randomUUID } from 'node:crypto';
import type { IdSource } from '@x-nurse/application';

/** Random version 4 UUIDs for new rows. */
export default class UuidSource implements IdSource {
  readonly #make: () => string = randomUUID;

  next(): string {
    return this.#make();
  }
}
