/* eslint-disable no-bitwise */

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function rotateLeft(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function sha1(message: Uint8Array): Uint8Array {
  const bitLength = message.length * 8;
  const padding = (64 - ((message.length + 9) % 64)) % 64;
  const data = new Uint8Array(message.length + 1 + padding + 8);
  data.set(message);
  data[message.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(data.length - 4, bitLength);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  for (let offset = 0; offset < data.length; offset += 64) {
    const words: number[] = [];
    for (let index = 0; index < 16; index += 1) {
      words.push(view.getUint32(offset + (index * 4)));
    }
    for (let index = 16; index < 80; index += 1) {
      const mixed = (words[index - 3] ?? 0)
        ^ (words[index - 8] ?? 0)
        ^ (words[index - 14] ?? 0)
        ^ (words[index - 16] ?? 0);
      words.push(rotateLeft(mixed, 1));
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let index = 0; index < 80; index += 1) {
      const word = words[index] ?? 0;
      let mixed = 0;
      let constant = 0;
      if (index < 20) {
        mixed = (b & c) | (~b & d);
        constant = 0x5a827999;
      } else if (index < 40) {
        mixed = b ^ c ^ d;
        constant = 0x6ed9eba1;
      } else if (index < 60) {
        mixed = (b & c) | (b & d) | (c & d);
        constant = 0x8f1bbcdc;
      } else {
        mixed = b ^ c ^ d;
        constant = 0xca62c1d6;
      }
      const next = (rotateLeft(a, 5) + mixed + e + constant + word) >>> 0;
      e = d;
      d = c;
      c = rotateLeft(b, 30);
      b = a;
      a = next;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  const digest = new Uint8Array(20);
  const digestView = new DataView(digest.buffer);
  digestView.setUint32(0, h0);
  digestView.setUint32(4, h1);
  digestView.setUint32(8, h2);
  digestView.setUint32(12, h3);
  digestView.setUint32(16, h4);
  return digest;
}

function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const block = 64;
  const normalized = key.length > block ? sha1(key) : key;
  const padded = new Uint8Array(block);
  padded.set(normalized);
  const outer = new Uint8Array(block);
  const inner = new Uint8Array(block);
  padded.forEach((byte, index) => {
    outer[index] = byte ^ 0x5c;
    inner[index] = byte ^ 0x36;
  });
  const innerMessage = new Uint8Array(block + message.length);
  innerMessage.set(inner);
  innerMessage.set(message, block);
  const innerDigest = sha1(innerMessage);
  const outerMessage = new Uint8Array(block + innerDigest.length);
  outerMessage.set(outer);
  outerMessage.set(innerDigest, block);
  return sha1(outerMessage);
}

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

function decodeBase32(secret: string): Uint8Array {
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

type RandomSource = {
  getRandomValues(bytes: Uint8Array): Uint8Array;
};

/** Time-based one-time codes (RFC 6238, SHA-1, six digits) for operator sign-in. */
export default class TotpVerifier {
  readonly #stepMs: number;

  readonly #skewSteps: number;

  constructor(stepMs = 30_000, skewSteps = 1) {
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

  code(secret: string, now: Date): string {
    const counter = Math.floor(now.getTime() / this.#stepMs);
    const counterBytes = new Uint8Array(8);
    const view = new DataView(counterBytes.buffer);
    view.setUint32(4, counter);
    const digest = hmacSha1(decodeBase32(secret), counterBytes);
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
  matchingStep(secret: string, code: string, now: Date): number | null {
    const current = Math.floor(now.getTime() / this.#stepMs);
    const first = current - this.#skewSteps;
    const steps = Array.from({ length: (this.#skewSteps * 2) + 1 }, (_, index) => first + index);
    const found = steps.find((step) => this.code(secret, new Date(step * this.#stepMs)) === code);
    return found ?? null;
  }

  /** Accepts the code of the current step or of one step before or after. */
  matches(secret: string, code: string, now: Date): boolean {
    const window = (this.#skewSteps * 2) + 1;
    const skews = Array.from({ length: window }, (_, index) => index - this.#skewSteps);
    return skews.some((skew) => {
      const at = new Date(now.getTime() + (skew * this.#stepMs));
      return this.code(secret, at) === code;
    });
  }
}
