import { describe, expect, it } from 'bun:test';
import {
  productSchema, publicFoodSummarySchema, type Product, type PublicFoodSummary,
} from '@x-nurse/contracts';
import HomeBench from './home-bench';
import type { HomeContent } from './home-domains';
import homeFoods from './home-foods';

const macros = {
  calories: 208, protein: 20.4, carbohydrate: 0, fat: 13,
};

const food = (
  id: string,
  namePt: string,
  category: PublicFoodSummary['category'],
  over: Partial<PublicFoodSummary> = {},
) => publicFoodSummarySchema.parse({
  id, namePt, nameEn: `${id} en`, category, macros, ...over,
});

const product = (name: string, type: Product['type'], sequence: string | null = null) => productSchema.parse({
  id: name,
  slug: name.toLowerCase(),
  name,
  type,
  categoryId: 'c1',
  lifecycle: 'published',
  facts: {
    evidenceGrade: null,
    safetyGrade: null,
    regulatoryStatus: null,
    halfLife: null,
    vialSize: null,
    commonDose: '250 mcg',
    primaryRoute: null,
    storageTemperature: null,
    needsRefrigeration: false,
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  },
  index: {
    synonyms: null,
    casNumber: null,
    peptideClass: null,
    molarMass: null,
    sequence,
    mechanism: null,
    hasStructure: false,
    hasChemistry: false,
    hasTrial: false,
    drawsStructure: false,
  },
  texts: {},
  updatedAt: '2026-12-30T00:00:00.000Z',
  publishedAt: null,
  contentOrigin: 'operator',
  importedAt: null,
});

const content = (over: Partial<HomeContent> = {}): HomeContent => ({
  products: [], stacks: [], foods: [], exercises: [], programs: [], domains: [], ...over,
});

const named = (bench: HomeBench) => Object.fromEntries(
  bench.labels.map(({ anchor, name, fact }) => [anchor, `${name}: ${fact}`]),
);

describe('HomeBench (005/FR-051)', () => {
  it('shows published records with their published facts, and never a dose', () => {
    const bench = new HomeBench(content({
      foods: [
        food('f1', 'Truta', 'Frutos do Mar'), food('f2', 'Salmão', 'Frutos do Mar'), food('f3', 'Brócolis', 'Vegetais'),
      ],
      products: [
        product('TB-500', 'peptide', 'Leu-Lys'), product('BPC-157', 'peptide', 'Gly-Glu-Pro'), product('Creatina', 'supplement'),
      ],
      domains: [{
        kind: 'supply', href: '/controle-de-danos', label: 'Controle de danos', count: 70, unit: 'fichas',
      }],
    }), 'pt');
    expect(named(bench)).toEqual({
      main: 'Salmão: 20 g de proteína em 100 g',
      side: 'Brócolis: 208 kcal em 100 g',
      vial: 'BPC-157: 3 aminoácidos',
      jar: 'Creatina: Suplemento',
      blister: 'Controle de danos: 70 fichas',
    });
    expect(bench.spec.vial).toEqual(['BPC-157', '3 aa', 'X-Coach']);
    expect(JSON.stringify(bench.labels)).not.toMatch(/mcg|dose/iu);
  });

  it('AC-051.2 serves another record of the same catalog, or no label', () => {
    const without = new HomeBench(content({ foods: [food('f1', 'Truta', 'Frutos do Mar')] }), 'pt');
    expect(named(without)).toEqual({ main: 'Truta: 20 g de proteína em 100 g' });
    const empty = new HomeBench(content(), 'pt');
    expect(empty.labels).toEqual([]);
    expect(empty.spec).toEqual({ plate: {}, vial: ['X-Coach', '', 'X-Coach'] });
  });

  it('follows the page language in names, facts, and addresses', () => {
    const [label] = new HomeBench(content({ foods: [food('f2', 'Salmão', 'Frutos do Mar')] }), 'en').labels;
    expect(label).toMatchObject({ name: 'f2 en', fact: '20 g of protein per 100 g', href: '/en/foods/f2' });
  });
});

describe('homeFoods (005/AC-053.2)', () => {
  it('leaves out what is drunk and what has no published values, and keeps the Portuguese source', () => {
    const shelf = homeFoods([
      food('f1', 'Arroz Branco', 'Grãos'),
      food('f2', 'Suco de laranja', 'Bebidas'),
      food('f3', 'Aveia', 'Grãos', { macros: null }),
    ], 'en');
    expect(shelf.map(({ id, name, source }) => [id, name, source])).toEqual([['f1', 'f1 en', 'Arroz Branco']]);
  });
});
