import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import { harmSignals } from './compound-scenes';
import { noHarm } from './harm-control';
import { harmOf } from './harm-use';
import {
  circumstances, harmCompounds, harmItems, substanceKind,
} from './harm-items';

const product = (slug: string, type: Product['type'], effects: string[] = []): Product => ({
  id: slug,
  slug,
  name: slug,
  type,
  categoryId: null,
  lifecycle: 'published',
  contentOrigin: 'operator',
  importedAt: null,
  facts: {
    evidenceGrade: null,
    safetyGrade: null,
    regulatoryStatus: null,
    halfLife: null,
    vialSize: null,
    commonDose: null,
    primaryRoute: null,
    storageTemperature: null,
    needsRefrigeration: false,
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  },
  texts: {},
  profile: {
    synonyms: [],
    productClass: null,
    externalId: null,
    doseFrequency: null,
    cycleMinWeeks: null,
    cycleMaxWeeks: null,
    pctRequired: true,
    ancillaryRequired: true,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: null,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: null,
  },
  updatedAt: '2026-12-19T00:00:00.000Z',
  publishedAt: '2026-12-19T00:00:00.000Z',
  compounded: false,
  visibility: 'public',
  creatorGroupId: null,
  reviewedBy: null,
  reviewedAt: null,
  components: [],
  scientificName: null,
  guide: {
    insights: {
      sideEffects: effects.map((name) => ({
        name, tier: 'common', incidencePct: null, placeboPct: null, mitigation: null,
      })),
    },
  } as unknown as Product['guide'],
});

const stored = (...slugs: string[]) => slugs.map((slug) => ({
  slug, name: slug, label: slug, summary: 'x', care: null, place: null,
}));

describe('harm control', () => {
  it('holds every supply, and a peptide or a supplement only with a record (023/AC-007.4)', () => {
    const items = harmItems([
      product('nolvadex', 'supply'), product('hcg', 'peptide'), product('bpc-157', 'peptide'),
      product('serenoa', 'supplement'), product('dianabol', 'steroid'), product('ostarine', 'SARM'),
    ], ['hcg', 'serenoa', 'dianabol', 'ostarine', 'ausente'].map((productSlug) => ({ productSlug })));
    expect(items.map(({ slug }) => slug)).toEqual(['nolvadex', 'hcg', 'serenoa']);
    // A source that says an item is used is enough; one that says it causes or warns is not.
    const said = harmItems(
      ['a', 'b', 'c'].map((slug) => product(slug, 'peptide')),
      [],
      [
        { productSlug: 'a', role: 'control' }, { productSlug: 'b', role: 'cause' },
        { productSlug: 'c', role: 'limit' },
      ],
    );
    expect(said.map(({ slug }) => slug)).toEqual(['a']);
  });

  it('names what each item is', () => {
    const herb = product('serenoa', 'supplement');
    herb.profile.productClass = 'Botanical';
    expect([
      product('a', 'supply'), product('b', 'peptide'), product('c', 'supplement'), herb,
    ].map((own) => substanceKind(own, [{ name: 'Botanical', label: 'Botânico', plant: true }]))).toEqual(['Fármaco', 'Peptídeo', 'Suplemento', 'Planta']);
  });

  it('answers to one compound in use with only what its records name (023/AC-016.1)', () => {
    const items = [product('cabergoline', 'supply'), product('hcg', 'peptide'), product('nac', 'supplement')];
    const steroids = [product('trenbolone', 'steroid'), product('winstrol', 'steroid'), product('rad-140', 'SARM')];
    const contexts = [
      { productSlug: 'cabergoline', collateral: 'Prolactina', cycle: 'Trenbolone' },
      { productSlug: 'hcg', collateral: 'Eixo hormonal', cycle: 'trenbolone' },
      { productSlug: 'hcg', collateral: 'Eixo hormonal', cycle: null },
      { productSlug: 'nac', collateral: 'Fígado', cycle: 'Esteroides orais' },
      { productSlug: 'nac', collateral: 'Fígado', cycle: 'RAD 140' },
    ];
    // A cycle that names no published compound offers none.
    const compounds = harmCompounds([...items, ...steroids], contexts);
    expect(compounds).toEqual([
      { slug: 'rad-140', name: 'rad-140', type: 'SARM' },
      { slug: 'trenbolone', name: 'trenbolone', type: 'steroid' },
    ]);
    const domain = {
      ...noHarm, items, contexts, compounds,
    };
    const own = harmOf(domain, compounds[1]!);
    expect(own.items.map(({ slug }) => slug)).toEqual(['cabergoline', 'hcg']);
    expect(own.contexts).toEqual(contexts.slice(0, 2));
  });

  it('answers to a source with every item of its collateral (023/AC-016.4, AC-017.1)', () => {
    const items = [
      product('cabergoline', 'supply'), product('nac', 'supplement'), product('tudca', 'supplement'),
    ];
    const contexts = [
      { productSlug: 'cabergoline', collateral: 'Prolactina', cycle: 'Trenbolone' },
      { productSlug: 'nac', collateral: 'Fígado', cycle: 'Winstrol' },
      { productSlug: 'tudca', collateral: 'Pump', cycle: 'Winstrol' },
    ];
    const row = (productSlug: string, collateralSlug: string) => ({
      productSlug,
      collateralSlug,
      role: 'cause' as const,
      scope: 'class' as const,
      kind: 'review' as const,
      statement: 'Descrito.',
      sourceTitle: 'Fonte',
      sourceUrl: 'https://example.test',
    });
    const evidence = [
      row('ostarine', 'figado'), row('ostarine', 'acne'), row('winstrol', 'figado'),
    ];
    const compounds = harmCompounds([product('ostarine', 'SARM')], contexts, evidence);
    const domain = {
      items, contexts, compounds, collaterals: stored('acne', 'figado'), evidence, paths: [], effects: [], places: [], classes: [],
    };
    const own = harmOf(domain, compounds[0]!);
    // No record names Ostarine, so the liver keeps its item and the acne has none.
    expect(harmSignals(own.items, own).map(({ key, items: its, recorded }) => (
      [key, its.map(({ slug }) => slug), recorded]))).toEqual([
      ['acne', [], false], ['figado', ['nac'], false],
    ]);
  });

  it('offers an item through a driver only when the compound goes through it (023/FR-017)', () => {
    const row = (productSlug: string, collateralSlug: string, role: 'cause' | 'control' | 'limit') => ({
      productSlug,
      collateralSlug,
      role,
      scope: 'compound' as const,
      kind: 'review' as const,
      statement: 'Descrito.',
      sourceTitle: 'Fonte',
      sourceUrl: 'https://example.test',
    });
    const evidence = [
      row('serenoa', 'dht', 'control'), row('testosterone', 'virilizacao', 'cause'),
      row('primobolan', 'virilizacao', 'cause'), row('primobolan', 'dht', 'limit'),
    ];
    const items = [product('serenoa', 'supplement')];
    const compounds = harmCompounds([
      product('testosterone', 'steroid'), product('primobolan', 'steroid'),
    ], [], evidence);
    const domain = {
      items,
      contexts: [],
      compounds,
      collaterals: stored('dht', 'virilizacao'),
      evidence,
      effects: [],
      paths: [{
        causeSlug: 'dht', effectSlug: 'virilizacao', statement: 'Leva.', sourceTitle: 'Fonte', sourceUrl: 'https://example.test',
      }],
      places: [],
      classes: [],
    };
    const itemsFor = (slug: string) => harmOf(domain, compounds.find((own) => own.slug === slug)!)
      .items.map((own) => own.slug);
    expect(itemsFor('testosterone')).toEqual(['serenoa']);
    expect(itemsFor('primobolan')).toEqual([]);
  });

  it('writes only the circumstances that are stored (023/AC-008.3)', () => {
    expect(circumstances([{}])).toEqual([]);
    expect(circumstances([
      { cycle: 'D' }, { cycle: 'B' }, { cycle: 'A' }, { cycle: 'C' }, { cycle: 'A' },
      { complaint: 'Cãibra', sex: 'female' }, { sex: 'male' },
    ])).toEqual(['Ciclo: A, B, C e mais 1', 'Queixa: Cãibra (mulheres)', 'Homens']);
  });
});
