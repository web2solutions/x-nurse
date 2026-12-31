import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import {
  citedDoses, compareHref, compareSlugs, doseMcg, guideList, guideText, logAxis, massLabel,
  scalarText,
} from './compare';

const guide = (values: Partial<NonNullable<Product['guide']>>): NonNullable<Product['guide']> => ({
  scalars: {},
  texts: {},
  reconstitution: null,
  syringe: null,
  protocolTiers: null,
  blendComponents: null,
  gaps: [],
  ...values,
});

describe('P1: product comparison', () => {
  it('reads two to four valid slugs from the address and writes it back', () => {
    expect(compareSlugs('bpc-157-vs-tb-500')).toEqual(['bpc-157', 'tb-500']);
    expect(compareSlugs('a-vs-a')).toBeNull();
    expect(compareSlugs('a-vs-B-vs-c-vs-d-vs-e')).toEqual(['a', 'b', 'c', 'd']);
    expect(compareSlugs('a-vs-..%2Fx')).toBeNull();
    expect(compareSlugs('50%')).toBeNull();
    expect(compareHref(['a', 'b', 'c', 'd', 'e'])).toBe('/peptideos/comparar/a-vs-b-vs-c-vs-d');
    expect(compareHref(['a', 'b'], '/suplementos')).toBe('/suplementos/comparar/a-vs-b');
  });

  it('reads scalars, texts and JSON lists, treating blanks and bad JSON as absent', () => {
    const g = guide({
      scalars: {
        halfLife: ' 30 min ', blank: ' ', count: 3, none: null,
      },
      texts: {
        risks: { pt: '["Sono", " ", 4]', en: null },
        prose: { pt: null, en: 'English' },
        broken: { pt: '[nope', en: null },
        object: { pt: '{"a":1}', en: null },
        notArray: { pt: '["x"', en: null },
      },
    });
    expect(scalarText(g, 'halfLife')).toBe('30 min');
    expect(scalarText(g, 'blank')).toBeNull();
    expect(scalarText(g, 'count')).toBe('3');
    expect(scalarText(g, 'none')).toBeNull();
    expect(scalarText(undefined, 'x')).toBeNull();
    expect(guideText(g, 'prose')).toBe('English');
    expect(guideText(g, 'missing')).toBeNull();
    expect(guideList(g, 'risks')).toEqual(['Sono']);
    expect(guideList(g, 'prose')).toEqual([]);
    expect(guideList(g, 'broken')).toEqual([]);
    expect(guideList(g, 'object')).toEqual([]);
    expect(guideList(guide({ texts: { obj: { pt: '[{"a":1}]', en: null } } }), 'obj')).toEqual([]);
  });

  it('parses plain doses only and builds the cited dose axis', () => {
    expect(doseMcg('250 mcg')).toBe(250);
    expect(doseMcg('1,5 mg')).toBe(1500);
    expect(doseMcg('2 IU')).toBeNull();
    expect(doseMcg('0 mcg')).toBeNull();
    expect(doseMcg(null)).toBeNull();
    const g = guide({
      protocolTiers: [
        { name: 'Beginner', dose: '100 mcg' }, { name: 'Custom', dose: '2 mg' }, { name: 'X', dose: 'varia' },
      ],
    });
    expect(citedDoses(g)).toEqual([
      { label: 'Inicial', mcg: 100, text: '100 mcg' }, { label: 'Custom', mcg: 2000, text: '2 mg' },
    ]);
    expect(citedDoses(undefined)).toEqual([]);
    const axis = logAxis([100, 2000]);
    expect([axis.min, axis.max]).toEqual([100, 10000]);
    expect(axis.at(1000)).toBe(50);
    expect([logAxis([]).min, logAxis([]).max]).toEqual([1, 10]);
    expect(logAxis([100]).max).toBe(1000);
    expect(massLabel(250)).toBe('250 mcg');
    expect(massLabel(1500)).toBe('1,5 mg');
  });
});
