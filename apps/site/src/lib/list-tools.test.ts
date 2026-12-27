import { describe, expect, it } from 'bun:test';
import type { FoodMacros, PublicFoodSummary, StackSummary } from '@x-nurse/contracts';
import type { Product } from './catalog';
import { noHarm } from './harm-control';
import {
  bestRank, energyShares, proteinPer100Kcal, rankings,
} from './food-reading';
import { plateFoods } from './food-scenes';
import { itemFacts, programFacts, stackFacts } from './item-facts';
import {
  bandsOf, countBands, inBand, keepBand, programBands, stackBands,
} from './list-bands';

const item = (slug: string, type: string, change: {
  halfLife?: string; productClass?: string; sequence?: string; molarMass?: number;
  route?: string; frequency?: string; cycle?: [number | null, number | null];
} = {}) => ({
  id: slug,
  slug,
  name: slug,
  type,
  facts: { halfLife: change.halfLife ?? null, primaryRoute: change.route ?? null },
  profile: {
    productClass: change.productClass ?? null,
    doseFrequency: change.frequency ?? null,
    cycleMinWeeks: change.cycle?.[0] ?? null,
    cycleMaxWeeks: change.cycle?.[1] ?? null,
  },
  index: { sequence: change.sequence ?? null, molarMass: change.molarMass ?? null },
}) as unknown as Product;
const slugs = (products: Product[]) => products.map(({ slug }) => slug);

describe('list bands (005/AC-029.4)', () => {
  const steroids = [
    item('day', 'steroid', { halfLife: '24HR' }),
    item('week', 'steroid', { halfLife: '7D' }),
    item('both', 'steroid', { halfLife: 'Propionate: 2–3D; Enanthate: 7–10D' }),
    item('unknown', 'steroid', { halfLife: 'Unknown' }),
  ];

  it('counts an item in the band of each form, and an unreadable one in none', () => {
    expect(bandsOf(steroids).map(({ key, count }) => [key, count])).toEqual([
      ['ate-um-dia', 1], ['ate-uma-semana', 2], ['mais-de-uma-semana', 1],
    ]);
    expect(slugs(inBand(steroids, 'ate-uma-semana'))).toEqual(['week', 'both']);
    expect(slugs(inBand(steroids, 'mais-de-uma-semana'))).toEqual(['both']);
  });

  it('keeps every item for an unknown key, and offers no single band', () => {
    expect(inBand(steroids, '')).toHaveLength(4);
    expect(inBand(steroids, 'inventada')).toHaveLength(4);
    expect(bandsOf(steroids.slice(0, 1))).toEqual([]);
    expect(bandsOf([])).toEqual([]);
    expect(bandsOf([item('a', 'supplement'), item('b', 'supplement')])).toEqual([]);
  });

  it('counts the result of the other filters, and lets the visitor leave a chosen band', () => {
    const result = steroids.slice(0, 1);
    expect(bandsOf(steroids, result)).toEqual([]);
    expect(bandsOf(steroids, result, 'mais-de-uma-semana').map(({ key, count }) => [key, count]))
      .toEqual([['ate-um-dia', 1], ['mais-de-uma-semana', 0]]);
    expect(inBand(steroids, 'mais-de-uma-semana', result)).toEqual([]);
    expect(slugs(inBand(steroids, '', result))).toEqual(['day']);
    expect(bandsOf(steroids, result, 'inventada')).toEqual([]);
  });

  it('bands peptides by chain and supplies by collateral', () => {
    const peptides = [
      item('short', 'peptide', { sequence: 'GHK' }),
      item('medium', 'peptide', { sequence: 'GEPPPGKPADDAGLV' }),
      item('none', 'peptide'),
    ];
    expect(bandsOf(peptides).map(({ key }) => key)).toEqual(['curtos', 'medios']);
    expect(slugs(inBand(peptides, 'curtos'))).toEqual(['short']);
    const supplies = [
      item('serm', 'supply', { productClass: 'SERM' }),
      item('caber', 'supply', { productClass: 'Dopamine D2 Agonist' }),
    ];
    const domain = {
      ...noHarm,
      contexts: [
        { productSlug: 'serm', collateral: 'Estrogênio' }, { productSlug: 'caber', collateral: 'Prolactina' },
      ],
    };
    const bands = bandsOf(supplies, supplies, '', domain);
    expect(bands).toHaveLength(2);
    bands.forEach(({ key, count }) => {
      expect(key).toMatch(/^[a-z0-9-]+$/u);
      expect(inBand(supplies, key, supplies, domain)).toHaveLength(count);
    });
  });
});

describe('stack and program lists (005/AC-029.4, AC-029.5)', () => {
  const stack = (slug: string, weekTo: number | null, change: Partial<StackSummary> = {}) => ({
    slug,
    name: slug,
    categories: ['recovery'],
    risk: 'Low',
    summary: 'x',
    weekFrom: weekTo === null ? null : 1,
    weekTo,
    span: 'week',
    compounds: 2,
    memberSlugs: [],
    controlStack: false,
    ...change,
  }) satisfies StackSummary;
  const stacks = [
    stack('eight', 8), stack('nine', 9), stack('sixteen', 16), stack('year', 52),
    stack('days', 14, { span: 'day' }), stack('timeless', null),
    stack('bare', 8, { compounds: 0 }),
  ];
  const program = (id: string, days: number | null, sets = 0) => ({
    id, title: id, volume: days === null ? null : { days, sets },
  });

  it('bands stacks by their weeks, and leaves out the ones without them', () => {
    expect(countBands(stackBands, stacks).map(({ count }) => count)).toEqual([2, 2, 1]);
    expect(keepBand(stackBands, 'ate-8-semanas', stacks).map(({ slug }) => slug)).toEqual(['eight', 'days']);
    expect(keepBand(stackBands, '', stacks)).toHaveLength(7);
  });

  it('bands programs by their published days', () => {
    const programs = [program('a', 4, 40), program('b', 1, 9), program('c', 4, 30), program('d', null)];
    const rules = programBands(programs);
    expect(countBands(rules, programs).map(({ key, label, count }) => [key, label, count]))
      .toEqual([['1-dia', '1 dia', 1], ['4-dias', '4 dias', 2]]);
    expect(keepBand(rules, '4-dias', programs).map(({ id }) => id)).toEqual(['a', 'c']);
  });

  it('states only the published facts', () => {
    expect(stackFacts(stack('a', 8))).toEqual([
      ['Objetivo', expect.any(String)], ['Compostos', '2'], ['Risco descrito', expect.any(String)],
    ]);
    expect(stackFacts(stack('b', 8, { categories: [], risk: null }))).toEqual([['Compostos', '2']]);
    expect(programFacts(program('a', 4, 42))).toEqual([
      ['Dias', '4'], ['Séries', '42'], ['Média por dia', '10,5 séries'],
    ]);
    expect(programFacts(program('b', null))).toEqual([]);
    expect(programFacts(program('c', 0))).toEqual([['Dias', '0'], ['Séries', '0']]);
  });
});

describe('item facts (005/AC-029.5)', () => {
  it('lists the published facts in order and leaves the absent ones out', () => {
    expect(itemFacts(item('empty', 'steroid'))).toEqual([]);
    const facts = itemFacts(item('full', 'peptide', {
      halfLife: '4HR', productClass: 'Peptide', sequence: 'GHK', molarMass: 340.38, cycle: [4, 8],
    }));
    expect(facts).toEqual([
      ['Meia-vida', '4HR'], ['Classe', 'Peptide'], ['Ciclo', '4–8 sem'],
      ['Massa', '340,4 g/mol'], ['Sequência', '3 aminoácidos'],
    ]);
  });

  it('does not repeat the category as a class, nor print a broken cycle', () => {
    expect(itemFacts(item('same', 'supply', { productClass: 'SERM' }), 'serm')).toEqual([]);
    expect(itemFacts(item('one', 'SARM', { cycle: [8, 8] }))).toEqual([['Ciclo', '8 sem']]);
    expect(itemFacts(item('reversed', 'SARM', { cycle: [8, 4] }))).toEqual([]);
    expect(itemFacts(item('half', 'SARM', { cycle: [8, null] }))).toEqual([]);
  });
});

describe('food reading (005/AC-029.6)', () => {
  const values = (protein: number, carbohydrate: number, fat: number, calories: number) => ({
    calories, protein, carbohydrate, fat,
  }) satisfies FoodMacros;
  const food = (
    id: string,
    macros: FoodMacros | null,
    category: PublicFoodSummary['category'] = 'Carnes',
  ): PublicFoodSummary => ({
    id,
    namePt: id,
    nameEn: null,
    category,
    macros,
    scientificName: null,
    glycemicIndex: null,
    aliases: [],
    diets: [],
  });
  const bank = [
    food('a', values(30, 0, 5, 170)), food('b', values(20, 0, 15, 220)),
    food('c', values(20, 0, 1, 90)), food('d', null), food('e', values(90, 1, 1, 370), 'Outros'),
  ];

  it('splits the energy, and has no share or density without energy', () => {
    expect(energyShares(values(25, 25, 0, 200))).toEqual({ protein: 50, carbohydrate: 50, fat: 0 });
    expect(energyShares(values(0, 0, 0, 0))).toBeNull();
    expect(proteinPer100Kcal(values(31, 0, 4, 165))).toBe(18.8);
    expect(proteinPer100Kcal(values(0, 0, 0, 0))).toBeNull();
  });

  it('ranks a food inside its category, and shares the place of equal values', () => {
    expect(bestRank(bank[0]!, bank)).toEqual({ macro: 'protein', place: 1, of: 3 });
    expect(bestRank(bank[1]!, bank)).toEqual({ macro: 'fat', place: 1, of: 3 });
    expect(bestRank(bank[2]!, bank)).toEqual({ macro: 'protein', place: 2, of: 3 });
    expect(bestRank(bank[3]!, bank)).toBeNull();
    expect(bestRank(bank[4]!, bank)).toBeNull();
  });

  it('leads by each value, without a macronutrient that no food has', () => {
    const meats = rankings(plateFoods(bank.slice(0, 4)));
    expect(meats.map(({ label }) => label)).toEqual(['Mais proteína', 'Mais gordura', 'Menos kcal']);
    expect(meats[0]!.foods.map(({ name }) => name)).toEqual(['a', 'b', 'c']);
    expect(meats[2]!.foods.map(({ name }) => name)).toEqual(['c', 'a', 'b']);
    expect(rankings([])).toEqual([]);
  });
});
