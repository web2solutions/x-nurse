import { describe, expect, it } from 'bun:test';
import { lampOrder } from './lamp-order';

describe('lamp order (005/FR-029)', () => {
  it('puts the longest in front and goes down on both sides', () => {
    expect(lampOrder([1, 2, 3, 4, 5, 6])).toEqual([6, 4, 2, 1, 3, 5]);
    expect(lampOrder([1, 2, 3])).toEqual([3, 1, 2]);
  });

  it('keeps short lists whole', () => {
    expect(lampOrder([])).toEqual([]);
    expect(lampOrder([7])).toEqual([7]);
  });
});
