import { describe, expect, it } from 'bun:test';
import {
  closeProtocol,
  dropTime,
  openAnotherCycle,
  reopenProtocol,
  saveItemCycle,
  scheduleWeekly,
} from './protocol-screen';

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
    expect(closeProtocol('2026-11-29')).toEqual({ state: 'completed', endDate: '2026-11-29' });
    expect(reopenProtocol({ state: 'paused', endDate: null }).state).toBe('active');
    expect(dropTime(['08:00', '20:00'], '20:00')).toEqual(['08:00']);
    expect(saveItemCycle(null, {
      substanceId: 'sema',
      memberId: 'member-1',
      linkedProtocolId: null,
      suggestedDose: '0.25 mg',
    }).dose).toBe('0.25 mg');
  });
});
