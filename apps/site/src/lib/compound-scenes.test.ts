import { describe, expect, it } from 'bun:test';
import type { Product } from './catalog';
import {
  durationProp, horizonOf, rhythm, spreadForms, supplyDrawers, timedForms, timedProp,
} from './compound-scenes';
import {
  inObjective, isObjective, objectiveLabel, objectives, scoresOf,
} from './objectives';

const item = (slug: string, change: {
  halfLife?: string; profile?: object; type?: string;
} = {}) => ({
  id: slug,
  slug,
  name: slug.toUpperCase(),
  type: change.type ?? 'steroid',
  facts: { halfLife: change.halfLife ?? null },
  profile: { productClass: null, doseFrequency: null, ...change.profile },
}) as unknown as Product;

describe('compound scenes (005/FR-028, FR-029)', () => {
  it('lists every readable half-life from the shortest, and leaves doubt out', () => {
    const forms = timedForms([
      item('b', { halfLife: 'Propionate: 2–3D; Enanthate: 7–10D' }),
      item('a', { halfLife: '~9HR' }),
      item('c', { halfLife: 'Unknown' }),
    ]);
    expect(forms.map(({ slug, form, range }) => [slug, form, range])).toEqual([
      ['a', null, '9 h'], ['b', 'propionato', '2–3 dias'], ['b', 'enantato', '7–10 dias'],
    ]);
    expect(forms[0]?.href).toBe('/esteroides/a');
  });

  it('spreads the featured forms over the whole range, one for each item', () => {
    const forms = timedForms(Array.from({ length: 12 }, (_, index) => (
      item(`i${index}`, { halfLife: `${index + 1}D` })
    )).concat(item('two', { halfLife: 'Acetate: 1D; Decanoate: 20D' })));
    const spread = spreadForms(forms, 5);
    expect(spread).toHaveLength(5);
    expect(spread[0]?.slug).toBe('i0');
    expect(spread.at(-1)).toMatchObject({ slug: 'two', form: 'decanoato' });
    expect(new Set(spread.map(({ slug }) => slug)).size).toBe(5);
    expect(spreadForms(forms.slice(0, 2), 5)).toHaveLength(2);
  });

  it('empties a vial and a ring by the published half-life', () => {
    const form = { form: null, low: 12, high: 24 };
    expect(timedProp('ampoule', form, 24, '#fff')).toMatchObject({ low: 0.25, high: 0.5 });
    const dial = timedProp('dial', form, 40, '#fff');
    expect(dial).toMatchObject({ kind: 'dial', hour: 23 });
    if (dial.kind !== 'dial') throw new Error('a ring is expected');
    expect(dial.low).toHaveLength(24);
    expect(dial.low[12]).toBeCloseTo(0.5);
    expect(dial.high[12]).toBeGreaterThan(dial.low[12]!);
  });

  it('fills a vial of the list by its duration, and keeps the shortest one visible', () => {
    const full = durationProp({ form: null, low: 500, high: 576 }, 576, '#fff');
    const least = durationProp({ form: null, low: 0.01, high: 0.01 }, 576, '#fff');
    expect(full).toMatchObject({ high: 1 });
    expect(least).toMatchObject({ low: 0.06, high: 0.06 });
  });

  it('ends the slider where the longest form is almost over', () => {
    const form = (high: number) => ({ form: null, low: high, high });
    expect(horizonOf('dial', [form(44)])).toBe(23);
    expect(horizonOf('ampoule', [form(9)])).toBe(48);
    expect(horizonOf('ampoule', [form(576)])).toBe(2304);
    expect(horizonOf('ampoule', [])).toBe(24);
  });

  it('puts an item in the jar of each objective it is scored for', () => {
    const products = [
      item('creatina', { type: 'supplement', profile: { strengthScore: 6, muscleGrowthScore: 5, cognitionScore: 1 } }),
      item('betaina', { type: 'supplement', profile: { strengthScore: 4 } }),
    ];
    const jars = objectives(products);
    expect(jars.map(({ key }) => key)).toEqual(['massa', 'forca']);
    expect(jars[1]?.items.map(({ slug }) => slug)).toEqual(['creatina', 'betaina']);
    expect(inObjective(products[0]!, 'foco')).toBe(false);
    expect(scoresOf(products[0]!).map(({ label }) => label)).toEqual(['Força', 'Massa', 'Foco']);
    expect([isObjective('forca'), isObjective('toString'), objectiveLabel('foco')]).toEqual([true, false, 'Foco']);
  });

  it('reads how many times a day, and never guesses it', () => {
    expect(rhythm(item('a', { profile: { doseFrequency: 'twice-daily' } }))).toEqual({ label: 'Duas vezes ao dia', perDay: 2 });
    expect(rhythm(item('a', { profile: { doseFrequency: 'weekly' } })).perDay).toBe(0);
    expect(rhythm(item('a'))).toEqual({ label: '', perDay: 0 });
  });

  it('opens one drawer for each class, with the unknown ones at the end', () => {
    const supply = (slug: string, productClass: string | null) => item(slug, { type: 'supply', profile: { productClass } });
    const drawers = supplyDrawers([
      supply('z', null),
      supply('dim', 'Estrogen Metabolism Modulator'),
      supply('clomid', 'SERM (Selective Estrogen Receptor Modulator)'),
      supply('anastrozole', 'Non-Steroidal Aromatase Inhibitor'),
      supply('letrozole', 'Aromatase Inhibitor'),
    ]);
    expect(drawers.map(({ label, items }) => [label, items.length])).toEqual([
      ['Aromatase', 2], ['SERMs', 1], ['Estrogênio', 1], ['Outros', 1],
    ]);
  });
});
