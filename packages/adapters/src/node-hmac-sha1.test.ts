import { TotpVerifier } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import nodeHmacSha1 from './node-hmac-sha1';

describe('node:crypto HMAC-SHA-1 (XNU-76, ASVS 6.2.2)', () => {
  it('matches RFC 2202 test case 1', async () => {
    const digest = await nodeHmacSha1(new Uint8Array(20).fill(0x0b), new TextEncoder().encode('Hi There'));
    expect(Buffer.from(digest).toString('hex')).toBe('b617318655057264e28bc0b6fb378c8ef146be00');
  });

  it('gives the codes the hand-written SHA-1 gave', async () => {
    const verifier = new TotpVerifier(nodeHmacSha1);
    await expect(verifier.code('1', new Date('2026-11-29T12:00:00.000Z'))).resolves.toBe('294705');
    await expect(verifier.code('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', new Date(59_000)))
      .resolves.toBe('287082');
  });
});
