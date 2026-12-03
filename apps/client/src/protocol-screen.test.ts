import { describe, expect, it } from 'vitest';
import { openAnotherCycle, scheduleWeekly } from './protocol-screen';

describe('protocol', () => {
  it('refuses a weekly dose with no day and a second open cycle', async () => {
    expect(await scheduleWeekly([], 'en')).toEqual({ scheduled: false, code: 'weekday_required' });
    expect(await scheduleWeekly(['monday'], 'en')).toEqual({ scheduled: true, code: null });
    const existing = {
      substanceId: 'sema',
      memberId: 'member-1',
      state: 'active',
      path: 'protocol' as const,
    };
    expect(await openAnotherCycle(existing, {
      substanceId: 'sema',
      memberId: 'member-1',
    }, 'en')).toEqual({ opened: false, code: 'cycle_already_open' });
    expect(await openAnotherCycle(null, {
      substanceId: 'b12',
      memberId: 'member-1',
    }, 'en')).toEqual({ opened: true, code: null });
  });
});
