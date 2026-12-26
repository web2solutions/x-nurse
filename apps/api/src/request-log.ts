import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** The request lines in a file, for the test harness and local work. */
export default class RequestLog {
  readonly #file: string;

  constructor(file: string) {
    this.#file = file;
  }

  /**
   * The directory is made at each line: a first request can arrive before the harness created it,
   * because the readiness probe reaches the API while the migrations still run.
   */
  write(line: string): void {
    mkdirSync(dirname(this.#file), { recursive: true });
    appendFileSync(this.#file, `${line}\n`);
  }
}
