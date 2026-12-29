import { open, stat } from 'node:fs/promises';

/**
 * Gives the new lines of a file that grows. After a rotation it starts at the beginning of the new
 * one.
 */
export default class TailFile {
  readonly #file: string;

  readonly #longest: number;

  #inode = 0;

  #offset = 0;

  readonly #fromBeginning: boolean;

  #initialEnd = 0;

  #historical = false;

  #started = false;

  #available = false;

  /** `start` is the place where a former reading ended. */
  constructor(
    file: string,
    longest = 2_000_000,
    start?: { inode: number; offset: number },
    fromBeginning = false,
  ) {
    this.#file = file;
    this.#longest = longest;
    this.#fromBeginning = fromBeginning;
    if (start) {
      this.#inode = start.inode;
      this.#offset = start.offset;
    }
  }

  get place(): { inode: number; offset: number } {
    return { inode: this.#inode, offset: this.#offset };
  }

  /** A failed consumer resumes its durable position instead of skipping the uncommitted batch. */
  retry(place: { inode: number; offset: number }): void {
    this.#inode = place.inode;
    this.#offset = place.offset;
  }

  /** A startup backlog is recovered evidence, never a new reason to mutate the firewall. */
  get historical(): boolean { return this.#historical; }

  get available(): boolean { return this.#available; }

  async lines(): Promise<string[]> {
    const found = await stat(this.#file).catch(() => null);
    this.#available = found !== null;
    if (found === null) {
      return [];
    }
    const firstReading = !this.#started;
    this.#started = true;
    if (this.#fromBeginning && firstReading) {
      this.#initialEnd = found.size;
    }
    if (found.ino !== this.#inode || found.size < this.#offset) {
      if (!firstReading && this.#inode !== 0) this.#initialEnd = 0;
      this.#offset = this.#inode === 0 && !this.#fromBeginning
        ? Math.max(0, found.size - this.#longest) : 0;
      this.#inode = found.ino;
    }
    this.#historical = this.#fromBeginning && this.#offset < this.#initialEnd;
    const length = Math.min(found.size - this.#offset, this.#longest);
    if (length <= 0) {
      return [];
    }
    const file = await open(this.#file);
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, this.#offset);
      // A letter of several bytes that is cut in half waits for the next reading, with its line.
      const end = buffer.subarray(0, bytesRead).lastIndexOf(10) + 1;
      this.#offset += end;
      return end === 0
        ? []
        : buffer
          .subarray(0, end - 1)
          .toString('utf8')
          .split('\n');
    } finally {
      await file.close();
    }
  }
}
