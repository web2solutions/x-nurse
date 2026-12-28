import {
  describe, expect, mock, test,
} from 'bun:test';

let asked: Headers | null = null;

mock.module('server-only', () => ({}));
mock.module('next/font/local', () => ({ default: () => ({ variable: '--font' }) }));
mock.module('next/headers', () => ({
  headers: async () => {
    if (!asked) throw new Error('outside a request');
    return asked;
  },
}));

describe('032/FR-003, FR-006 the first words of a page follow its language', () => {
  test('the title and the description are in the language of the address', async () => {
    const { generateMetadata } = await import('./app/layout');
    const { default: SiteLocale } = await import('./lib/site-locale');
    asked = new Headers({ [SiteLocale.header]: 'pt' });
    const portuguese = await generateMetadata();
    expect(portuguese.title).toMatchObject({
      default: 'X-Coach: peptídeos, SARMs, esteroides, suplementos, treino e nutrição',
      template: '%s · x-coach',
    });
    asked = new Headers({ [SiteLocale.header]: 'en' });
    const english = await generateMetadata();
    expect(english.title).toMatchObject({
      default: 'X-Coach: peptides, SARMs, steroids, supplements, training, and nutrition',
    });
    expect(english.description).toStartWith('Open catalogs of compounds');
    expect(english.openGraph).toMatchObject({ description: english.description });
  });

  test('without a request the page is in English, at the first address', async () => {
    const { requestLocale, requestPath } = await import('./lib/site-request-locale');
    asked = null;
    expect([await requestLocale(), await requestPath()]).toEqual(['en', '/']);
    asked = new Headers({ 'x-site-path': '/pt/peptides' });
    expect([await requestLocale(), await requestPath()]).toEqual(['en', '/pt/peptides']);
  });
});
