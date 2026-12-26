import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FoodImporter } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import CompoundSnapshot from './compound-snapshot.ts';

const compoundsFile = fileURLToPath(new URL('../data/compounds.json', import.meta.url));
const foodsFile = fileURLToPath(new URL('../data/foods.json', import.meta.url));

const row = {
  externalId: 'ext-1',
  slug: 'testosterone',
  name: 'Testosterone',
  type: 'steroid',
  synonyms: ['Test'],
  productClass: 'Injectable AAS',
  categorySlug: 'st-injectable-aas',
  categoryNameEn: 'Injectable AAS',
  categoryNamePt: 'Injectable AAS',
  halfLife: '4.5D',
  primaryRoute: 'IM',
  doseFrequency: 'twice-weekly',
  cycleMinWeeks: 12,
  cycleMaxWeeks: 16,
  pctRequired: true,
  ancillaryRequired: true,
  weeklyDecayFactor: 0.95,
  maxEfficacyWeeks: 16,
  muscleGrowthScore: 9,
  fatLossScore: null,
  strengthScore: null,
  enduranceScore: null,
  recoveryScore: null,
  cognitionScore: null,
  leanMassGainPerWeekMaleLb: 1,
  leanMassGainPerWeekFemaleLb: null,
  fatLossPerWeekMaleLb: null,
  fatLossPerWeekFemaleLb: null,
  sourceNotes: 'UNIQUE-NOTE anastrozole 0.5 mg do not copy',
};

describe('compound snapshot (006/FR-022)', () => {
  it('writes a bilingual reference card and does not copy source prose', () => {
    const loaded = CompoundSnapshot.load([row]);
    expect(loaded.rejected).toEqual([]);
    const draft = loaded.ready[0];
    expect(draft?.type).toBe('steroid');
    expect(draft?.texts.summary?.pt).toBe('Testosterone. Classe descrita: Injectable AAS.');
    expect(draft?.texts.summary?.en).toBe('Testosterone. Described class: Injectable AAS.');
    expect(draft?.texts.summary?.pt).not.toContain('Não é prescrição');
    expect(draft?.primaryRoute).toBe('IM');
    expect(draft?.profile.doseFrequency).toBe('twice-weekly');
    expect(draft?.profile.muscleGrowthScore).toBe(9);
    expect(draft?.texts.summary?.pt).not.toContain('UNIQUE-NOTE');
    expect(draft?.texts.description?.en).not.toContain('anastrozole');
    expect(draft?.texts.description?.pt).not.toContain('crescimento');
    expect(draft?.profile.sourceNotes).toContain('UNIQUE-NOTE');
  });

  it('keeps snapshot contributions, citations, and uncertain identity pairs (003/FR-031)', () => {
    const loaded = CompoundSnapshot.load([{
      ...row,
      sourceKey: 'imported-snapshot',
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'pubchem',
        sourceKey: 'pubchem-cid',
        citationCid: '5994',
      }],
      identityPairs: [{
        leftSlug: 'testosterone',
        rightSlug: 'testosterone-enanthate',
        reason: 'no shared chemical key',
      }],
    }]);
    expect(loaded.rejected).toEqual([]);
    expect(loaded.ready[0]?.sourceKey).toBe('imported-snapshot');
    expect(loaded.ready[0]?.contributions).toEqual([expect.objectContaining({
      sourceKey: 'pubchem-cid',
      citationCid: '5994',
    })]);
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'pubchem',
        sourceKey: 'pubchem-cid',
        citationCid: 5994,
      }],
    }]).ready[0]?.contributions).toEqual([expect.objectContaining({
      citationCid: '5994',
    })]);
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'publication',
        sourceKey: 'pmid-1',
        citationTitle: 'Half-life study',
        citationJournal: 'Journal',
        citationYear: 2020,
        citationPublicId: 12345,
      }],
    }]).ready[0]?.contributions).toEqual([expect.objectContaining({
      citationPublicId: '12345',
    })]);
    expect(loaded.pairs).toEqual([{
      leftSlug: 'testosterone',
      rightSlug: 'testosterone-enanthate',
      reason: 'no shared chemical key',
    }]);
    expect(CompoundSnapshot.load([{ ...row, sourceKey: 'example.com' }]).rejected[0]?.reason)
      .toBe('the source key is not opaque');
    expect(CompoundSnapshot.load([{ ...row, contributions: 'nope' }]).rejected[0]?.reason)
      .toBe('the contributions are not a list');
    expect(CompoundSnapshot.load([{ ...row, contributions: ['nope'] }]).rejected[0]?.reason)
      .toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife', value: '4.5D', class: 'pubchem', sourceKey: 'example.com',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife', value: '4.5D', class: 'pubchem', sourceKey: 'pubchem-cid',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'publication',
        sourceKey: 'pmid-1',
        citationTitle: 'Half-life study',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{ ...row, sourceKey: 'localhost' }]).rejected[0]?.reason)
      .toBe('the source key is not opaque');
    expect(CompoundSnapshot.load([{ ...row, sourceKey: 'imported-guide' }]).rejected[0]?.reason)
      .toBe('the source key is reserved');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'unknownFact',
        value: 'x',
        class: 'pubchem',
        sourceKey: 'pubchem-cid',
        citationCid: '1',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'vendor',
        sourceKey: 'src-v',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'catalog',
        sourceKey: 'src-dup',
      }, {
        field: 'halfLife',
        value: '9D',
        class: 'catalog',
        sourceKey: 'src-dup',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'catalog',
        sourceKey: 'imported-snapshot',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{
      ...row,
      contributions: [{
        field: 'halfLife',
        value: '4.5D',
        class: 'catalog',
        sourceKey: 'src-catalog',
        citationTitle: 'https://example.test',
      }],
    }]).rejected[0]?.reason).toBe('a contribution is incomplete or names a host');
    expect(CompoundSnapshot.load([{ ...row, identityPairs: 'nope' }]).rejected[0]?.reason)
      .toBe('the identity pairs are not a list');
    expect(CompoundSnapshot.load([{ ...row, identityPairs: ['nope'] }]).rejected[0]?.reason)
      .toBe('an identity pair is incomplete');
    expect(CompoundSnapshot.load([{
      ...row,
      identityPairs: [{ leftSlug: 'testosterone', rightSlug: 'testosterone', reason: '' }],
    }]).rejected[0]?.reason).toBe('an identity pair is incomplete');
  });

  it('rejects a record that is not a steroid or a supplement', () => {
    const loaded = CompoundSnapshot.load([
      { ...row, type: 'peptide', name: 'Peptide' },
      { name: '', type: 'steroid', slug: 'x' },
      'nope',
    ]);
    expect(loaded.ready).toEqual([]);
    expect(loaded.rejected.map((item) => item.reason)).toEqual([
      'the type is not a steroid, a supplement, or a blend',
      'the name is missing',
      'the record is not an object',
    ]);
  });

  it('rejects a bad slug or category and skips an empty route or frequency', () => {
    const bad = CompoundSnapshot.load([
      { ...row, slug: 'Bad Slug' },
      { ...row, slug: 'ok-slug', categorySlug: 'Not a slug' },
    ]);
    expect(bad.rejected.map((item) => item.reason)).toEqual([
      'the slug is not usable',
      'the category slug is not usable',
    ]);
    const quiet = CompoundSnapshot.load([{ ...row, primaryRoute: null, doseFrequency: null }]);
    expect(quiet.ready[0]?.texts.summary?.pt).not.toContain('Via descrita');
    expect(quiet.ready[0]?.texts.summary?.pt).not.toContain('Frequência descrita');
  });

  it('rejects a payload that is not a list', () => {
    expect(CompoundSnapshot.load({ compounds: [] }).rejected[0]?.reason)
      .toBe('the compound snapshot is not a list');
  });

  it('the committed snapshots are the full steroid, supplement, and food catalogs', () => {
    const compounds = JSON.parse(readFileSync(compoundsFile, 'utf8')) as { type: string; slug: string }[];
    const loaded = CompoundSnapshot.load(compounds);
    expect(loaded.rejected).toEqual([]);
    expect(loaded.ready.filter((item) => item.type === 'steroid')).toHaveLength(20);
    expect(loaded.ready.filter((item) => item.type === 'supplement')).toHaveLength(52);
    expect(loaded.ready.some((item) => item.slug === 'testosterone')).toBe(true);
    const marker = /^\d+[a-zαβ′']*$/iu;
    loaded.ready.forEach((item) => {
      expect(item.texts.summary?.pt).not.toContain('Não é prescrição');
      expect(item.texts.summary?.pt?.length).toBeGreaterThan(0);
      expect(item.texts.summary?.pt).not.toContain(item.profile.sourceNotes ?? '___absent___');
      expect(item.profile.synonyms.some((synonym) => marker.test(synonym))).toBe(false);
    });
    expect(loaded.ready.find((item) => item.slug === 'apigenin')?.profile.synonyms).not.toContain("4'");
    ['anavar', 'testosterone', 'vitamin-c', 'vitamin-e', 'magnesium-taurate'].forEach((slug) => {
      expect(loaded.ready.some((item) => item.slug === slug)).toBe(true);
    });

    const foods = JSON.parse(readFileSync(foodsFile, 'utf8')) as {
      sourceId: string; namePt: string | null; nameEn: string | null; category: string;
      servingUnit: string | null; servingSizeGrams: number | null;
      nutrients: Record<string, number | null>;
    }[];
    expect(foods).toHaveLength(233);
    expect(foods.some((food) => food.namePt === 'Bala de Caramelo')).toBe(true);
    const plan = FoodImporter.plan(foods, []);
    expect(plan.upserts.length).toBeGreaterThan(200);
    ['Aveia', 'Filé de Frango', 'Arroz Branco', 'Feijão Carioca', 'Banana'].forEach((name) => {
      expect(plan.upserts.some((food) => food.namePt === name)).toBe(true);
    });
  });

  it('023/FR-007 imports a SARM and the harm-control items of every type, and leaves a steroid out', () => {
    const sarm = {
      ...row, slug: 'ostarine', name: 'Ostarine', type: 'SARM', categorySlug: 'sarms',
    };
    const supply = {
      ...row, slug: 'enclomiphene', name: 'Enclomiphene', type: 'supply', categorySlug: 'insumos',
    };
    const loaded = CompoundSnapshot.loadExtras([sarm, supply, { ...row, type: 'peptide' }, { ...row, type: 'steroid' }]);
    expect(loaded.rejected.map((item) => item.reason)).toEqual(['the type is not a SARM, a supply, a peptide, or a supplement']);
    expect(loaded.ready.map((item) => item.type)).toEqual(['SARM', 'supply', 'peptide']);
    expect(loaded.ready[0]?.texts.summary?.pt).toBe('Ostarine. Classe descrita: Injectable AAS.');
    expect(loaded.ready[0]?.texts.summary?.pt).not.toContain('Não é prescrição');
    expect(loaded.ready[1]?.texts.summary?.pt).toBe('Enclomiphene. Classe descrita: Injectable AAS.');
    expect(CompoundSnapshot.load([sarm]).rejected[0]?.reason).toBe(
      'the type is not a steroid, a supplement, or a blend',
    );
    const withoutSynonyms = CompoundSnapshot.load([{ ...row, synonyms: null }]);
    expect(withoutSynonyms.ready[0]?.profile.synonyms).toEqual([]);
  });

  it('loads a blend with named components and counts them on the public card (0019 item 12)', () => {
    const blend = {
      ...row,
      slug: 'cutting-mix',
      name: 'Cutting Mix',
      type: 'blend',
      categorySlug: 'blends',
      components: [
        { sourceId: ' ext-testosterone ', amount: ' 10 mg ' },
        { sourceId: 'ext-missing', amount: '5 mg' },
      ],
    };
    const loaded = CompoundSnapshot.load([blend]);
    expect(loaded.rejected).toEqual([]);
    const draft = loaded.ready[0];
    expect(draft?.type).toBe('blend');
    expect(draft?.components).toEqual([
      { sourceId: 'ext-testosterone', amount: '10 mg' },
      { sourceId: 'ext-missing', amount: '5 mg' },
    ]);
    expect(draft?.texts.summary?.pt).toContain('Composição descrita pela fonte: 2 componentes.');
    expect(draft?.texts.summary?.en).toContain('Composition described by the source: 2 components.');
    expect(draft?.texts.summary?.pt).not.toContain('10 mg');
  });

  it('rejects a blend without components or with a broken component', () => {
    const loaded = CompoundSnapshot.load([
      { ...row, type: 'blend', name: 'Empty Blend' },
      {
        ...row, type: 'blend', name: 'Bare Blend', components: [],
      },
      {
        ...row,
        type: 'blend',
        name: 'Broken Blend',
        components: [{ sourceId: 'ext-testosterone', amount: '' }],
      },
      {
        ...row,
        type: 'blend',
        name: 'Odd Blend',
        components: ['ext-testosterone'],
      },
    ]);
    expect(loaded.ready).toEqual([]);
    expect(loaded.rejected.map((item) => item.reason)).toEqual([
      'the blend names no component',
      'the blend names no component',
      'a blend component misses the source id or the amount',
      'a blend component misses the source id or the amount',
    ]);
  });
});
