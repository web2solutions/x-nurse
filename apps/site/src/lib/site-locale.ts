import { LocaleChoice, type Locale } from '@x-nurse/i18n';

const toEnglish: Record<string, string> = {
  peptideos: 'peptides',
  esteroides: 'steroids',
  suplementos: 'supplements',
  'controle-de-danos': 'harm-control',
  insumos: 'harm-control',
  alimentos: 'foods',
  exercicios: 'exercises',
  programas: 'programs',
  calculadoras: 'calculators',
  guia: 'guide',
  glossario: 'glossary',
  noticias: 'news',
  busca: 'search',
  sobre: 'about',
  termos: 'terms',
  privacidade: 'privacy',
  stacks: 'stacks',
  'em-breve': 'coming-soon',
  reconstituicao: 'reconstitution',
  comparar: 'compare',
  protocolo: 'protocol',
  agenda: 'calendar',
  molecula: 'molecule',
};

const toInternal: Record<string, string> = Object.fromEntries(
  Object.entries(toEnglish).map(([internal, english]) => [english, internal === 'insumos' ? 'controle-de-danos' : internal]),
);

/** Public English paths and the Portuguese filesystem paths they rewrite to (032/FR-004). */
export default class SiteLocale {
  static readonly header = 'x-site-locale';

  static isLocale(value: string): value is Locale {
    return value === 'en' || value === 'pt';
  }

  static localeOf(pathname: string): Locale | null {
    const first = pathname.split('/').filter(Boolean)[0];
    return first && SiteLocale.isLocale(first) ? first : null;
  }

  static firstVisit(acceptLanguage: string | null): Locale {
    return LocaleChoice.fromBrowser(acceptLanguage);
  }

  static englishPath(pathname: string): string {
    const parts = pathname.split('/');
    return parts.map((part, index) => (index === 0 ? part : (toEnglish[part] ?? part))).join('/') || '/';
  }

  static internalPath(pathname: string): string {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length === 0) {
      return '/';
    }
    const rest = SiteLocale.isLocale(parts[0] ?? '') ? parts.slice(1) : parts;
    if (rest.length === 0) {
      return '/';
    }
    return `/${rest.map((part) => {
      if (part === 'insumos') return 'controle-de-danos';
      return toInternal[part] ?? part;
    }).join('/')}`;
  }

  static publicPath(locale: Locale, pathname: string): string {
    const internal = SiteLocale.internalPath(pathname);
    const english = SiteLocale.englishPath(internal);
    return english === '/' ? `/${locale}` : `/${locale}${english}`;
  }

  /** The search index of a language, one file (039/FR-005). */
  static searchIndex(locale: Locale): string {
    return `/${locale}/busca.json`;
  }

  /** The public address of an internal list href, keeping its query. */
  static publicHref(locale: Locale, href: string): string {
    const [path, search] = href.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? '/');
    return search ? `${prefixed}?${search}` : prefixed;
  }

  static switchPath(pathname: string, next: Locale): string {
    return SiteLocale.publicPath(next, pathname);
  }
}
