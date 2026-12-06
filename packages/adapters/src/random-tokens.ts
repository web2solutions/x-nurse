import { createHash, randomBytes } from 'node:crypto';
import type { TokenCodec } from '@x-nurse/application';

/** Random tokens of 256 bits; only their SHA-256 hash is stored. */
export default class RandomTokens implements TokenCodec {
  readonly #bytes = 32;

  readonly #digest = 'sha256';

  newToken(): string {
    return randomBytes(this.#bytes).toString('base64url');
  }

  hash(token: string): string {
    return createHash(this.#digest).update(token).digest('hex');
  }
}
