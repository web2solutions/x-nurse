import { describe, expect, it } from 'bun:test';
import type { Product } from './catalog';
import {
  durationProp, horizonOf, rhythm, spreadForms, harmSignals, timedForms, timedProp,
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

  const supply = (slug: string, productClass: string | null, halfLife: string | null = null) => (
    item(slug, { type: 'supply', halfLife: halfLife ?? undefined, profile: { productClass } }));

  it('never ties a supply by its class: without a record or a source it says so (AC-028.10)', () => {
    const signals = harmSignals([
      supply('z', null), supply('clomid', 'SERM (Selective Estrogen Receptor Modulator)'),
    ]);
    expect(signals.map(({ key, place, items }) => [key, place, items.length])).toEqual([
      ['sem-colateral-gravado', null, 2],
    ]);
    expect(harmSignals([])).toEqual([]);
  });

  it('puts an item of any type under the collateral of its contexts (005/AC-028.11)', () => {
    const plant = item('serenoa', { type: 'supplement', profile: { productClass: 'Botanical' } });
    const peptide = item('hcg', { type: 'peptide' });
    const collateral = (slug: string, name: string, place: string) => ({
      slug, name, label: name, summary: 'x', care: null, place,
    });
    const spot = (slug: string) => ({
      slug,
      name: slug,
      system: null,
      women: null,
      men: {
        x: 0, y: 0, z: 0, concepts: ['FMA1'],
      },
    });
    const signals = harmSignals([plant, peptide, supply('nolvadex', 'SERM')], {
      collaterals: [
        collateral('dht', 'DHT', 'topo-da-cabeca'), collateral('eixo-hormonal', 'Eixo hormonal', 'testiculo'),
      ],
      places: [spot('topo-da-cabeca'), spot('testiculo')],
      classes: [
        { name: 'Botanical', label: 'Botânico', plant: true }, { name: 'SERM', label: 'Modulador', plant: false },
      ],
      contexts: [
        { productSlug: 'serenoa', collateral: 'DHT', cycle: 'Winstrol' },
        {
          productSlug: 'serenoa', collateral: 'DHT', complaint: 'Virilização', sex: 'female' as const,
        },
        { productSlug: 'hcg', collateral: 'Eixo hormonal' },
        { productSlug: 'nolvadex', collateral: 'Colateral novo' },
        { productSlug: 'ausente', collateral: 'Queda' },
      ],
    });
    expect(signals.map(({ key, place, items }) => (
      [key, place?.slug ?? null, items.map((own) => [own.kind, own.note, own.href])])))
      .toEqual([
        ['dht', 'topo-da-cabeca', [['Planta', 'Botânico', '/suplementos/serenoa']]],
        ['eixo-hormonal', 'testiculo', [['Peptídeo', '', '/peptideos/hcg']]],
        ['colateral-novo', null, [['Fármaco', 'Modulador', '/controle-de-danos/nolvadex']]],
      ]);
    // One item once, with every circumstance of its records.
    expect(signals[0]!.items[0]!.lines).toEqual(['Ciclo: Winstrol', 'Queixa: Virilização (mulheres)']);
  });

  it('carries an item through the collateral it acts on (023/FR-017)', () => {
    const plant = item('serenoa', { type: 'supplement', profile: { productClass: 'Botanical' } });
    const row = (productSlug: string, collateralSlug: string, role: 'cause' | 'control' | 'limit') => ({
      productSlug,
      collateralSlug,
      role,
      scope: 'compound' as const,
      kind: 'review' as const,
      statement: `${productSlug} ${role}`,
      sourceTitle: 'Fonte',
      sourceUrl: 'https://example.test',
    });
    const path = {
      causeSlug: 'dht', effectSlug: 'virilizacao', statement: 'Leva.', sourceTitle: 'Fonte', sourceUrl: 'https://example.test',
    };
    const signals = harmSignals([plant, item('pt-141', { type: 'peptide' })], {
      compounds: [{ slug: 'winstrol', name: 'Winstrol', type: 'steroid' }],
      collaterals: [{
        slug: 'dht', name: 'DHT', label: 'DHT', summary: 'x', place: null, care: null,
      }, {
        slug: 'libido-e-erecao', name: 'Libido', label: 'Libido', summary: 'x', place: null, care: null,
      }, {
        slug: 'virilizacao',
        name: 'Virilização',
        label: 'Virilização',
        summary: 'x',
        place: null,
        care: { text: 'Parar.', sourceTitle: 'Bula', sourceUrl: 'https://example.test' },
      }],
      evidence: [
        row('serenoa', 'dht', 'control'), row('pt-141', 'libido-e-erecao', 'control'),
        row('winstrol', 'virilizacao', 'cause'), row('winstrol', 'dht', 'limit'),
      ],
      paths: [path],
      places: [{
        slug: 'laringe',
        name: 'Laringe',
        system: null,
        women: null,
        men: {
          x: 0, y: 0, z: 0, concepts: ['FMA1'],
        },
      }],
      effects: ['laringe', 'fora-do-atlas'].map((placeSlug) => ({
        collateralSlug: 'virilizacao', placeSlug, sex: 'women' as const, what: 'A voz engrossa', how: 'x', look: null, sourceTitle: 'x', sourceUrl: 'https://example.test',
      })),
    });
    const of = (key: string) => signals.find((signal) => signal.key === key)!;
    expect(of('virilizacao').items.map(({ slug, via }) => [slug, via])).toEqual([['serenoa', 'DHT']]);
    expect(of('virilizacao').drivers.map(({ key, label }) => [key, label])).toEqual([['dht', 'DHT']]);
    expect(of('virilizacao').care?.text).toBe('Parar.');
    // An effect in a place that is not stored has no point, so it is left out (023/FR-022).
    expect(of('virilizacao').effects.map(({ place }) => place.name)).toEqual(['Laringe']);
    expect(of('dht').effects).toEqual([]);
    expect(of('dht').leads.map(({ key }) => key)).toEqual(['virilizacao']);
    expect(of('dht').items[0]!.via).toBe('');
    // A peptide with a source and no record has its collateral.
    expect(of('libido-e-erecao').items.map(({ kind }) => kind)).toEqual(['Peptídeo']);
    // A limit is a warning: it is no cause, and it is not among the sources.
    expect(of('dht').causes).toEqual([]);
    expect(signals.flatMap(({ sources }) => sources).some(({ role }) => role === 'limit')).toBe(false);
  });

  it('shows a class without a stored name as published, and leaves out a half-life in doubt', () => {
    const note = (product: ReturnType<typeof supply>) => harmSignals([product])[0]!.items[0]!;
    expect(note(supply('a', 'SERM novo', '46–50HR'))).toMatchObject({ note: 'SERM novo', halfLife: '46 h a 2,1 dias' });
    expect(note(supply('a', null, 'Unknown (effect ~8–12HR)'))).toMatchObject({ note: '', halfLife: '' });
  });
});
