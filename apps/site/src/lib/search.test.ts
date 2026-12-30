import { describe, expect, it } from 'bun:test';
import { productSchema, type Product, type StackSummary } from '@x-nurse/contracts';
import {
  buildSearchIndex, catalogsFromRecords, matchSearch, searchHref, searchKind,
} from './search';

const product = (
  name: string,
  overrides: Partial<Product> = {},
  facts: Partial<Product['facts']> = {},
): Product => productSchema.parse({
  id: name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, ''),
  name,
  type: 'peptide',
  categoryId: 'c1',
  lifecycle: 'published',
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
    ...facts,
  },
  texts: {},
  updatedAt: '2026-12-12T00:00:00.000Z',
  publishedAt: null,
  contentOrigin: 'operator',
  importedAt: null,
  ...overrides,
});

const stack: StackSummary = {
  slug: 'corte',
  name: 'Corte',
  categories: ['Emagrecimento'],
  risk: null,
  summary: 'Fase de definição com semaglutida',
  weekFrom: 1,
  weekTo: 8,
  span: 'week',
  compounds: 1,
  memberSlugs: [],
  controlStack: false,
};

const records = buildSearchIndex({
  products: [
    product('BPC-157', {}, { primaryRoute: 'subcutaneous', evidenceGrade: 'C' }),
    product('Semaglutida', {
      profile: { ...product('x').profile, synonyms: ['Ozempic'] },
      index: {
        synonyms: null,
        casNumber: '910463-68-2',
        peptideClass: null,
        molarMass: null,
        sequence: null,
        mechanism: null,
        hasStructure: false,
        hasChemistry: false,
        hasTrial: false,
        drawsStructure: false,
      },
    }),
    product('Outro', { profile: { ...product('x').profile, synonyms: ['semaglutida citada'] } }),
  ],
  categories: [{
    id: 'c1', slug: 'pele', nameEn: 'Skin', namePt: 'Pele', color: null,
  }],
  stacks: [stack],
  terms: [{
    id: 'diluente', term: 'Diluente', text: 'Líquido usado na reconstituição.', haystack: 'diluente liquido usado na reconstituicao.',
  }],
});

describe('public search', () => {
  it('reads a kind from the address and ignores anything else', () => {
    expect(searchKind('peptide')).toBe('peptide');
    expect(searchKind('loja')).toBe('');
    expect(searchHref('bpc 157', 'peptide')).toBe('/busca?q=bpc+157&tipo=peptide');
    expect(searchHref('  ')).toBe('/busca');
  });

  it('matches name, synonym, CAS and stack text without accents', () => {
    expect(matchSearch(records, 'bpc157').map((row) => row.title)).toEqual(['BPC-157']);
    expect(matchSearch(records, 'ozempic').map((row) => row.title)).toEqual(['Semaglutida']);
    expect(matchSearch(records, '910463682').map((row) => row.title)).toEqual(['Semaglutida']);
    expect(matchSearch(records, 'reconstituicao').map((row) => row.title)).toContain('Diluente');
    expect(matchSearch(records, 'definição').map((row) => row.href)).toEqual(['/stacks/corte']);
  });

  it('requires every word and ranks the title ahead of a mention', () => {
    expect(matchSearch(records, 'semaglutida citada').map((row) => row.title)).toEqual(['Outro']);
    expect(matchSearch(records, 'semaglutida').map((row) => row.title)[0]).toBe('Semaglutida');
    expect(matchSearch(records, 'semaglutida', 'stack').map((row) => row.kind)).toEqual(['stack']);
    expect(matchSearch(records, '   ')).toEqual([]);
  });

  it('lists only catalogs that have a published row, in catalog order', () => {
    expect(catalogsFromRecords(records)).toEqual([
      { href: '/peptideos', label: 'Peptídeos', count: '3 fichas' },
      { href: '/stacks', label: 'Stacks', count: '1 combinação' },
    ]);
    const withFood = buildSearchIndex({
      products: [],
      categories: [],
      stacks: [],
      terms: [],
      foods: [{
        id: 'f1',
        namePt: 'Arroz',
        nameEn: 'Rice',
        category: 'Grãos',
        macros: null,
        scientificName: null,
        glycemicIndex: null,
        aliases: [],
        diets: [],
      }],
    });
    expect(catalogsFromRecords(withFood)).toEqual([
      { href: '/alimentos', label: 'Alimentos', count: '1 ficha' },
    ]);
    expect(matchSearch(withFood, 'arroz')[0]?.href).toBe('/alimentos/f1');
    const bpc = records.find((row) => row.title === 'BPC-157');
    expect(bpc?.hint).toContain('Pele');
    expect(bpc?.hint).toContain('Subcutânea');
    expect(bpc?.href).toBe('/peptideos/bpc-157');
  });

  it('005/AC-054.1 finds an exercise by name, muscle, or equipment, and a program by title', () => {
    const training = buildSearchIndex({
      products: [],
      categories: [],
      stacks: [],
      terms: [],
      exercises: [{
        name: 'Supino reto', normalizedName: 'supino reto', primaryMuscle: 'peito', equipment: 'barbell',
      } as never],
      programs: [{ id: 'p1', title: 'Força base' } as never],
      locale: 'pt',
    });
    expect(matchSearch(training, 'supino')[0]).toMatchObject({ kind: 'exercise', href: '/pt/exercises/supino%20reto' });
    expect(matchSearch(training, 'peito').map((row) => row.title)).toEqual(['Supino reto']);
    expect(matchSearch(training, 'forca', 'program').map((row) => row.href)).toEqual(['/pt/programs/p1']);
  });
});
