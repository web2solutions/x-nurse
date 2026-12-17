import { describe, expect, it } from 'bun:test';
import NutritionReminders, { type NutritionReminderChoices } from './nutrition-reminders';

const zone = 'America/Sao_Paulo';
const { initial } = NutritionReminders;
const at = (instant: string) => new Date(instant);

const meals = (times: Partial<NutritionReminderChoices['meals']['times']>) => new NutritionReminders({
  ...initial,
  meals: { enabled: true, times: { ...initial.meals.times, ...times } },
});

describe('nutrition reminders (014/FR-061)', () => {
  it('starts with both off', () => {
    const none = new NutritionReminders(initial);
    expect(none.due(at('2026-12-17T15:30:00Z'), zone)).toEqual([]);
    expect(none.due(at('2026-12-17T12:00:00Z'), zone)).toEqual([]);
  });

  it('opens at the local time and closes 30 minutes later', () => {
    const lunch = [{ key: 'meal:lunch', localDay: '2026-12-17', mealSlot: 'lunch' }];
    const reminders = meals({});
    expect(reminders.due(at('2026-12-17T15:29:59Z'), zone)).toEqual([]);
    expect(reminders.due(at('2026-12-17T15:30:00Z'), zone)).toEqual(lunch as never);
    expect(reminders.due(at('2026-12-17T15:59:59Z'), zone)).toEqual(lunch as never);
    expect(reminders.due(at('2026-12-17T16:00:00Z'), zone)).toEqual([]);
  });

  it('keeps a late reminder on the day before after midnight', () => {
    expect(meals({ supper: '23:50' }).due(at('2026-12-18T03:05:00Z'), zone)).toEqual([
      { key: 'meal:supper', localDay: '2026-12-17', mealSlot: 'supper' },
    ]);
  });

  it('skips a meal with no time', () => {
    expect(meals({ lunch: null }).due(at('2026-12-17T15:35:00Z'), zone)).toEqual([]);
  });

  it('repeats water from the start to the end (AC-061.4)', () => {
    const water = new NutritionReminders({
      ...initial, water: { ...initial.water, enabled: true },
    });
    const keys = (instant: string) => water.due(at(instant), zone).map(({ key }) => key);
    expect(keys('2026-12-17T12:00:00Z')).toEqual(['water:09:00']);
    expect(keys('2026-12-17T14:05:00Z')).toEqual(['water:11:00']);
    expect(keys('2026-12-17T14:45:00Z')).toEqual([]);
    expect(keys('2026-12-17T22:00:00Z')).toEqual(['water:19:00']);
    expect(keys('2026-12-17T23:05:00Z')).toEqual([]);
  });

  it('never passes the end when the interval does not divide the range', () => {
    const water = new NutritionReminders({
      ...initial,
      water: {
        enabled: true, start: '09:00', end: '12:30', everyMinutes: 90,
      },
    });
    expect(water.due(at('2026-12-17T15:00:00Z'), zone).map(({ key }) => key)).toEqual(['water:12:00']);
    expect(water.due(at('2026-12-17T16:30:00Z'), zone)).toEqual([]);
  });
});
