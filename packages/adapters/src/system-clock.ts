import type { Clock } from '@x-nurse/application';

/** Wall-clock time of the server. */
export default class SystemClock implements Clock {
  readonly #read: () => number;

  constructor(read: () => number = Date.now) {
    this.#read = read;
  }

  now(): Date {
    return new Date(this.#read());
  }
}
