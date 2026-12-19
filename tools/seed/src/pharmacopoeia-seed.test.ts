import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import PharmacopoeiaSeed from './pharmacopoeia-seed.ts';

const file = new URL('../data/pharmacopoeia-items.json', import.meta.url);

describe('pharmacopoeia items (021/FR-012)', () => {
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
    expect(draft?.texts.summary?.pt).toContain(items[0]?.scientificName ?? '');
    expect(draft?.texts.summary?.pt).not.toContain('consists of');
  });
});
