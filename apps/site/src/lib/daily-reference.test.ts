import { describe, expect, it } from 'bun:test';
import {
  coverage, dailyReference, densest, plotsOf, shareOf, trackTone,
} from './daily-reference';

describe('daily reference', () => {
  it('keeps the 19-to-30 column for iron, vitamin A, and fiber', () => {
    expect(dailyReference.iron).toMatchObject({ male: 8, female: 18, unit: 'mg' });
    expect(dailyReference.vitaminA).toMatchObject({ male: 900, female: 700, unit: 'µg' });
    expect(dailyReference.fiber).toMatchObject({
      male: 38,
      female: 25,
      unit: 'g',
      kind: 'ai',
    });
    expect(dailyReference.protein).toBeUndefined();
  });

  it('measures 100 g against the reference without capping the share', () => {
    expect(shareOf(27, 90)).toBeCloseTo(0.3);
    expect(shareOf(4968, 900)).toBeGreaterThan(1);
    expect(shareOf(0, 15)).toBe(0);
  });

  it('leaves a conflict out of the reading and ranks the rest by the higher reference', () => {
    const plots = plotsOf([
      {
        field: 'vitaminA',
        conflict: true,
        values: [{ kind: 'working', value: 4968 }, { kind: 'snapshot', value: 16000 }],
      },
      { field: 'vitaminB12', conflict: false, values: [{ kind: 'working', value: 70 }] },
      { field: 'vitaminC', conflict: false, values: [{ kind: 'working', value: 27 }] },
      { field: 'fiber', conflict: false, values: [{ kind: 'working', value: 0 }] },
      { field: 'leucine', conflict: false, values: [{ kind: 'working', value: 1.5 }] },
    ]);
    expect(plots.find((plot) => plot.key === 'vitaminA')).toMatchObject({ conflict: true });
    expect(densest(plots).map((plot) => plot.key)).toEqual(['vitaminB12', 'vitaminC']);
    const { vitaminB12: b12, vitaminC } = dailyReference;
    if (!b12 || !vitaminC) {
      throw new Error('missing reference');
    }
    expect(coverage(70, b12)).toBeGreaterThan(coverage(27, vitaminC));
  });

  it('colors a track from where 100 g sits against both sexes', () => {
    expect(trackTone(6, 8, 18)).toBe('under');
    expect(trackTone(12, 8, 18)).toBe('between');
    expect(trackTone(20, 8, 18)).toBe('over');
    expect(trackTone(15, 15, 15)).toBe('meet');
    expect(trackTone(0, 38, 25)).toBe('under');
  });
});
