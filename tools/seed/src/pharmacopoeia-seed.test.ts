import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import PharmacopoeiaSeed from './pharmacopoeia-seed.ts';

const file = new URL('../data/pharmacopoeia-items.json', import.meta.url);

describe('pharmacopoeia items (023/FR-012)', () => {
  it('stores at least 200 sourced names and copies no monograph', () => {
    const items = PharmacopoeiaSeed.load(JSON.parse(readFileSync(file, 'utf8')));
    expect(items.length).toBeGreaterThanOrEqual(200);
    items.forEach((item) => {
      expect(item.nameEn ?? item.namePt).toBeTruthy();
      expect(item.scientificName.length).toBeGreaterThan(0);
      expect(item.identifier.startsWith('API-I-')).toBe(true);
      expect(item.source.startsWith('Ayurvedic Pharmacopoeia of India, Part I')).toBe(true);
      expect(item).not.toHaveProperty('monograph');
    });
    const draft = PharmacopoeiaSeed.drafts(items)[0];
    expect(draft?.name).toBe(items[0]?.namePt ?? items[0]?.scientificName);
    expect(draft?.texts.summary?.pt).toContain(items[0]?.scientificName ?? '');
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
});
