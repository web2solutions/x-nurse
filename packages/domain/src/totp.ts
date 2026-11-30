import { createHmac, randomBytes } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const stepMs = 30_000;

export function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  bytes.forEach((byte) => {
    // Base32 packs 5-bit groups. The shifts are the encoding, not a mask over data.
    // eslint-disable-next-line no-bitwise
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      // eslint-disable-next-line no-bitwise
      output += alphabet[(value >>> bits) & 31];
    }
  });
  if (bits > 0) {
    // eslint-disable-next-line no-bitwise
    output += alphabet[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  secret.toUpperCase().split('').forEach((char) => {
    const index = alphabet.indexOf(char);
    if (index < 0) {
      return;
    }
    // eslint-disable-next-line no-bitwise
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      // eslint-disable-next-line no-bitwise
      bytes.push((value >>> bits) & 255);
    }
  });
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function totpCode(secret: string, now: Date): string {
  const counter = Math.floor(now.getTime() / stepMs);
  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(counterBytes).digest();
  const last = digest[digest.length - 1] ?? 0;
  // eslint-disable-next-line no-bitwise
  const offset = last & 0xf;
  const slice = digest.subarray(offset, offset + 4);
  // eslint-disable-next-line no-bitwise
  const binary = slice.readUInt32BE(0) & 0x7fff_ffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

export function totpMatches(secret: string, code: string, now: Date): boolean {
  return [-1, 0, 1].some((skew) => {
    const at = new Date(now.getTime() + (skew * stepMs));
    return totpCode(secret, at) === code;
  });
}
