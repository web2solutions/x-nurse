import { describe, expect, it } from 'bun:test';

import BlankMinerals from './blank-minerals';
import DayBalance from './day-balance';
import IntakeSeries, { type IntakeDay } from './intake-series';
import LocalDayMath from './local-day';
import NutrientReference, { referencedNutrients } from './nutrient-reference';
import NutrientUnit from './nutrient-unit';
import ObservedExpenditure from './observed-expenditure';
import WeightTrend from './weight-trend';

const amounts = (calories: number) => ({
  calories, protein: calories / 10, carbohydrate: 100, fat: 50,
});

const day = (
  localDay: string,
  calories: number | null,
  target: number | null = 2000,
  waterMl: number | null = null,
): IntakeDay => ({
  localDay,
  intake: calories === null ? null : amounts(calories),
  target: target === null ? null : amounts(target),
  waterMl,
});

describe('LocalDayMath (014/FR-020)', () => {
  it('counts days and completed years', () => {
    expect(LocalDayMath.between('2026-02-28', '2026-03-01')).toBe(1);
    expect(LocalDayMath.between('2026-12-17', '2026-12-17')).toBe(0);
    expect(LocalDayMath.completedYears('1990-12-17', '2026-12-17')).toBe(36);
    expect(LocalDayMath.completedYears('1990-12-18', '2026-12-17')).toBe(35);
    expect(LocalDayMath.completedYears('2027-01-01', '2026-12-17')).toBeNull();
    expect(LocalDayMath.completedYears('ontem', '2026-12-17')).toBeNull();
  });
});

describe('IntakeSeries (014/FR-023, FR-028)', () => {
  it('AC-028.1: leaves a day with no entry out of the mean', () => {
    const series = new IntakeSeries([
      day('2026-12-14', 1800, 2000, 1000),
      day('2026-12-15', null),
      day('2026-12-16', 2100, 2000, 2000),
      day('2026-12-17', 2400),
    ]);
    expect(series.mean()).toEqual({
      days: 3,
      mean: {
        calories: 2100, protein: 210, carbohydrate: 100, fat: 50,
      },
      waterDays: 2,
      waterMl: 1500,
    });
    expect(new IntakeSeries([day('2026-12-15', null)]).mean()).toEqual({
      days: 0, mean: null, waterDays: 0, waterMl: null,
    });
  });

  it('AC-023.1: counts 90% to 110% as inside, and skips a day with no target', () => {
    const inside = (calories: number | null, target: number | null = 2000) => (
      IntakeSeries.inside(day('2026-12-17', calories, target))
    );
    expect([inside(1799), inside(1800), inside(1900), inside(2200), inside(2201)])
      .toEqual([false, true, true, true, false]);
    expect([inside(null), inside(2000, null), inside(2000, 0)]).toEqual([null, null, null]);
    expect(new IntakeSeries([
      day('2026-12-14', 1900), day('2026-12-15', 2600), day('2026-12-16', null),
      day('2026-12-17', 1900, null),
    ]).adherence('2026-12-18')).toEqual({ compared: 2, inside: 1 });
  });

  it('leaves the open day out of the adherence', () => {
    const series = new IntakeSeries([day('2026-12-16', 1900), day('2026-12-17', 400)]);
    expect(series.adherence('2026-12-17')).toEqual({ compared: 1, inside: 1 });
  });

  it('029/AC-052.1 leaves the open day out of the means', () => {
    const series = new IntakeSeries([
      day('2026-12-15', 1800), day('2026-12-16', 2000), day('2026-12-17', 400),
    ]).finished('2026-12-17');
    expect(series.mean()).toMatchObject({ days: 2, mean: { calories: 1900 } });
    expect(series.weeks()).toHaveLength(1);
    expect(new IntakeSeries([day('2026-12-17', 400)]).finished('2026-12-17').mean().mean)
      .toBeNull();
  });

  it('splits the range into weeks and weekdays, Monday first', () => {
    // 2026-12-13 is a Sunday.
    const series = new IntakeSeries([
      day('2026-12-13', 1000), day('2026-12-14', 2000), day('2026-12-15', null),
      day('2026-12-21', 3000),
    ]);
    expect(series.weeks().map(({ from, to, days }) => [from, to, days])).toEqual([
      ['2026-12-13', '2026-12-13', 1],
      ['2026-12-14', '2026-12-15', 1],
      ['2026-12-21', '2026-12-21', 1],
    ]);
    const weekdays = series.weekdays();
    expect(weekdays[0]).toMatchObject({ days: 2, mean: { calories: 2500 } });
    expect(weekdays[1]).toMatchObject({ days: 0, mean: null });
    expect(weekdays[6]).toMatchObject({ days: 1, mean: { calories: 1000 } });
  });
});

describe('WeightTrend (014/FR-021, FR-026)', () => {
  const trend = new WeightTrend([
    { localDay: '2026-12-01', weightKg: 82 },
    { localDay: '2026-12-05', weightKg: 81 },
    { localDay: '2026-12-10', weightKg: 80 },
  ]);

  it('reads the weight of a day, the seven-day mean, and the change', () => {
    expect(trend.at('2026-12-07')?.weightKg).toBe(81);
    expect(trend.at('2026-11-30')).toBeNull();
    expect(trend.mean7('2026-12-05')).toBe(81.5);
    expect(trend.mean7('2026-12-10')).toBe(80.5);
    expect(trend.mean7('2026-12-30')).toBeNull();
    expect(trend.change('2026-12-01', '2026-12-31')).toMatchObject({ changeKg: -2, spanDays: 9 });
    expect(trend.change('2026-12-06', '2026-12-31')).toBeNull();
  });

  it('finds the first record that reaches the target, down or up', () => {
    expect(trend.reached(81, '2026-12-02')?.localDay).toBe('2026-12-05');
    expect(trend.reached(79, '2026-12-02')).toBeNull();
    expect(trend.reached(82, '2026-12-02')?.localDay).toBe('2026-12-01');
    expect(trend.reached(81, '2026-11-01')?.localDay).toBe('2026-12-05');
    const up = new WeightTrend([
      { localDay: '2026-12-01', weightKg: 60 }, { localDay: '2026-12-05', weightKg: 62 },
    ]);
    expect(up.reached(61, '2026-12-01')?.localDay).toBe('2026-12-05');
    expect(new WeightTrend([]).reached(61, '2026-12-01')).toBeNull();
  });
});

describe('ObservedExpenditure (014/FR-027)', () => {
  const weight = (changeKg: number, spanDays: number) => ({
    first: { localDay: '2026-12-01', weightKg: 80 },
    last: { localDay: '2026-12-15', weightKg: 80 + changeKg },
    changeKg,
    spanDays,
  });

  it('subtracts 7,700 kcal for each kilogram gained', () => {
    const of = (changeKg: number) => ObservedExpenditure.of({
      meanIntake: 2000, loggedDays: 20, weight: weight(changeKg, 28),
    }).kcal;
    expect([of(0), of(-1), of(1)]).toEqual([2000, 2275, 1725]);
  });

  it('AC-027.1: says what is missing instead of a number', () => {
    expect(ObservedExpenditure.of({ meanIntake: 2000, loggedDays: 13, weight: weight(-1, 14) }))
      .toEqual({
        kcal: null, loggedDays: 13, missingDays: 1, weightSpanDays: 14, missingWeightDays: 0,
      });
    expect(ObservedExpenditure.of({ meanIntake: null, loggedDays: 0, weight: null }))
      .toEqual({
        kcal: null, loggedDays: 0, missingDays: 14, weightSpanDays: 0, missingWeightDays: 14,
      });
  });
});

describe('NutrientReference (014/FR-024)', () => {
  it('follows sex and age, and answers nothing outside the tables', () => {
    const of = (sex: 'male' | 'female' | 'other' | null, ageYears: number | null) => (
      NutrientReference.of('iron', { sex, ageYears })?.amount
    );
    expect([of('female', 30), of('female', 51), of('male', 30), of('male', 15), of('male', 9)])
      .toEqual([18, 8, 8, 11, 8]);
    expect([of('other', 30), of(null, 30), of('male', null), of('male', 8)])
      .toEqual([undefined, undefined, undefined, undefined]);
    expect(NutrientReference.of('leucine', { sex: 'male', ageYears: 30 })).toBeNull();
    expect(NutrientReference.of('sodium', { sex: 'male', ageYears: 30 }))
      .toEqual({ amount: 1500, kind: 'ai' });
  });

  it('has a value for every age group, in the unit of the catalog', () => {
    referencedNutrients.forEach((key) => {
      expect(NutrientUnit.of(key)).not.toBeNull();
      [9, 14, 19, 31, 51, 71].forEach((ageYears) => (['male', 'female'] as const).forEach((sex) => {
        expect(NutrientReference.of(key, { sex, ageYears })!.amount).toBeGreaterThan(0);
      }));
    });
    expect(NutrientReference.of('copper', { sex: 'male', ageYears: 30 })?.amount).toBe(0.9);
  });
});

describe('BlankMinerals (014/FR-024)', () => {
  const blank = {
    calcium: 0, phosphorus: 0, potassium: 0, sodium: 0, iron: 2,
  };

  it('reads four minerals at zero as unknown, and a single zero as a zero', () => {
    expect(BlankMinerals.isUnknown(blank, 'sodium')).toBe(true);
    expect(BlankMinerals.isUnknown(blank, 'iron')).toBe(false);
    expect(BlankMinerals.isUnknown({ ...blank, potassium: 5 }, 'sodium')).toBe(false);
    expect(BlankMinerals.isUnknown({ calcium: 0, sodium: 0 }, 'sodium')).toBe(false);
    const totals = new DayBalance([blank, { ...blank, potassium: 5 }]).others();
    expect(totals.find(({ key }) => key === 'sodium')).toMatchObject({ known: 1, foods: 2 });
    expect(totals.find(({ key }) => key === 'iron')).toMatchObject({ known: 2, total: 4 });
  });
});
