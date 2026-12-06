export type SiteLocale = 'en' | 'pt';

const supportedLocales: readonly SiteLocale[] = ['en', 'pt'];

function matchesLocale(tag: string, locale: SiteLocale): boolean {
  return tag === locale || tag.startsWith(`${locale}-`);
}

/**
 * Picks the site language for `/` (005/FR-016): the first supported language in
 * `Accept-Language` header order, falling back to English. No cookie is written;
 * the choice is renegotiated per request (005/FR-024).
 */
export default class LocaleNegotiator {
  readonly #locales = supportedLocales;

  negotiate(acceptLanguage: string | null | undefined): SiteLocale {
    const matched = (acceptLanguage ?? '')
      .split(',')
      .map((entry) => entry.split(';')[0]?.trim().toLowerCase() ?? '')
      .filter((tag) => tag.length > 0)
      .map((tag) => this.#locales.find((locale) => matchesLocale(tag, locale)))
      .find((locale) => locale !== undefined);
    return matched ?? 'en';
  }
}
