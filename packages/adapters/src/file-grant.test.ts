import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { readFileGrant, signFileGrant } from './file-grant';

const secret = 'test-only-file-secret';
const now = new Date('2026-11-29T12:00:00.000Z');
const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';

describe('file grants', () => {
  it('rejects a foreign group reading the signed url', () => {
    const token = signFileGrant({
      groupId: groupA,
      path: 'photos/front.jpg',
      expiresAt: new Date(now.getTime() + 60_000),
      secret,
    });

    expect(readFileGrant(token, groupB, secret, now)).toEqual({ status: 'rejected' });
    expect(readFileGrant(token, groupA, secret, now)).toEqual({
      status: 'allowed',
      path: 'photos/front.jpg',
    });
    expect(readFileGrant(token, groupA, secret, new Date(now.getTime() + 120_000)))
      .toEqual({ status: 'rejected' });
    expect(() => signFileGrant({
      groupId: groupA,
      path: 'photos/front.jpg',
      expiresAt: now,
      secret: '',
    })).toThrow('File secret is required');
    expect(readFileGrant('not-a-grant', groupA, secret, now)).toEqual({ status: 'rejected' });
    expect(readFileGrant(token, groupA, '', now)).toEqual({ status: 'rejected' });
    const flipped = token.endsWith('a') ? `${token.slice(0, -1)}b` : `${token.slice(0, -1)}a`;
    expect(readFileGrant(flipped, groupA, secret, now)).toEqual({ status: 'rejected' });
    const body = Buffer.from(JSON.stringify({ groupId: groupA })).toString('base64url');
    const signature = createHmac('sha256', secret).update(body).digest('base64url');
    expect(readFileGrant(`${body}.${signature}`, groupA, secret, now)).toEqual({
      status: 'rejected',
    });
  });
});
