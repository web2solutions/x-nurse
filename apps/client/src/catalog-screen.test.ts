import { describe, expect, it } from 'bun:test';
import type { CatalogProduct } from '@x-nurse/domain';
import { householdCatalog } from './catalog-screen';

const products: CatalogProduct[] = [
  {
    id: 'global-1', name: 'Sema', compounded: false, groupId: null,
  },
  {
    id: 'mix-a', name: 'Mix A', compounded: true, groupId: 'group-a',
  },
  {
    id: 'mix-b', name: 'Mix B', compounded: true, groupId: 'group-b',
  },
];

describe('catalog', () => {
  it('hides another group compounded product and keeps the household formula', () => {
    const seen = householdCatalog('group-a', products);
    expect(seen.screen).toBe('catalog');
    expect(seen.products.map((product) => product.id)).toEqual(['global-1', 'mix-a']);
  });
});
