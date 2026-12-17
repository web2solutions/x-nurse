import { describe, expect, it } from 'bun:test';
import DayBalance from './day-balance';
import PortionAdjustment, { type AdjustablePortion } from './portion-adjustment';

const rice = {
  id: 'rice',
  grams: 100,
  chosen: true,
  per100: {
    calories: 130, protein: 2.5, carbohydrate: 28, fat: 0.2,
  },
};
const chicken = {
  id: 'chicken',
  grams: 100,
  chosen: true,
  per100: {
    calories: 165, protein: 31, carbohydrate: 0, fat: 3.6,
  },
};
const oil = {
  id: 'oil',
  grams: 10,
  chosen: false,
  per100: {
    calories: 884, protein: 0, carbohydrate: 0, fat: 100,
  },
};

const total = (portions: readonly AdjustablePortion[]) => new DayBalance(portions.map((one) => (
  Object.fromEntries(Object.entries(one.per100).map(([key, value]) => (
    [key, ((value ?? 0) * one.grams) / 100]
  )))))).consumed();

const gramsOf = (list: readonly { id: string; grams: number }[]) => (
  Object.fromEntries(list.map(({ id, grams }) => [id, grams]))
);

describe('PortionAdjustment (014/AC-042.1)', () => {
  it('finds the portions that meet a target the foods can reach', () => {
    const wanted = total([{ ...rice, grams: 160 }, { ...chicken, grams: 130 }, oil]);
    const grams = gramsOf(PortionAdjustment.toTarget([rice, chicken, oil], wanted));
    expect(Object.keys(grams)).toEqual(['rice', 'chicken']);
    expect(Math.abs(grams.rice! - 160)).toBeLessThanOrEqual(2);
    expect(Math.abs(grams.chicken! - 130)).toBeLessThanOrEqual(2);
  });

  it('stays between half and twice the grams, however far the target is', () => {
    const far = {
      calories: 9_000, protein: 500, carbohydrate: 900, fat: 300,
    };
    expect(gramsOf(PortionAdjustment.toTarget([rice, chicken, oil], far)))
      .toEqual({ rice: 200, chicken: 200 });
    const near = {
      calories: 50, protein: 2, carbohydrate: 5, fat: 1,
    };
    expect(gramsOf(PortionAdjustment.toTarget([{ ...rice, grams: 25 }, chicken], near)))
      .toEqual({ rice: 13, chicken: 50 });
  });

  it('leaves a food with no known value and a met target as they are', () => {
    const unknown = {
      id: 'tea', grams: 200, chosen: true, per100: { calories: null },
    };
    expect(PortionAdjustment.toTarget([unknown, rice, chicken], total([rice, chicken])))
      .toEqual([
        { id: 'tea', grams: 200 }, { id: 'rice', grams: 100 }, { id: 'chicken', grams: 100 },
      ]);
  });

  it('ignores a part of the target that is zero and answers nothing with no food chosen', () => {
    const noCarbohydrate = {
      calories: 330, protein: 62, carbohydrate: 0, fat: 7.2,
    };
    expect(gramsOf(PortionAdjustment.toTarget([chicken], noCarbohydrate)))
      .toEqual({ chicken: 200 });
    expect(PortionAdjustment.toTarget([oil], noCarbohydrate)).toEqual([]);
  });
});
