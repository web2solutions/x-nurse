export type SiteTextLocale = 'en' | 'pt';

/** The texts of one publishable item (product, article, glossary term), keyed by field. */
export type LocalizedTexts = Record<string, Partial<Record<SiteTextLocale, string>>>;

export type PublishVerdict = { ok: true } | { ok: false; missing: string[] };

const languageNames: Record<SiteTextLocale, string> = {
  en: 'English',
  pt: 'Portuguese',
};

const locales: readonly SiteTextLocale[] = ['en', 'pt'];

function present(text: string | undefined): boolean {
  return typeof text === 'string' && text.trim().length > 0;
}

/**
 * Bilingual completeness rule (005/FR-023): an item is published only when every
 * text it has in one language also exists in the other. The refusal names each
 * missing text, e.g. "English summary" (005/AC-023.1). An item with no text in
 * either language is vacuously complete.
 */
export default class PublishPolicy {
  readonly #locales = locales;

  check(texts: LocalizedTexts): PublishVerdict {
    const missing = Object.entries(texts).flatMap(([field, localized]) => {
      const byLocale = this.#locales.map(
        (locale) => [locale, present(localized[locale])] as const,
      );
      if (!byLocale.some(([, has]) => has)) {
        return [];
      }
      return byLocale
        .filter(([, has]) => !has)
        .map(([locale]) => `${languageNames[locale]} ${field}`);
    });
    return missing.length === 0 ? { ok: true } : { ok: false, missing };
  }
}
