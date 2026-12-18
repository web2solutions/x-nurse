import { describe, expect, it } from 'bun:test';
import TrainingWeek from './training-week';

// 016/FR-022: the real week, the default weekdays, and the next training day.

describe('TrainingWeek', () => {
  it('gives the default weekdays for each number of days', () => {
    expect(TrainingWeek.defaultWeekdays(2)).toEqual([1, 4]);
    expect(TrainingWeek.defaultWeekdays(3)).toEqual([1, 3, 5]);
    expect(TrainingWeek.defaultWeekdays(4)).toEqual([1, 2, 4, 5]);
    expect(TrainingWeek.defaultWeekdays(5)).toEqual([1, 2, 3, 4, 5]);
    expect(TrainingWeek.defaultWeekdays(6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(TrainingWeek.defaultWeekdays(0)).toEqual([1]);
    expect(TrainingWeek.defaultWeekdays(9)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(TrainingWeek.defaultWeekdays(Number.NaN)).toEqual([1, 3, 5]);
  });

  it('normalizes weekdays and refuses invalid lists', () => {
    expect(TrainingWeek.normalize([5, 1, 3])).toEqual([1, 3, 5]);
    expect(TrainingWeek.normalize([])).toBeNull();
    expect(TrainingWeek.normalize([1, 1])).toBeNull();
    expect(TrainingWeek.normalize([0, 2])).toBeNull();
    expect(TrainingWeek.normalize([1.5])).toBeNull();
  });

  it('marks today, done, missed, planned, and rest on a Friday (AC-022.1)', () => {
    const week = TrainingWeek.week({
      today: '2026-12-18',
      weekdays: [1, 3, 5],
      doneDays: new Set(['2026-12-14', '2026-12-19']),
    });
    expect(week.map((day) => [day.localDay, day.status, day.today])).toEqual([
      ['2026-12-14', 'done', false],
      ['2026-12-15', 'rest', false],
      ['2026-12-16', 'missed', false],
      ['2026-12-17', 'rest', false],
      ['2026-12-18', 'planned', true],
      ['2026-12-19', 'done', false],
      ['2026-12-20', 'rest', false],
    ]);
    expect(week[0]?.weekday).toBe(1);
    expect(week[6]?.weekday).toBe(7);
  });

  it('starts the week on Monday when today is Sunday', () => {
    const week = TrainingWeek.week({ today: '2026-12-20', weekdays: null, doneDays: new Set() });
    expect(week[0]?.localDay).toBe('2026-12-14');
    expect(week.every((day) => day.status === 'rest')).toBe(true);
    expect(week[6]?.today).toBe(true);
  });

  it('never marks a day before the plan began as missed', () => {
    const week = TrainingWeek.week({
      today: '2026-12-18', weekdays: [1, 3, 5], doneDays: new Set(), since: '2026-12-16',
    });
    expect(week.map((day) => day.status))
      .toEqual(['rest', 'rest', 'missed', 'rest', 'planned', 'rest', 'rest']);
  });

  it('finds the next training day (AC-022.2)', () => {
    const weekdays = [1, 3, 5] as const;
    expect(TrainingWeek.nextTrainingDay({ today: '2026-12-18', weekdays, doneToday: false })).toBe('2026-12-18');
    expect(TrainingWeek.nextTrainingDay({ today: '2026-12-18', weekdays, doneToday: true })).toBe('2026-12-21');
    expect(TrainingWeek.nextTrainingDay({ today: '2026-12-19', weekdays, doneToday: false })).toBe('2026-12-21');
    expect(TrainingWeek.nextTrainingDay({ today: '2026-12-19', weekdays: null, doneToday: false })).toBeNull();
    expect(TrainingWeek.nextTrainingDay({ today: '2026-12-18', weekdays: [5], doneToday: true })).toBe('2026-12-25');
  });

  it('counts planned days over a span', () => {
    expect(TrainingWeek.plannedDays('2026-12-14', '2026-12-20', [1, 3, 5])).toBe(3);
    expect(TrainingWeek.plannedDays('2026-12-15', '2026-12-17', [1, 3, 5])).toBe(1);
    expect(TrainingWeek.plannedDays('2026-12-20', '2026-12-14', [1])).toBe(0);
  });
});
