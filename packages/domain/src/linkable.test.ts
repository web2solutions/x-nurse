import { describe, expect, it } from 'bun:test';
import { linkableItems } from './linkable';

describe('linkable inventory', () => {
  it('offers only an in-use item that is not expired', () => {
    const items = [
      {
        id: 'sealed', state: 'sealed', expired: false, remaining: 10,
      },
      {
        id: 'open', state: 'in use', expired: false, remaining: 10,
      },
      {
        id: 'old', state: 'in use', expired: true, remaining: 10,
      },
      {
        id: 'empty', state: 'in use', expired: false, remaining: 0,
      },
    ];
    expect(linkableItems(items).map((item) => item.id)).toEqual(['open']);
  });
});
