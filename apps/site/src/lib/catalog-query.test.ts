import { describe, expect, it } from 'bun:test';
import { productSchema, type Product } from '@x-nurse/contracts';
import {
  applyQuery, catalogTiles, compoundCatalog, facetsOf, frequencyLabel, halfLifeHours, initialOf,
  queryHref, readQuery,
  residueCount, routeLabel,
  searchText,
} from './catalog-query';

const product = (name: string, overrides: Partial<Product> = {}, facts: Partial<Product['facts']> = {}): Product => productSchema.parse({
  id: name,
  slug: name.toLowerCase().replace(/\W+/gu, '-'),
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
  updatedAt: '2026-12-09T00:00:00.000Z',
  publishedAt: null,
  contentOrigin: 'operator',
  importedAt: null,
  profile: productSchema.shape.profile.parse(undefined),
  ...overrides,
}) as Product;

const index = (values: Partial<NonNullable<Product['index']>>): NonNullable<Product['index']> => ({
  synonyms: null,
  casNumber: null,
  peptideClass: null,
  molarMass: null,
  sequence: null,
  mechanism: null,
  hasStructure: false,
  hasChemistry: false,
  hasTrial: false,
  drawsStructure: false,
  ...values,
});

describe('C1–C8: public catalog query', () => {
  it('reads URL values, rejects unknown sort and view, and writes only non-defaults', () => {
    const query = readQuery({
      q: [' sono ', 'x'], evidencia: 'a', sequencia: '1', ordem: 'massa', vista: 'tabela',
    });
    expect(query).toEqual({
      q: 'sono',
      categoria: '',
      via: '',
      evidencia: 'A',
      status: '',
      sequencia: true,
      objetivo: '',
      faixa: '',
      uso: '',
      tipo: '',
      ordem: 'massa',
      vista: 'tabela',
      item: '',
      frente: '',
      palco: '',
    });
    expect(queryHref('/peptideos', readQuery({ item: 'bpc-157' }, '/peptideos'))).toBe('/peptideos?item=bpc-157');
    expect(readQuery({ ordem: 'preco', vista: 'lista' })).toMatchObject({ ordem: 'nome', vista: 'grade' });
    expect(readQuery({}, '/peptideos').vista).toBe('lista');
    expect(queryHref('/peptideos', readQuery({}, '/peptideos'))).toBe('/peptideos');
    expect(readQuery({ vista: 'grade' }, '/peptideos').vista).toBe('lista');
    expect(queryHref('/peptideos', readQuery({ vista: 'grade' }, '/peptideos'))).toBe('/peptideos');
    // 023/AC-008.5: harm control opens by collateral, and names any other view.
    const harm = '/controle-de-danos';
    expect(readQuery({}, harm).vista).toBe('colateral');
    expect(readQuery({ vista: 'colateral' }).vista).toBe('grade');
    expect(queryHref(harm, readQuery({}, harm), { uso: 'winstrol', faixa: 'figado' }))
      .toBe(`${harm}?faixa=figado&uso=winstrol`);
    expect(readQuery({ tipo: 'inventado' }, harm).tipo).toBe('');
    expect(queryHref(harm, readQuery({ tipo: 'peptideo' }, harm))).toBe(`${harm}?tipo=peptideo`);
    expect(queryHref(harm, readQuery({ vista: 'grade' }, harm))).toBe(`${harm}?vista=grade`);
    // 032/FR-004: the public prefixed list keeps the same default view.
    expect(queryHref('/pt/harm-control', readQuery({}, harm))).toBe('/pt/harm-control');
    expect(queryHref('/en/harm-control', readQuery({}, harm), { vista: 'grade' }))
      .toBe('/en/harm-control?vista=grade');
    expect(queryHref('/peptideos', query, {
      categoria: 'sono', via: 'SC', status: 'Pesquisa', q: 'a b',
    }))
      .toBe('/peptideos?q=a+b&categoria=sono&via=SC&evidencia=A&status=Pesquisa&sequencia=1&ordem=massa&vista=tabela');
  });

  it('searches name, synonyms, CAS, class and mechanism without accents', () => {
    const dsip = product('DSIP', {
      index: index({
        synonyms: 'Delta sleep peptide', casNumber: '62568-57-4', peptideClass: 'Nonapeptídeo', mechanism: 'Modula o sono.',
      }),
    });
    const text = searchText(dsip, 'Resumo');
    ['dsip', 'delta sleep', '62568', 'nonapeptideo', 'modula', 'resumo'].forEach((term) => expect(text).toContain(term));
    expect(searchText(product('Plain'), '')).toBe('plain \n plain');
  });

  it('parses half-life units and leaves prose without a number as unknown', () => {
    expect(halfLifeHours('30 min')).toBe(0.5);
    expect(halfLifeHours('~ 4,5 horas')).toBe(4.5);
    expect(halfLifeHours('2 dias')).toBe(48);
    expect(halfLifeHours('1 semana')).toBe(168);
    expect(halfLifeHours('curta')).toBeNull();
    expect(halfLifeHours(null)).toBeNull();
  });

  it('filters by category, term, facets and sequence, and sorts with unknown values last', () => {
    const items = [
      product('Beta', { index: index({ molarMass: 900, sequence: 'Trp-Ala' }) }, {
        evidenceGrade: 'B', halfLife: '2 h', primaryRoute: 'SC', regulatoryStatus: 'Pesquisa',
      }),
      product('alfa', { categoryId: 'c2' }, { evidenceGrade: 'A', halfLife: '30 min', primaryRoute: 'SC' }),
      product('Gama', { index: index({ molarMass: 300 }) }, { primaryRoute: 'Oral' }),
    ];
    const names = (list: Product[]) => list.map((p) => p.name);
    const run = (params: Record<string, string>, categoryId: string | null = null) => names(
      applyQuery(items, readQuery(params), categoryId, (p) => (p.name === 'Gama' ? 'texto' : '')),
    );
    expect(run({})).toEqual(['alfa', 'Beta', 'Gama']);
    expect(run({}, 'c1')).toEqual(['Beta', 'Gama']);
    expect(run({ q: 'TEXTO' })).toEqual(['Gama']);
    expect(run({
      via: 'SC', evidencia: 'b', status: 'Pesquisa', sequencia: '1',
    })).toEqual(['Beta']);
    expect(run({ ordem: 'evidencia' })).toEqual(['alfa', 'Beta', 'Gama']);
    expect(run({ ordem: 'meia-vida' })).toEqual(['alfa', 'Beta', 'Gama']);
    expect(run({ ordem: 'massa' })).toEqual(['Gama', 'Beta', 'alfa']);
    expect(facetsOf(items)).toEqual({
      via: [{ value: 'SC', count: 2 }, { value: 'Oral', count: 1 }],
      evidencia: [{ value: 'A', count: 1 }, { value: 'B', count: 1 }],
      status: [],
      sequencia: 1,
    });
  });

  it('groups initials and counts residues in both sequence notations', () => {
    expect(initialOf('Ácido')).toBe('A');
    expect(initialOf('5-Amino')).toBe('#');
    expect(residueCount('H-Trp-Ala-Gly-NH2')).toBe(3);
    expect(residueCount('GHK')).toBe(3);
    expect(residueCount('cyclo')).toBeNull();
    expect(residueCount('  ')).toBeNull();
    expect(residueCount(null)).toBeNull();
    expect(routeLabel('Subcutaneous')).toBe('Subcutânea');
    expect(routeLabel('SubQ')).toBe('Subcutânea');
    expect(routeLabel('IM')).toBe('Intramuscular');
    expect(routeLabel('inhaled')).toBe('inhaled');
    expect(routeLabel(null)).toBe('');
    expect(frequencyLabel('once-daily')).toBe('Uma vez ao dia');
    expect(frequencyLabel('with food')).toBe('with food');
    expect(frequencyLabel(null)).toBe('');
  });

  it('counts chemistry, a trial and a drawable structure on the compound catalogs', () => {
    const oxandrolone = product('Oxandrolone', {
      type: 'steroid',
      index: index({ hasChemistry: true, hasTrial: true }),
    });
    const proviron = product('Proviron', { type: 'steroid' });
    expect(compoundCatalog('steroid')).toBe(true);
    expect(compoundCatalog('SARM')).toBe(true);
    expect(compoundCatalog('supply')).toBe(true);
    expect(compoundCatalog('peptide')).toBe(false);
    expect(catalogTiles('steroid', [oxandrolone, proviron], 3, 9)).toEqual([
      ['Publicados', 2],
      ['Com química', 1],
      ['Com ensaio', 1],
      ['Estrutura desenhada', 0],
    ]);
    expect(catalogTiles('SARM', [oxandrolone], 1, 0)[1]).toEqual(['Com química', 1]);
    expect(catalogTiles('peptide', [oxandrolone], 4, 2)).toEqual([
      ['Categorias', 4],
      ['Evidência A ou B', 0],
      ['Com sequência', 2],
      ['Com estrutura 3D', 0],
    ]);
  });
});
