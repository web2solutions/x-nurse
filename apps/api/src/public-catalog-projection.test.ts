import { describe, expect, it } from 'vitest';
import type { ProductRecord } from '@x-nurse/application';
import PublicCatalogProjection, { loadPublicNameGuard } from './public-catalog-projection';

const product = (overrides: Partial<ProductRecord> = {}): ProductRecord => ({
  id: 'product-1',
  slug: 'example',
  name: 'Example compound',
  type: 'peptide',
  categoryId: 'category-1',
  lifecycle: 'published',
  facts: {
    evidenceGrade: 'B',
    safetyGrade: 'C',
    regulatoryStatus: 'Research reference',
    halfLife: '3 hours',
    vialSize: null,
    commonDose: null,
    primaryRoute: 'subcutaneous',
    storageTemperature: '2-8 C',
    needsRefrigeration: true,
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  },
  texts: {
    summary: { pt: 'Fato científico. Mais contexto.', en: 'Scientific fact. More context.' },
    description: { pt: '<p>Fato científico.</p><p>Mais contexto.</p>', en: null },
  },
  updatedAt: new Date('2026-12-09T00:00:00.000Z'),
  publishedAt: new Date('2026-12-09T00:00:00.000Z'),
  ...overrides,
});

const guard = (blocked: string) => ({
  matches: (value: string) => value.toLowerCase().includes(blocked),
});

describe('005/FR-025, 009/FR-001: public catalog identity projection', () => {
  it('removes blocked identity and CTA fragments while preserving neighboring facts and references', () => {
    const record = product({
      facts: {
        ...product().facts,
        regulatoryStatus: 'Published fact; blockedbrand official page',
      },
      texts: {
        summary: {
          pt: 'Fato científico. blockedbrand official CTA. Mais contexto.',
          en: JSON.stringify('Scientific fact. blockedbrand datasheet. More context.'),
        },
        description: { pt: '<p>Fato científico.</p><p>blockedbrand: compre agora.</p>', en: null },
      },
      guide: {
        scalars: {
          references: '1. Scientific paper. +2. blockedbrand datasheet +3. Independent monograph',
          evidenceNote: 'See https://public.example/paper. blockedbrand attribution',
        },
        texts: {
          summary: { pt: 'Resumo científico. blockedbrand CTA.', en: 'Scientific summary.' },
          mechanism: { pt: 'Mechanism reported in studies.', en: null },
        },
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: ['internal.path'],
      },
    });
    const projected = new PublicCatalogProjection(guard('blockedbrand')).product(record);

    expect(projected).not.toBeNull();
    expect(projected?.facts.regulatoryStatus).toBeNull();
    expect(projected?.texts.summary).toEqual({
      pt: 'Fato científico. Mais contexto.',
      en: 'Scientific fact. More context.',
    });
    expect(projected?.texts.description.pt).toBe('Fato científico.');
    expect(projected?.guide.scalars.references).toBe('1. Scientific paper.\n+3. Independent monograph');
    expect(projected?.guide.scalars.evidenceNote).toBe('See https://public.example/paper.');
    expect(projected?.guide.texts.summary.pt).toBe('Resumo científico.');
    expect(projected?.guide.texts.mechanism.pt).toBe('Mechanism reported in studies.');
  });

  it('fails closed for an imported guide when the blocked-name list is unavailable', () => {
    expect(new PublicCatalogProjection(null)
      .product(product({ guide: { imported: true } }))).toBeNull();
    expect(new PublicCatalogProjection(null).summary(product({ hasGuide: true }))).toBeNull();
    expect(new PublicCatalogProjection(null).product(product())).not.toBeNull();
  });

  it('loads patterns from the existing environment contract without exposing their values', () => {
    expect(loadPublicNameGuard({ NAME_GUARD_PATTERNS: 'blockedbrand, another' }, '/none')?.matches('BLOCKEDBRAND page')).toBe(true);
    expect(loadPublicNameGuard({ NAME_GUARD_PATTERNS: '  ' }, '/none')).toBeNull();
  });
});
