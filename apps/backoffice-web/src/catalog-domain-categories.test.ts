import { expect, test } from 'bun:test';
import type { Category } from '@x-nurse/contracts';
import { categoriesForDomain, cycleLabel } from './pages/catalog-domains';

const categories: Category[] = ['steroid', 'peptide', 'unused', 'saved'].map((id) => ({
  id, slug: id, namePt: id, nameEn: id, color: null,
}));
const domain = [{ categoryId: 'steroid' }];
const all = [...domain, { categoryId: 'peptide' }];

test('009/AC-019.13 current-domain and unused categories remain assignable without other-domain choices', () => {
  expect(categoriesForDomain(categories, domain, 'saved', all).map(({ id }) => id))
    .toEqual(['steroid', 'unused', 'saved']);
  expect(categoriesForDomain(categories, [], null, all).map(({ id }) => id))
    .toEqual(['unused', 'saved']);
});

test('009/FR-019 unavailable usage preserves only the stored category and fails closed for creation', () => {
  expect(categoriesForDomain(categories, domain, 'saved', null).map(({ id }) => id)).toEqual(['saved']);
  expect(categoriesForDomain(categories, domain, null, null)).toEqual([]);
  expect(categoriesForDomain(categories, domain, 'peptide', all).map(({ id }) => id))
    .toEqual(['steroid', 'peptide', 'unused', 'saved']);
});

test('003/FR-023 cycle ranges use the interface unit and keep their numeric bounds', () => {
  const en = (_pt: string, english: string) => english;
  expect(cycleLabel(4, 8, en)).toBe('4–8 weeks');
  expect(cycleLabel(4, 4, en)).toBe('4 weeks');
  expect(cycleLabel(4, 8)).toBe('4–8 semanas');
  expect(cycleLabel(null, 8, en)).toBeNull();
  expect(cycleLabel(8, 4, en)).toBeNull();
});
