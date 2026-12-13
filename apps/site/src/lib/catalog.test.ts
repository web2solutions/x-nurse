import { describe, expect, it } from 'bun:test';
import { cacheTagsFor, SELF_REVALIDATE_SECONDS } from './catalog';

// 005/T-026: every cached public read carries the refresh scope its backoffice write
// revalidates through POST /internal/refresh, so a publish or archive reaches the next page
// load; the self-revalidate bound is FR-019's "at most 60 seconds" for a missed refresh.
describe('cacheTagsFor', () => {
  it('tags catalog reads with the catalog scope a product publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products?type=peptide')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products/algum-peptideo')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/categories')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/stacks')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/programas')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/alimentos')).toEqual(['catalog']);
  });

  it('tags editorial reads with the kind scope an editorial publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/editorial/term')).toEqual(['editorial:term']);
    expect(cacheTagsFor('http://api.test/v1/public/editorial/article')).toEqual(['editorial:article']);
    expect(cacheTagsFor('http://api.test/v1/public/editorial/news')).toEqual(['editorial:news']);
  });

  it('tags legal reads with both kind scopes a legal publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/legal')).toEqual(['legal:privacy', 'legal:terms']);
  });

  it('keeps the self-refresh bound at the 60 seconds FR-019 allows', () => {
    expect(SELF_REVALIDATE_SECONDS).toBe(60);
  });
});
