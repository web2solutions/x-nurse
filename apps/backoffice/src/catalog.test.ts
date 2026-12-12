import { describe, expect, it } from 'bun:test';
import { createCatalog } from './catalog';

describe('catalog', () => {
  it('publishes one bilingual draft and restores a publication as a new draft', () => {
    const catalog = createCatalog();
    const portuguese = catalog.saveDraft([{ locale: 'pt', body: 'Guia' }], 'peptide');
    expect(catalog.publish(portuguese.id)).toEqual({
      published: null,
      code: 'bilingual_required',
      field: 'en',
    });
    const missingType = catalog.saveDraft([
      { locale: 'en', body: 'Guide' },
      { locale: 'pt', body: 'Guia' },
    ]);
    expect(catalog.publish(missingType.id).field).toBe('type');
    const draft = catalog.saveDraft([
      { locale: 'en', body: 'Guide' },
      { locale: 'pt', body: 'Guia' },
    ], 'peptide');
    const published = catalog.publish(draft.id);
    expect(published.published?.state).toBe('published');
    const id = published.published?.id ?? '';
    catalog.archive(id);
    expect(catalog.publications()[0]?.state).toBe('archived');
    const restored = catalog.restore(id);
    expect(restored?.unchanged).toBe(true);
    expect(restored?.draft.sourceId).toBe(id);
    expect(catalog.publications()[0]?.state).toBe('archived');
    expect(catalog.drafts().some((row) => row.id === restored?.draft.id)).toBe(true);
    expect(catalog.restore('missing')).toBeNull();
  });

  it('publishes a new half-life, keeps older publications, and hides an archived product', () => {
    const catalog = createCatalog();
    const guides = [
      { locale: 'en' as const, body: 'Guide' },
      { locale: 'pt' as const, body: 'Guia' },
    ];
    const first = catalog.saveDraft(guides, 'peptide', { productId: 'sema', halfLife: '2 h' });
    const firstId = catalog.publish(first.id).published?.id ?? '';
    const second = catalog.saveDraft(guides, 'peptide', { productId: 'sema', halfLife: '4 h' });
    catalog.publish(second.id);
    const third = catalog.saveDraft(guides, 'peptide', { productId: 'sema', halfLife: '5 h' });
    catalog.publish(third.id);
    const before = JSON.stringify(catalog.publications());
    const restored = catalog.restore(firstId);
    expect(restored?.draft.halfLife).toBe('2 h');
    expect(JSON.stringify(catalog.publications())).toBe(before);
    const revised = catalog.revise(firstId, '3 h');
    catalog.publish(revised?.id ?? '');
    expect(catalog.shownHalfLife('sema')).toBe('3 h');
    expect(catalog.audits().at(-1)).toEqual({
      productId: 'sema',
      before: '2 h',
      after: '3 h',
    });
    const owned = catalog.saveDraft(guides, 'peptide', { productId: 'b12', halfLife: '1 h' });
    const ownedId = catalog.publish(owned.id).published?.id ?? '';
    catalog.archive(ownedId);
    expect(catalog.readOwned('b12')?.state).toBe('archived');
    expect(catalog.offer('b12')).toBeNull();
    expect(catalog.revise('missing', '9 h')).toBeNull();
  });
});
