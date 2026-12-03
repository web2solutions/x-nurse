import { describe, expect, it } from 'vitest';
import { createCatalog } from './catalog';

describe('catalog', () => {
  it('publishes one bilingual draft and restores a publication as a new draft', () => {
    const catalog = createCatalog();
    const portuguese = catalog.saveDraft([{ locale: 'pt', body: 'Guia' }]);
    expect(catalog.publish(portuguese.id).code).toBe('bilingual_required');
    const draft = catalog.saveDraft([
      { locale: 'en', body: 'Guide' },
      { locale: 'pt', body: 'Guia' },
    ]);
    const published = catalog.publish(draft.id);
    expect(published.published?.state).toBe('published');
    const id = published.published?.id ?? '';
    catalog.archive(id);
    expect(catalog.publications()[0]?.state).toBe('archived');
    const restored = catalog.restore(id);
    expect(restored?.unchanged).toBe(true);
    expect(restored?.draft.sourceId).toBe(id);
    expect(catalog.publications()[0]?.state).toBe('archived');
  });
});
