import { describe, expect, it } from 'bun:test';
import {
  accumulation, blendDraw, convertIu, convertMass, discardDate, num, reverseDose, scaleUnits,
  titrationLadder,
} from './tools';

describe('K1–K4: local calculator math', () => {
  it('reads comma decimals and rejects blanks', () => {
    expect(num('2,5')).toBe(2.5);
    expect(num(' ')).toBeNaN();
  });

  it('converts mass, IU from a label factor, and syringe scales', () => {
    expect(convertMass(2, 'mg')).toEqual({ mg: 2, mcg: 2000 });
    expect(convertMass(250, 'mcg')).toEqual({ mg: 0.25, mcg: 250 });
    expect(convertMass(0, 'mg')).toBeNull();
    expect(convertIu(10, 3)?.mcg).toBeCloseTo(3333.33, 1);
    expect(convertIu(10, 0)).toBeNull();
    expect(scaleUnits(0.5)).toEqual([
      { scale: 40, units: 20 }, { scale: 100, units: 50 },
      { scale: 200, units: 100 }, { scale: 300, units: 150 },
    ]);
    expect(scaleUnits(Number.NaN)).toBeNull();
  });

  it('splits a blend draw by component and refuses a draw larger than the vial', () => {
    expect(blendDraw([{ name: 'A', mg: 10 }, { name: ' ', mg: 5 }, { name: 'C', mg: 0 }], 2, 10)).toEqual({
      ml: 0.1, parts: [{ name: 'A', mcg: 500 }, { name: 'Componente', mcg: 250 }],
    });
    expect(blendDraw([{ name: 'A', mg: 10 }], 0.05, 10)).toBeNull();
    expect(blendDraw([], 2, 10)).toBeNull();
  });

  it('turns units back into an amount on any scale', () => {
    expect(reverseDose(5, 2, 10)).toEqual({ ml: 0.1, mcg: 250, dosesPerVial: 20 });
    expect(reverseDose(5, 2, 10, 40)?.mcg).toBeCloseTo(625);
    expect(reverseDose(5, 0.05, 10)).toBeNull();
    expect(reverseDose(-1, 2, 10)).toBeNull();
  });

  it('builds a titration ladder up to the ceiling, capped at 52 steps', () => {
    const ladder = titrationLadder(0.25, 0.25, 4, 1, new Date(2026, 0, 1));
    expect(ladder?.map((s) => [s.week, s.amount]))
      .toEqual([[1, 0.25], [5, 0.5], [9, 0.75], [13, 1]]);
    expect(ladder?.[1]?.date.getDate()).toBe(29);
    expect(titrationLadder(1, 0.001, 1, 10, new Date())?.length).toBe(52);
    expect(titrationLadder(2, 1, 1, 1, new Date())).toBeNull();
    expect(titrationLadder(1, 1, 1, 2, new Date('x'))).toBeNull();
  });

  it('adds days for the discard date', () => {
    expect(discardDate(new Date(2026, 11, 25), 28)?.getDate()).toBe(22);
    expect(discardDate(new Date(2026, 11, 25), 0)).toBeNull();
    expect(discardDate(new Date('x'), 3)).toBeNull();
  });

  it('models accumulation and its steady state', () => {
    const model = accumulation(24, 24, 10, 1);
    expect(model?.peaks[0]).toMatchObject({ dose: 1, peak: 1 });
    expect(model?.peaks[0]?.trough).toBeCloseTo(0.5, 3);
    expect(model?.steadyPeak).toBeCloseTo(2, 5);
    expect(model?.peaks[9]?.peak).toBeLessThan(2);
    expect(model?.samples[0]).toEqual({ hour: 0, level: 1 });
    expect(model?.end).toBe(24 * 10 + 96);
    expect(accumulation(1, 24, 2)?.samples.length).toBeGreaterThan(200);
    expect(accumulation(0, 24, 2)).toBeNull();
  });
});
