import { describe, expect, it } from 'bun:test';
import LocalCalendar from './local-calendar';
import { ScheduleGenerator } from './schedule';

describe('schedule', () => {
  it('keeps the local day and does not duplicate a second generation', () => {
    const now = new Date('2026-11-29T02:30:00.000Z');
    const localDay = new LocalCalendar('America/Sao_Paulo').dayOf(now);
    expect(localDay).toBe('2026-11-28');
    expect(new LocalCalendar('UTC').dayOf(now)).toBe('2026-11-29');

    const input = {
      useId: 'use-1',
      localDay,
      time: '08:00',
      itemState: 'in use',
    };
    const first = new ScheduleGenerator([]).plan(input);
    const second = new ScheduleGenerator(first).plan(input);
    expect(second).toEqual(first);
    expect(second).toHaveLength(1);

    const sealed = new ScheduleGenerator([]).plan({ ...input, itemState: 'sealed' });
    expect(sealed).toEqual([]);
    ['empty', 'discarded', 'expired', 'finished'].forEach((itemState) => {
      expect(new ScheduleGenerator([]).plan({ ...input, itemState })).toEqual([]);
    });
  });
});
