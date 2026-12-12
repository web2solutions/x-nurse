import { describe, expect, it } from 'bun:test';
import { consumeRateLimit } from './rate-limit';

describe('rate limit', () => {
  it('rejects the next call at the limit and saves nothing', () => {
    const writes: number[] = [];
    const allowed = consumeRateLimit(0, 1, 'en');
    if (allowed.status === 'accepted') {
      writes.push(allowed.value.used);
    }
    const blocked = consumeRateLimit(1, 1, 'en');
    expect(blocked.status).toBe('rejected');
    if (blocked.status === 'rejected') {
      expect(blocked.error.code).toBe('rate_limited');
    }
    expect(writes).toEqual([1]);
  });
});
