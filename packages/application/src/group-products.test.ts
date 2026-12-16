import { describe, expect, it } from 'bun:test';
import { CatalogProfile } from './catalog-ports';
import type { GroupCatalogStore, ProductRecord } from './catalog-ports';
import GroupProducts, { groupProductSlug } from './group-products';
import type { CustomerContext } from './inventory-ports';

const customer: CustomerContext = {
  accountId: 'account-1',
  groupId: '00000000-0000-4000-8000-0000000000a1',
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: 'member-1',
  role: 'owner',
};

const record = (overrides: Partial<ProductRecord> = {}): ProductRecord => ({
  id: 'product-1',
  slug: 'formula-f12345678',
  name: 'Recovery mix',
  type: 'supplement',
  categoryId: 'category-1',
  lifecycle: 'draft',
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
  texts: {},
  contentOrigin: 'group',
  importedAt: null,
  profile: CatalogProfile.blank(),
  updatedAt: new Date('2026-12-16T10:00:00.000Z'),
  publishedAt: null,
  compounded: true,
  visibility: 'group',
  creatorGroupId: customer.groupId,
  reviewedBy: null,
  reviewedAt: null,
  components: [{ name: 'BPC-157', quantity: 5, unit: 'mg' }],
  ...overrides,
});

type Created = {
  groupId: string;
  product: { id: string; slug: string; name: string; createdAt: Date };
  components: readonly { name: string; quantity: number; unit: string }[];
};

const store = (outcome: 'created' | 'slug_taken' | 'category_missing' = 'created') => {
  const calls: Created[] = [];
  let created = record();
  const fake: GroupCatalogStore = {
    householdProducts: async () => (outcome === 'created' ? [created] : []),
    createCompounded: async (groupId, product, components) => {
      calls.push({ groupId, product, components });
      created = record({ id: product.id, slug: product.slug, name: product.name });
      return outcome;
    },
  };
  return { calls, fake, created: () => created };
};

const ids = () => {
  let next = 0;
  return {
    next: () => {
      next += 1;
      return `00000000-0000-4000-8000-00000000000${next}`;
    },
  };
};

const clock = { now: () => new Date('2026-12-16T10:00:00.000Z') };

describe('groupProductSlug (001/FR-006)', () => {
  it('slugifies the formula name and suffixes the product id', () => {
    expect(groupProductSlug('Recovery Mix', 'abcd1234-rest')).toBe('recovery-mix-fabcd1234');
    expect(groupProductSlug('Cápsula Êxito!', 'abcd1234-rest')).toBe('capsula-exito-fabcd1234');
    expect(groupProductSlug('!!!', 'abcd1234-rest')).toBe('formula-fabcd1234');
    expect(groupProductSlug('x'.repeat(200), 'abcd1234-rest').length).toBeLessThanOrEqual(110);
  });
});

describe('GroupProducts (001/FR-006, decision 0019 item 17)', () => {
  it('reads the household catalog of the customer group', async () => {
    const { fake } = store();
    const products = new GroupProducts(fake, clock, ids());
    expect(await products.household(customer)).toEqual([record()]);
  });

  it('creates a compounded product with slug and components for the customer group', async () => {
    const { fake, calls } = store();
    const products = new GroupProducts(fake, clock, ids());
    const result = await products.create(customer, {
      name: 'Recovery Mix',
      components: [
        { name: 'BPC-157', quantity: 5, unit: 'mg' },
        { name: 'TB-500', quantity: 2, unit: 'mg' },
      ],
    });
    expect(result.status).toBe('ok');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.groupId).toBe(customer.groupId);
    expect(calls[0]?.product.slug).toBe('recovery-mix-f00000000');
    expect(calls[0]?.components).toHaveLength(2);
  });

  it('refuses when the store reports a taken slug or a missing category', async () => {
    const taken = new GroupProducts(store('slug_taken').fake, clock, ids());
    expect(await taken.create(customer, { name: 'Mix', components: [] })).toEqual({
      status: 'refused', code: 'slug_taken',
    });
    const missing = new GroupProducts(store('category_missing').fake, clock, ids());
    expect(await missing.create(customer, { name: 'Mix', components: [] })).toEqual({
      status: 'refused', code: 'category_missing',
    });
  });
});
