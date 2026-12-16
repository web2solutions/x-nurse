import { inflateSync } from 'node:zlib';
import type { StreamInflater } from '@x-nurse/application';

/** The Node zlib behind the application StreamInflater port (001/FR-040). */
export default class NodeStreamInflater implements StreamInflater {
  readonly #inflate = inflateSync;

  inflate(bytes: Buffer): Buffer {
    return this.#inflate(bytes);
  }
}
