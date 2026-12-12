import { describe, expect, it } from 'bun:test';
import { compareProducts } from './compare-screen';

describe('compare', () => {
  it('marks the product that is already in inventory', () => {
    const view = compareProducts(
      { id: 'sema', name: 'Sema' },
      { id: 'tirz', name: 'Tirz' },
      ['sema'],
    );
    expect(view.products[0]?.inInventory).toBe(true);
    expect(view.products[1]?.inInventory).toBe(false);
  });
});
