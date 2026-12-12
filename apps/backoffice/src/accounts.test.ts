import { describe, expect, it } from 'bun:test';
import { searchAccounts } from './accounts';

describe('account search', () => {
  it('returns masked health and leaves the raw value out of the payload', () => {
    const raw = 'lab-value-8841';
    const payload = searchAccounts([{ email: 'ana@example.com', health: raw }]);
    expect(payload[0]?.health).toBe('masked');
    expect(payload[0]?.email).toBe('a***@example.com');
    expect(JSON.stringify(payload).includes(raw)).toBe(false);
  });
});
