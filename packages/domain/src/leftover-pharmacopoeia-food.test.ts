import { describe, expect, it } from 'bun:test';
import LeftoverPharmacopoeiaFood from './leftover-pharmacopoeia-food';

describe('leftover pharmacopoeia food (023/FR-001, FR-012)', () => {
  it('matches the leftover food source id and not the supplement identifier', () => {
    expect(LeftoverPharmacopoeiaFood.isLeftoverSourceId('api-i-anacyclus-pyrethrum')).toBe(true);
    expect(LeftoverPharmacopoeiaFood.isLeftoverSourceId('API-I-II-anacyclus-pyrethrum')).toBe(false);
    expect(LeftoverPharmacopoeiaFood.isLeftoverSourceId('usda-sr-legacy-171401')).toBe(false);
    expect(LeftoverPharmacopoeiaFood.matches(['api-i-juglans-regia'])).toBe(true);
    expect(LeftoverPharmacopoeiaFood.matches(['API-I-II-juglans-regia'])).toBe(false);
    expect(LeftoverPharmacopoeiaFood.matches([])).toBe(false);
  });
});
