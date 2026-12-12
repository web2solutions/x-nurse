import { describe, expect, it } from 'bun:test';
import { dayFactKinds, dayFeed } from './day-feed';

describe('day feed', () => {
  it('shows reconstitution, confirmation, and activation on the local day', () => {
    expect(dayFactKinds).toHaveLength(3);
    expect(dayFeed([
      { kind: 'reconstituted', localDay: '2026-11-29' },
      { kind: 'dose confirmed', localDay: '2026-11-29' },
      { kind: 'protocol activated', localDay: '2026-11-29' },
      { kind: 'reconstituted', localDay: '2026-11-28' },
    ], '2026-11-29')).toEqual([
      'reconstituted',
      'dose confirmed',
      'protocol activated',
    ]);
  });
});
