import { describe, expect, it } from 'vitest';
import { generateSchedule, localCalendarDay } from './schedule';

describe('schedule', () => {
  it('keeps the local day and does not duplicate a second generation', () => {
    const now = new Date('2026-11-29T02:30:00.000Z');
    const localDay = localCalendarDay(now, 'America/Sao_Paulo');
    expect(localDay).toBe('2026-11-28');
    expect(localCalendarDay(now, 'UTC')).toBe('2026-11-29');

    const input = {
      useId: 'use-1',
      localDay,
      time: '08:00',
      itemState: 'in use',
    };
    const first = generateSchedule([], input);
    const second = generateSchedule(first, input);
    expect(second).toEqual(first);
    expect(second).toHaveLength(1);

    const sealed = generateSchedule([], { ...input, itemState: 'sealed' });
    expect(sealed).toEqual([]);
    ['empty', 'discarded', 'expired', 'finished'].forEach((itemState) => {
      expect(generateSchedule([], { ...input, itemState })).toEqual([]);
    });
  });
});
