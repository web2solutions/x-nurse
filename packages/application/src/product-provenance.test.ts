import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type CatalogStore, type ProductRecord } from './catalog-ports';
import type { OperatorContext } from './catalog-editor';
import ProductProvenance, {
  type IdentityPair, type ImportedProduct, type ImportRun, type ProductFieldValue,
  type ProductProvenanceStore,
} from './product-provenance';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1',
  roles: ['catalog editor'],
  origin: 'test',
};
const finance: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e2',
  roles: ['affiliate finance'],
  origin: 'test',
};
const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e3',
  roles: ['support'],
  origin: 'test',
};

const value: ProductFieldValue = {
  id: '00000000-0000-4000-8000-0000000000f1',
  productId: 'product-1',
  field: 'name',
  value: 'Vial',
  class: 'import',
  sourceKey: 'src-a',
  importedAt: new Date('2026-12-09T03:00:00Z'),
  chosen: true,
  confirmed: false,
  factKind: 'name',
  citationCid: null,
  citationTitle: null,
  citationJournal: null,
  citationYear: null,
  citationPublicId: null,
  revision: 1,
};

function memoryStore(
  confirmOk: boolean | 'stale' | 'invalid',
  pairs: IdentityPair[] = [],
): ProductProvenanceStore {
  const runs: ImportRun[] = [];
  const products: ImportedProduct[] = [{ id: 'product-1', slug: 'vial', name: 'Vial' }];
  return {
    values: async () => [value],
    valuesFor: async () => [value],
    confirm: async () => {
      if (confirmOk === 'stale' || confirmOk === 'invalid') {
        return confirmOk;
      }
      return confirmOk ? 'ok' : 'missing';
    },
    importRuns: async () => runs,
    recordImportRun: async (run) => { runs.push(run); },
    importedProducts: async () => products,
    identityPairs: async () => pairs,
  };
}

const vial: ProductRecord = {
  id: 'product-1',
  slug: 'vial',
  name: 'Vial',
  type: 'peptide',
  categoryId: 'cat-1',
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
  },
  texts: { summary: { pt: 'Resumo', en: 'Summary' } },
  lifecycle: 'draft',
  contentOrigin: 'import',
  importedAt: new Date('2026-12-09T03:00:00Z'),
  profile: CatalogProfile.blank(),
  updatedAt: new Date('2026-12-09T03:00:00Z'),
  publishedAt: null,
  compounded: false,
  visibility: 'public',
  creatorGroupId: null,
  reviewedBy: null,
  reviewedAt: null,
  components: [],
};

function catalog(found: boolean): CatalogStore {
  return {
    categories: async () => [],
    createCategory: async () => 'created',
    products: async () => [],
    product: async () => (found ? vial : null),
    saveProduct: async () => 'saved',
    setLifecycle: async () => undefined,
    unresolvedBlendComponents: async () => [],
    recordPublication: async () => 1,
    discardPublication: async () => undefined,
    publicationHistory: async () => [],
    groupProductsForReview: async () => [],
    setReview: async () => 'updated',
    audit: async () => undefined,
  };
}

describe('product provenance (003/FR-030, FR-031)', () => {
  it('refuses a role without catalog provenance, a missing product, and a missing value', async () => {
    const clock = { now: () => new Date('2026-12-09T03:00:00Z') };
    const allowed = new ProductProvenance(memoryStore(true), catalog(true), clock);
    await expect(allowed.values(editor, 'product-1')).resolves.toMatchObject({ status: 'ok' });
    await expect(allowed.confirm(editor, 'product-1', 'name', value.id, 1))
      .resolves.toMatchObject({ status: 'ok' });
    await expect(allowed.importRuns(editor)).resolves.toEqual({ status: 'ok', value: [] });
    await expect(allowed.openIssues(editor)).resolves.toMatchObject({ status: 'ok' });

    await expect(allowed.values(finance, 'product-1')).resolves.toEqual({ status: 'denied' });
    await expect(allowed.confirm(finance, 'product-1', 'name', value.id, 1))
      .resolves.toEqual({ status: 'denied' });
    await expect(allowed.importRuns(finance)).resolves.toEqual({ status: 'denied' });
    await expect(allowed.values(support, 'product-1')).resolves.toEqual({ status: 'denied' });
    await expect(allowed.openIssues(support)).resolves.toEqual({ status: 'denied' });

    const missing = new ProductProvenance(memoryStore(true), catalog(false), clock);
    await expect(missing.values(editor, 'gone')).resolves.toEqual({ status: 'not_found' });
    await expect(missing.confirm(editor, 'gone', 'name', value.id, 1))
      .resolves.toEqual({ status: 'not_found' });

    const refused = new ProductProvenance(memoryStore(false), catalog(true), clock);
    await expect(refused.confirm(editor, 'product-1', 'name', value.id, 1))
      .resolves.toEqual({ status: 'not_found' });
    const stale = new ProductProvenance(memoryStore('stale'), catalog(true), clock);
    await expect(stale.confirm(editor, 'product-1', 'name', value.id, 1))
      .resolves.toEqual({ status: 'stale' });
    const invalid = new ProductProvenance(memoryStore('invalid'), catalog(true), clock);
    await expect(invalid.confirm(editor, 'product-1', 'name', value.id, 1))
      .resolves.toEqual({ status: 'invalid' });

    const paired = new ProductProvenance(memoryStore(true, [{
      id: '00000000-0000-4000-8000-0000000000f2',
      leftSlug: 'other-vial',
      rightSlug: 'vial',
      reason: 'no shared chemical key',
      status: 'open',
      recordedAt: new Date('2026-12-09T03:00:00Z'),
    }]), catalog(true), clock);
    await expect(paired.openIssues(editor)).resolves.toEqual({
      status: 'ok',
      value: expect.arrayContaining([expect.objectContaining({
        kind: 'identity',
        leftSlug: 'other-vial',
        rightSlug: 'vial',
        reason: 'no shared chemical key',
      })]),
    });

    const descriptions: ProductFieldValue[] = [{
      ...value,
      id: '00000000-0000-4000-8000-0000000000f3',
      field: 'description.pt',
      value: 'Descrição A',
      factKind: 'description.pt',
    }, {
      ...value,
      id: '00000000-0000-4000-8000-0000000000f4',
      field: 'description.pt',
      value: 'Descrição B',
      sourceKey: 'src-b',
      chosen: false,
      factKind: 'description.pt',
    }];
    const conflicted = new ProductProvenance({
      ...memoryStore(true),
      values: async () => descriptions,
      valuesFor: async () => descriptions,
    }, catalog(true), clock);
    await expect(conflicted.openIssues(editor)).resolves.toEqual({
      status: 'ok',
      value: expect.arrayContaining([expect.objectContaining({
        kind: 'conflict',
        field: 'description.pt',
        slug: 'vial',
      })]),
    });
    await expect(conflicted.values(editor, 'product-1')).resolves.toMatchObject({
      status: 'ok',
      value: {
        fields: expect.arrayContaining([
          expect.objectContaining({ field: 'description.pt', outcome: 'conflict' }),
        ]),
      },
    });
  });
});
