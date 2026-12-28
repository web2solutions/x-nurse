import { describe, expect, test } from 'bun:test';
import { productSchema, type Product } from '@x-nurse/contracts';
import { readQuery } from './catalog-query';
import {
  categoriesOf, goalOf, goalsOf, ofGoal,
} from './peptide-goals';
import {
  hiddenFilters, inPurposeOrder, peptideFrontHref, peptideHref, peptideOptions, peptidePageHref,
  peptideParams,
  peptideRow, peptideStart, peptideSuggestions, peptidesOf, suggestPeptides,
} from './peptide-list';

// 005/FR-029 (T-060): the peptides of an address, the choices that narrow them, and one row.

type Change = {
  slug?: string; categoryId?: string; sequence?: string | null; synonyms?: string | null;
  facts?: Partial<Product['facts']>;
  summary?: string;
};

const peptide = (name: string, change: Change = {}): Product => productSchema.parse({
  id: name,
  slug: change.slug ?? name.toLowerCase().replace(/\W+/gu, '-'),
  name,
  type: 'peptide',
  categoryId: change.categoryId ?? 'repair',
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
    ...change.facts,
  },
  texts: change.summary ? { summary: { pt: change.summary, en: change.summary } } : {},
  updatedAt: '2026-12-09T00:00:00.000Z',
  publishedAt: null,
  contentOrigin: 'operator',
  importedAt: null,
  profile: productSchema.shape.profile.parse(undefined),
  index: {
    synonyms: change.synonyms ?? null,
    casNumber: null,
    peptideClass: null,
    molarMass: null,
    sequence: change.sequence ?? null,
    mechanism: null,
    hasStructure: false,
    hasChemistry: false,
    hasTrial: false,
    drawsStructure: false,
  },
}) as Product;

const categories = ([
  ['weight', 'weight-loss-support-compound', 'Emagrecer'],
  ['repair', 'tissue-repair-recovery-compound', 'Reparo'],
  ['tendon', 'joint-tendon-recovery-support', 'Tendão'],
  ['water', 'diluent', 'Diluente'],
  ['new', 'categoria-nova', 'Categoria nova'],
] as const).map(([id, slug, namePt]) => ({
  id, slug, namePt, nameEn: slug, color: null,
}));

const none = 'Not FDA-approved';
const products = [
  peptide('BPC-157', {
    sequence: 'Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val',
    synonyms: 'Body Protection Compound',
    facts: {
      primaryRoute: 'subcutaneous',
      regulatoryStatus: none,
      halfLife: '15.2 minutes (rats, IV)',
      vialSize: '10 mg',
      reconstitutedShelfDays: 28,
    },
    summary: 'Repara o tecido depois de uma lesão.',
  }),
  peptide('TB-500', { categoryId: 'tendon', facts: { primaryRoute: 'subcutaneous', regulatoryStatus: 'Not an FDA-approved drug' } }),
  peptide('Semaglutide', {
    categoryId: 'weight',
    facts: {
      primaryRoute: 'subcutaneous',
      regulatoryStatus: 'FDA-approved product exists',
      evidenceGrade: 'A',
      safetyGrade: 'A',
      vialSize: '3 mL prefilled pen (18 mg total)',
    },
  }),
  peptide('Liraglutide', { categoryId: 'new', facts: { primaryRoute: 'oral', regulatoryStatus: none } }),
  peptide('Bacteriostatic water', { categoryId: 'water', facts: { vialSize: '10 mL' } }),
  peptide('Novo', { categoryId: 'new', facts: { primaryRoute: 'nasal' } }),
  peptide('Creme', { categoryId: 'gone', facts: { primaryRoute: 'topical' } }),
];
const source = { products, categories, summaryOf: ({ name }: Product) => `Texto de ${name}` };
const read = (params: Record<string, string> = {}) => readQuery(params, '/peptideos');
const names = (found: readonly Product[]) => found.map(({ name }) => name);

describe('the purposes of the peptide list (005/AC-029.8)', () => {
  test('gives every peptide exactly one purpose, and a new category its own', () => {
    const goals = goalsOf(products, categories);
    expect(goals.map(({ label }) => label)).toEqual([
      'Emagrecimento', 'Recuperação e lesões', 'Diluentes', 'Categoria nova', 'Sem objetivo publicado',
    ]);
    const counted = goals.flatMap(({ key }) => names(ofGoal(products, key, categories)));
    expect([...counted].sort()).toEqual(names(products).sort());
    // The text of the item names its purpose, whatever its category says.
    expect(goalOf(products[3]!, categories).key).toBe('emagrecimento');
  });

  test('keeps each published interest niche as its own choice', () => {
    const niches = ([
      ['gh', 'gh-secretagogue-support-compound', 'Secretagogo'],
      ['growth', 'growth-factor-support-compound', 'Fatores'],
      ['muscle', 'muscle', 'Muscular'],
      ['joint', 'joint-tendon-recovery-support', 'Tendão'],
      ['skin', 'skin-and-tissue-support-compound', 'Pele'],
      ['look', 'aesthetic-support-compound', 'Estética'],
      ['age', 'anti-aging-support-compound', 'Idade'],
      ['life', 'longevity', 'Longevidade'],
      ['energy', 'mitocondrial-energy-support-compound', 'Energia'],
      ['mind', 'cognitive-support-compound', 'Foco'],
      ['nerve', 'neuroprotection', 'Neuro'],
      ['sleep', 'delta-sleep-inducing-compound', 'Sono'],
      ['hormone', 'reproductive-hormones-support-compound', 'Hormônios'],
      ['drive', 'sexual-drive-health-support-compound', 'Libido'],
      ['immune', 'immune-support-compound', 'Imunidade'],
      ['health', 'general-health', 'Saúde'],
      ['heart', 'cardiovascular', 'Coração'],
    ] as const).map(([id, slug, namePt]) => ({
      id, slug, namePt, nameEn: slug, color: null,
    }));
    const items = niches.map(({ id }) => peptide(id, { categoryId: id }));
    expect(goalsOf(items, niches).map(({ label }) => label)).toEqual([
      'Músculo', 'Fatores de crescimento', 'GH', 'Articulações', 'Pele', 'Estética',
      'Antienvelhecimento', 'Longevidade', 'Energia', 'Foco', 'Neuroproteção', 'Sono',
      'Hormônios', 'Libido', 'Imunidade', 'Saúde geral', 'Cardiovascular',
    ]);
  });

  test('keeps the addresses that name a category, and ignores an unknown one', () => {
    expect(names(ofGoal(products, 'joint-tendon-recovery-support', categories))).toEqual(['TB-500']);
    expect(ofGoal(products, 'pele', categories)).toEqual([]);
    expect(ofGoal(products, 'nada', categories)).toHaveLength(products.length);
    expect(ofGoal(products, '', categories)).toHaveLength(products.length);
  });

  test('FR-008 finds the categories whose comparisons a purpose suggests', () => {
    expect(categoriesOf('recuperacao', categories).map(({ id }) => id)).toEqual(['repair']);
    expect(categoriesOf('articulacoes', categories).map(({ id }) => id)).toEqual(['tendon']);
    expect(categoriesOf('diluent', categories).map(({ id }) => id)).toEqual(['water']);
    expect(categoriesOf('', categories)).toEqual([]);
  });
});

describe('the choices of the peptide list (005/AC-029.8)', () => {
  test('each number is the size of the list that its address opens', () => {
    ([{}, { categoria: 'recuperacao' }, { via: 'Subcutânea' }, { q: 'TB' }] as const).forEach((params) => {
      const query = read(params as Record<string, string>);
      Object.values(peptideOptions(source, query)).flat().filter(({ value }) => value)
        .forEach(({ href, count }) => {
          const opened = Object.fromEntries(new URL(href, 'http://list').searchParams);
          expect(peptidesOf(source, read(opened))).toHaveLength(count!);
        });
    });
  });

  test('joins the statuses that say the same, and leaves out one of a single item', () => {
    const { statuses, routes } = peptideOptions(source, read({ status: none }));
    expect(statuses.map(({ label, count, chosen }) => [label, count, chosen])).toEqual([
      ['Todas', null, false], ['Sem aprovação da FDA', 3, true],
    ]);
    expect(routes.map(({ label }) => label)).toEqual(['Todas', 'Nasal', 'Oral', 'Subcutânea', 'Tópica']);
  });

  test('AC-029.8 says every filter that no choice shows, and removes one at a time', () => {
    const query = read({
      q: 'b', categoria: 'joint-tendon-recovery-support', evidencia: 'A', sequencia: '1', faixa: 'medios',
    });
    const filters = hiddenFilters(source, query);
    expect(filters.map(({ label }) => label)).toEqual([
      '“b”', 'Tendão', 'Evidência A', 'Com sequência publicada', 'De 11 a 30',
    ]);
    filters.forEach(({ key, href }) => {
      expect(new URL(href, 'http://list').searchParams.has(key)).toBe(false);
    });
    expect(hiddenFilters(source, read({ categoria: 'recuperacao' }))).toEqual([]);
    expect(hiddenFilters(source, read({ categoria: 'nada' }))).toEqual([]);
    expect(names(peptidesOf(source, read({ faixa: 'medios' })))).toEqual(['BPC-157']);
  });
});

describe('the addresses and the search of the peptide list (005/AC-029.7, AC-029.9)', () => {
  test('a filter leaves the focus, and a page keeps the filters', () => {
    const query = read({ via: 'Oral', item: 'bpc-157' });
    expect(peptideHref(query)).toBe('/peptideos?via=Oral');
    expect(peptideHref(query, { item: 'tb-500' })).toBe('/peptideos?via=Oral&item=tb-500');
    expect(peptideParams(query)).toEqual([['via', 'Oral']]);
    expect(peptidePageHref(query, 10)).toBe('/peptideos?via=Oral&inicio=11');
    expect(peptidePageHref(read(), 10)).toBe('/peptideos?inicio=11');
    expect(peptideHref(read(), { categoria: 'recuperacao' }, 'nome'))
      .toBe('/peptideos?categoria=recuperacao&ordem=nome');
    expect(peptideHref(read(), { ordem: 'nome' })).toBe('/peptideos?ordem=nome');
    expect(peptideParams(read(), 'nome')).toEqual([['ordem', 'nome']]);
    expect(peptidePageHref(query, 0)).toBe('/peptideos?via=Oral');
    expect(peptideFrontHref(query, 0, 'tb-500')).toBe('/peptideos?via=Oral&frente=tb-500');
    expect(peptideFrontHref(read({ palco: 'uso' }), 0, 'tb-500'))
      .toBe('/peptideos?frente=tb-500&palco=uso');
    expect(peptideFrontHref(query, 10, 'tb-500')).toBe('/peptideos?via=Oral&frente=tb-500&inicio=11');
    expect(peptideHref(read({ via: 'Oral', frente: 'bpc-157' }), { categoria: 'recuperacao' }))
      .toBe('/peptideos?categoria=recuperacao&via=Oral');
    expect([undefined, '11', ['6'], 'x', '-3', '1.5'].map((at) => peptideStart(at as string)))
      .toEqual([0, 10, 5, 0, 0, 0]);
  });

  test('suggests by the start of the name, then inside it, then by a synonym', () => {
    const all = peptideSuggestions(products, categories);
    expect(all[0]).toMatchObject({
      id: 'bpc-157',
      group: 'Recuperação e lesões',
      detail: 'Frasco · Sem aprovação da FDA · 15,2 min (ratos)',
    });
    const found = (text: string) => suggestPeptides(all, text).map(({ name }) => name);
    expect(found('glut')).toEqual(['Liraglutide', 'Semaglutide']);
    expect(found('b')).toEqual(['Bacteriostatic water', 'BPC-157', 'TB-500']);
    expect(found('protection')).toEqual(['BPC-157']);
    expect(found('  ')).toEqual([]);
    expect(found('zzz')).toEqual([]);
    expect(suggestPeptides(all, 'e', 2)).toHaveLength(2);
  });
});

describe('one row of the peptide list (005/AC-029.9, AC-029.10)', () => {
  test('carries the published facts and no dose', () => {
    const row = peptideRow(products[0]!, categories);
    expect(row).toMatchObject({
      id: 'bpc-157',
      href: '/pt/peptides/bpc-157',
      route: 'Subcutânea',
      amount: '10 mg',
      form: 'vial',
      formLabel: 'Frasco',
      status: 'Sem aprovação da FDA',
      about: 'Repara o tecido depois de uma lesão.',
    });
    expect(row.facts).toEqual([
      ['Meia-vida', '15,2 min (em ratos, intravenosa)'],
      ['Via', 'Subcutânea'],
      ['Situação', 'Sem aprovação da FDA'],
      ['Depois de pôr a água', 'Dura 28 dias'],
      ['Apresentação', '10 mg'],
      ['Corrente', '15 aminoácidos'],
    ]);
    expect(peptideRow(products[5]!, categories)).toMatchObject({
      sequence: null, life: null, amount: '', facts: [['Via', 'Nasal']],
    });
  });

  test('draws the form that the item is published in', () => {
    expect(products.map((product) => peptideRow(product, categories).form)).toEqual([
      'vial', 'vial', 'pen', 'capsules', 'liquid', 'spray', 'cream',
    ]);
    expect(peptideRow(products[4]!, categories).formLabel).toBe('Diluente');
  });

  test('AC-029.8 hides a summary that only names the card, and orders by purpose', () => {
    const card = peptide('Ficha', { summary: 'Ficha de referência (peptídeo).' });
    expect(peptideRow(card, categories).about).toBe('');
    expect(names(inPurposeOrder(products, categories))).toEqual([
      'Semaglutide', 'Liraglutide', 'BPC-157', 'TB-500', 'Bacteriostatic water', 'Novo', 'Creme',
    ]);
  });
});
