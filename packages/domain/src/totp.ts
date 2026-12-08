/* eslint-disable no-bitwise */

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  bytes.forEach((byte) => {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(value >>> bits) & 31];
    }
  });
  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Uint8Array<ArrayBuffer> {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  secret.toUpperCase().split('').forEach((char) => {
    const index = alphabet.indexOf(char);
    if (index < 0) {
      return;
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 255);
    }
  });
  return Uint8Array.from(bytes);
}

/**
 * HMAC-SHA-1 of a message under a key (RFC 2104). The domain holds no cryptographic code
 * (ASVS 6.2.2): the API passes node:crypto, a browser passes Web Crypto.
 */
export type HmacSha1 = (
  key: Uint8Array<ArrayBuffer>,
  message: Uint8Array<ArrayBuffer>,
) => Promise<Uint8Array>;

type RandomSource = {
  getRandomValues(bytes: Uint8Array): Uint8Array;
};

/** Time-based one-time codes (RFC 6238, SHA-1, six digits) for operator sign-in. */
export default class TotpVerifier {
  readonly #hmacSha1: HmacSha1;

  readonly #stepMs: number;

  readonly #skewSteps: number;

  constructor(hmacSha1: HmacSha1, stepMs = 30_000, skewSteps = 1) {
    this.#hmacSha1 = hmacSha1;
    this.#stepMs = stepMs;
    this.#skewSteps = skewSteps;
  }

  static encodeBase32(bytes: Uint8Array): string {
    return encodeBase32(bytes);
  }

  /** A new 160-bit secret, base32 encoded. */
  static generateSecret(
    source: RandomSource = (globalThis as { crypto: RandomSource }).crypto,
  ): string {
    const bytes = new Uint8Array(20);
    source.getRandomValues(bytes);
    return encodeBase32(bytes);
  }

  async code(secret: string, now: Date): Promise<string> {
    const counter = Math.floor(now.getTime() / this.#stepMs);
    const counterBytes = new Uint8Array(8);
    const view = new DataView(counterBytes.buffer);
    view.setUint32(4, counter);
    const digest = await this.#hmacSha1(decodeBase32(secret), counterBytes);
    const last = digest[digest.length - 1] ?? 0;
    const offset = last & 15;
    const binary = (
      ((digest[offset] ?? 0) & 0x7f) << 24
    ) | (
      (digest[offset + 1] ?? 0) << 16
    ) | (
      (digest[offset + 2] ?? 0) << 8
    ) | (digest[offset + 3] ?? 0);
    return String(binary % 1_000_000).padStart(6, '0');
  }

  /**
   * The time step whose code matches, within one step of skew, or null. Callers store the step
   * and refuse any later code with a step not after it, so each code is accepted once.
   */
  async matchingStep(secret: string, code: string, now: Date): Promise<number | null> {
    const current = Math.floor(now.getTime() / this.#stepMs);
    const first = current - this.#skewSteps;
    const steps = Array.from({ length: (this.#skewSteps * 2) + 1 }, (_, index) => first + index);
    const codes = await Promise.all(
      steps.map((step) => this.code(secret, new Date(step * this.#stepMs))),
    );
    const index = codes.indexOf(code);
    return index < 0 ? null : first + index;
  }

  /** Accepts the code of the current step or of one step before or after. */
  async matches(secret: string, code: string, now: Date): Promise<boolean> {
    return (await this.matchingStep(secret, code, now)) !== null;
  }
}
