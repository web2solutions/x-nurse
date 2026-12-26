import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import PharmacopoeiaSeed from './pharmacopoeia-seed.ts';

const file = new URL('../data/pharmacopoeia-items.json', import.meta.url);

describe('pharmacopoeia items (023/FR-012)', () => {
  it('stores at least 200 sourced names and copies no monograph', () => {
    const items = PharmacopoeiaSeed.load(JSON.parse(readFileSync(file, 'utf8')));
    expect(items.length).toBeGreaterThanOrEqual(200);
    expect(items.find((item) => item.slug === 'panax-ginseng')?.identifier).toBe('GCMTI FS:2020-1');
    expect(items.find((item) => item.slug === 'espinheira-santa')).toMatchObject({
      community: true, identifier: 'PM039-00', scientificName: 'Maytenus ilicifolia',
    });
    const indian = items.filter((item) => item.sourceId.startsWith('api-i-'));
    expect(indian.length).toBeGreaterThanOrEqual(200);
    indian.forEach((item) => {
      expect(item.nameEn ?? item.namePt).toBeTruthy();
      expect(item.scientificName?.length).toBeGreaterThan(0);
      expect(item.identifier.startsWith('API-I-')).toBe(true);
      expect(item.source.startsWith('Ayurvedic Pharmacopoeia of India, Part I')).toBe(true);
      expect(item).not.toHaveProperty('monograph');
    });
    const draft = PharmacopoeiaSeed.drafts(items)[0];
    expect(draft?.name).toBe(items[0]?.namePt ?? items[0]?.scientificName ?? undefined);
    expect(draft?.texts.summary?.pt).toContain(items[0]?.scientificName ?? '');
    expect(draft?.texts.summary?.pt).toContain('Tradição não é prova de efeito.');
    expect(draft?.primaryRoute).toBe('Oral');
    expect(draft?.profile.synonyms[0]).toBe(items[0]?.scientificName ?? undefined);
    expect(draft?.texts.summary?.pt).not.toContain('consists of');
    expect(draft?.texts.summary?.pt).not.toContain('Não é prescrição');
  });

  it('refuses a row that has no source, identifier, or scientific name', () => {
    expect(() => PharmacopoeiaSeed.load({})).toThrow('not a list');
    expect(() => PharmacopoeiaSeed.load([null])).toThrow('not an object');
    expect(() => PharmacopoeiaSeed.load([{ slug: 'BAD' }])).toThrow('slug');
    expect(() => PharmacopoeiaSeed.load([{ slug: 'ok-slug' }])).toThrow('scientific name');
    expect(() => PharmacopoeiaSeed.load([{
      slug: 'ok-slug', scientificName: 'Genus species',
    }])).toThrow('identifier');
    expect(() => PharmacopoeiaSeed.load([{
      slug: 'ok-slug', scientificName: 'Genus species', identifier: 'API-I-II-ok',
    }])).toThrow('source');
    expect(() => PharmacopoeiaSeed.load([{
      slug: 'ok-slug',
      scientificName: 'Genus species',
      identifier: 'API-I-II-ok',
      source: 'Ayurvedic Pharmacopoeia of India, Part I, volume II',
    }])).toThrow('source id');
  });

  it('names a plant in Portuguese beside its scientific name, and says what is not known', () => {
    const row = {
      slug: 'ok-slug',
      scientificName: 'Genus species',
      identifier: 'API-I-II-ok',
      source: 'Ayurvedic Pharmacopoeia of India, Part I, volume II',
      sourceId: 'ok',
    };
    const summaryOf = (more: object) => PharmacopoeiaSeed
      .drafts(PharmacopoeiaSeed.load([{ ...row, ...more }]))[0]?.texts.summary;
    expect(summaryOf({})?.pt)
      .toBe('Genus species é uma planta. Tem monografia na Farmacopeia Ayurvédica da Índia.');
    expect(summaryOf({})?.en).toContain('Genus species is a plant.');
    expect(summaryOf({ family: 'Fabaceae', part: 'raiz', traditionalUses: ['febre', 3] })?.pt)
      .toBe('Genus species, planta da família Fabaceae. Parte usada: raiz. Na tradição ayurvédica, é descrita para febre. Tradição não é prova de efeito.');
    const garlic = PharmacopoeiaSeed.drafts(PharmacopoeiaSeed.load(
      JSON.parse(readFileSync(file, 'utf8')),
    )).find(({ slug }) => slug === 'allium-sativum');
    expect(garlic?.name).toBe('Alho (Allium sativum)');
    expect(garlic?.profile.synonyms).toEqual(['Allium sativum', 'Lasuna']);
  });
});

it('023/T-022 accepts only sourced names and publishes no source name or monograph', () => {
  const entry = {
    sourceId: 'stable-1',
    identifier: 'other-1',
    namePt: 'Raiz',
    source: 'Private source',
    slug: 'root',
    origin: 'chinese',
    monograph: 'Private description',
  };
  expect(() => PharmacopoeiaSeed.load([{ ...entry, namePt: '' }])).toThrow('name');
  expect(() => PharmacopoeiaSeed.load([entry, entry])).toThrow('repeated');
  expect(() => PharmacopoeiaSeed.load([{ ...entry, origin: 'unclassified' }])).toThrow('origin');
  const items = PharmacopoeiaSeed.load([
    entry,
    {
      ...entry, origin: 'classical', sourceId: 'root-2', slug: 'classical',
    },
    {
      ...entry, origin: 'biohacker', sourceId: 'root-3', slug: 'biohacker',
    },
  ]);
  const drafts = PharmacopoeiaSeed.drafts(items);
  expect(drafts[0]?.name).toBe('Raiz');
  expect(drafts[0]?.profile?.synonyms).toEqual([]);
  expect(drafts[1]?.texts.summary?.pt).toContain('Comunidade');
  expect(drafts[2]?.texts.summary?.en).toContain('Community');
  expect(JSON.stringify(drafts)).not.toContain('Private');
});
