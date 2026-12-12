import { describe, expect, it } from 'bun:test';
import { visibleCatalog } from './catalog';

describe('catalog', () => {
  it('hides another group compounded product', () => {
    const products = [
      {
        id: 'global-1', name: 'Sema', compounded: false, groupId: null,
      },
      {
        id: 'mix-a', name: 'Blend A', compounded: true, groupId: 'group-a',
      },
    ];
    expect(visibleCatalog('group-b', products).map((product) => product.id)).toEqual(['global-1']);
    expect(visibleCatalog('group-a', products).map((product) => product.id)).toEqual([
      'global-1',
      'mix-a',
    ]);
  });
});
