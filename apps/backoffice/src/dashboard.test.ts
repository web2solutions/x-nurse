import { describe, expect, it } from 'bun:test';
import { dashboard } from './dashboard';

describe('dashboard', () => {
  it('returns only the aggregate counts', () => {
    const payload = dashboard({
      accounts: 4,
      groups: 3,
      active30: 2,
      items: 9,
      protocols: 1,
      confirmedDoses: 6,
      jobFailures: 0,
    });
    const text = JSON.stringify(payload);
    expect(text.includes('"name"')).toBe(false);
    expect(text.includes('"email"')).toBe(false);
    expect(text.includes('"health"')).toBe(false);
    expect(text.includes('@')).toBe(false);
    expect(payload.accounts).toBe(4);
  });
});
