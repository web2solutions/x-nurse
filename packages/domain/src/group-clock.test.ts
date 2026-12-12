import { describe, expect, it } from 'bun:test';

import GroupClock from './group-clock';

describe('GroupClock (008/FR-015, T-027)', () => {
  it('AC-015.4: local midnight at 03:00 UTC puts a 02:30 UTC meal on the day that is ending', () => {
    expect(GroupClock.localDay('2026-12-07T02:30:00.000Z', -180)).toBe('2026-12-06');
    expect(GroupClock.localDay('2026-12-07T03:00:00.000Z', -180)).toBe('2026-12-07');
  });

  it('a positive offset moves the day forward', () => {
    expect(GroupClock.localDay('2026-12-06T22:30:00.000Z', 120)).toBe('2026-12-07');
    expect(GroupClock.localDay('2026-12-06T12:00:00.000Z', 0)).toBe('2026-12-06');
  });

  it('a half-hour zone is honored and an invalid instant is refused', () => {
    expect(GroupClock.localDay('2026-12-06T18:14:00.000Z', 330)).toBe('2026-12-06');
    expect(GroupClock.localDay('2026-12-06T18:31:00.000Z', 330)).toBe('2026-12-07');
    expect(() => GroupClock.localDay('not-a-date', 0)).toThrow(/instant/);
  });
});
