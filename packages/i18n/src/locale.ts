import { locales, type Locale } from './locales';

/** Parses a stored or chosen language. Unknown values are Portuguese (032/§10). */
export default class LocaleChoice {
  static readonly storageKey = 'xn_language';

  static parse(value: unknown): Locale {
    return typeof value === 'string' && (locales as readonly string[]).includes(value)
      ? value as Locale
      : 'pt';
  }

  static documentLang(locale: Locale): string {
    return locale === 'en' ? 'en' : 'pt-BR';
  }

  static intl(locale: Locale): string {
    return locale === 'en' ? 'en-GB' : 'pt-BR';
  }

  /** First site visit: Portuguese when the browser asks for it, otherwise English (032/FR-005). */
  static fromBrowser(header: string | null): Locale {
    if (!header) {
      return 'en';
    }
    const tags = header.split(',').map((part) => part.trim().split(';')[0]?.toLowerCase() ?? '');
    const first = tags.find((tag) => tag !== '');
    if (!first) {
      return 'en';
    }
    return first.startsWith('pt') ? 'pt' : 'en';
  }
}
