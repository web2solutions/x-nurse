import { describe, expect, it } from 'bun:test';
import SiteLocale from './site-locale';

describe('SiteLocale (032/FR-004, FR-005)', () => {
  it('032/FR-004, FR-006 round-trips the actual reconstitution guide route', () => {
    (['en', 'pt'] as const).forEach((locale) => {
      expect(SiteLocale.publicPath(locale, '/guia/reconstituicao'))
        .toBe(`/${locale}/guide/reconstitution`);
      expect(SiteLocale.internalPath(`/${locale}/guide/reconstitution`))
        .toBe('/guia/reconstituicao');
    });
  });

  it('maps Portuguese filesystem paths to English public paths', () => {
    expect(SiteLocale.publicPath('pt', '/peptideos/bpc-157')).toBe('/pt/peptides/bpc-157');
    expect(SiteLocale.internalPath('/en/peptides/bpc-157')).toBe('/peptideos/bpc-157');
    expect(SiteLocale.switchPath('/pt/peptides/bpc-157', 'en')).toBe('/en/peptides/bpc-157');
    expect(SiteLocale.publicPath('pt', '/insumos')).toBe('/pt/harm-control');
    expect(SiteLocale.internalPath('/pt/insumos')).toBe('/controle-de-danos');
    expect(SiteLocale.publicPath('pt', '/peptideos/comparar/bpc-157-vs-tb-500'))
      .toBe('/pt/peptides/compare/bpc-157-vs-tb-500');
    expect(SiteLocale.internalPath('/en/peptides/compare/bpc-157-vs-tb-500'))
      .toBe('/peptideos/comparar/bpc-157-vs-tb-500');
    expect(SiteLocale.publicHref('en', '/peptideos?via=Oral')).toBe('/en/peptides?via=Oral');
    expect(SiteLocale.publicHref('pt', '/alimentos')).toBe('/pt/foods');
  });

  it('opens a first visit from the browser language', () => {
    expect(SiteLocale.firstVisit('pt-BR')).toBe('pt');
    expect(SiteLocale.firstVisit('de-DE')).toBe('en');
  });
});
