import { describe, expect, it } from 'bun:test';
import {
  categoryName, findProduct, products, reconstitutionRows,
} from './index';

describe('POC fixtures', () => {
  it('has unique product slugs and resolves them', () => {
    expect(new Set(products.map((p) => p.slug)).size).toBe(products.length);
    expect(findProduct('bpc-157')?.name).toBe('BPC-157');
    expect(findProduct('missing')).toBeUndefined();
  });

  it('names known categories and falls back to the slug', () => {
    expect(categoryName('gh')).toBe('Eixo do GH');
    expect(categoryName('other')).toBe('other');
  });

  it('computes U-100 units from vial, water, and dose', () => {
    expect(reconstitutionRows[0]).toMatchObject({ mgPerMl: 5, units: 5 });
    expect(reconstitutionRows[2]).toMatchObject({ mgPerMl: 5, units: 10 });
  });
});
