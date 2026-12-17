import { describe, expect, it } from 'bun:test';
import mergeGuideCatalog, { peptideOwnedSlugs } from './guide-file.ts';

const catalog = `{
  "guides": [
    { "slug": "alfa" }
  ],
  "programs": []
}
`;

describe('guide catalog merge', () => {
  it('appends a record and replaces it when the record changes', () => {
    const next = mergeGuideCatalog(catalog, [{ slug: 'winstrol', attach: 'steroid' }]);
    expect(next).toContain('"slug": "alfa"');
    expect(next).toContain('"attach": "steroid"');
    expect(mergeGuideCatalog(next, [{ slug: 'winstrol', attach: 'steroid' }])).toBe(next);
    const changed = mergeGuideCatalog(next, [{
      slug: 'winstrol',
      attach: 'steroid',
      published: true,
    }]);
    expect(changed).toContain('"published": true');
    expect(changed).not.toBe(next);
  });

  it('refuses a record, a catalog, or an attach block that does not fit', () => {
    expect(() => mergeGuideCatalog(catalog, [{}])).toThrow('missing a slug');
    expect(() => mergeGuideCatalog(catalog, [{ slug: 'a' }, { slug: 'a' }])).toThrow('not unique');
    expect(() => mergeGuideCatalog(catalog, [{ slug: 'alfa' }])).toThrow('already belongs');
    expect(peptideOwnedSlugs(catalog)).toEqual(new Set(['alfa']));
    expect(peptideOwnedSlugs('[]')).toEqual(new Set());
    expect(() => mergeGuideCatalog('[]', [{ slug: 'a' }])).toThrow('not a change set');
    expect(() => mergeGuideCatalog('{"guides":[]}', [{ slug: 'a' }])).toThrow('no programs array');
    const misplaced = `{
  "guides": [
    { "slug": "alfa",
      "attach": "steroid" }
  ]
}`;
    expect(() => mergeGuideCatalog(misplaced, [{ slug: 'alfa', attach: 'steroid' }])).toThrow(
      'not at the end',
    );
  });
});
