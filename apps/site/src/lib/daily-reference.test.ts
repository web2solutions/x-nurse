import { describe, expect, it } from 'bun:test';
import {
  dailyNeeds, dailyReference, densest, mainNeeds, mineralKeys, needLevel, plotsOf,
  referenceProfile, shareOf,
  vitaminKeys,
} from './daily-reference';

describe('daily reference', () => {
  // daily-reference-drift.test.ts in packages/adapters compares the amounts with the domain.
  it('has a reference for every vitamin and mineral it lists, and for nothing else', () => {
    expect(Object.keys(dailyReference).sort()).toEqual([...vitaminKeys, ...mineralKeys].sort());
    expect(dailyReference.protein).toBeUndefined();
  });

  it('measures 100 g against the reference without capping the share', () => {
    expect(shareOf(27, 90)).toBeCloseTo(0.3);
    expect(shareOf(4968, 900)).toBeGreaterThan(1);
    expect(shareOf(0, 15)).toBe(0);
  });

  it('leaves a conflict out of the reading and ranks the rest by the reference', () => {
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
  });

  it('colors a bar by how much of the day 100 g gives, and sodium on its own', () => {
    const level = (percent: number | null, key = 'iron') => needLevel({ key, percent });
    expect([null, 0, 4, 5, 19, 20, 99, 100, 400].map((percent) => level(percent)))
      .toEqual(['none', 'low', 'low', 'some', 'some', 'high', 'high', 'full', 'full']);
    expect(level(100, 'sodium')).toBe('over');
    expect(level(99, 'sodium')).toBe('high');
  });

  it('says the sex and the age of the reference', () => {
    expect(referenceProfile).toEqual([['Sexo', 'masculino'], ['Idade', '31 a 50 anos']]);
  });

  it('gives the day of each nutrient, and never reads a missing amount as zero', () => {
    const [iron, calcium] = dailyNeeds(['iron', 'calcium', 'leucine'], { iron: 4 });
    expect(iron).toMatchObject({ amount: 4, need: 8, percent: 50 });
    expect(calcium).toMatchObject({ amount: null, percent: null });
  });

  it('summarizes what 100 g covers most, without sodium and fiber', () => {
    const amounts = {
      sodium: 9000, fiber: 90, iron: 14, zinc: 1.1, vitaminC: 50, calcium: 900, copper: 0,
    };
    expect(mainNeeds(amounts, 3).map(({ key }) => key)).toEqual(['iron', 'calcium', 'vitaminC']);
  });
});
