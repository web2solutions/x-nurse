/** Languages every published catalog text must have (005/FR-023). */
export const catalogLanguages = ['pt', 'en'] as const;

export type CatalogLanguage = (typeof catalogLanguages)[number];

/** Text kinds of a product in this slice of the catalog model (006 §8). */
export const productTextKinds = ['summary', 'description'] as const;

export type ProductTextKind = (typeof productTextKinds)[number];

export type LanguageTexts = Partial<Record<CatalogLanguage, string>>;

export type ProductTexts = Partial<Record<ProductTextKind, LanguageTexts>>;

/**
 * Publishing rules of a product (003/FR-006, 005/FR-023): the summary exists in both languages,
 * and any other text written in one language is also written in the other. The answer names
 * each missing text as `kind.language`, for example `summary.en`.
 */
export default class CatalogPublication {
  readonly #required: readonly ProductTextKind[] = ['summary'];

  missingTexts(texts: ProductTexts): string[] {
    return productTextKinds.flatMap((kind) => {
      const written = catalogLanguages.filter((language) => (texts[kind]?.[language] ?? '').trim() !== '');
      if (written.length === 0 && !this.#required.includes(kind)) {
        return [];
      }
      return catalogLanguages
        .filter((language) => !written.includes(language))
        .map((language) => `${kind}.${language}`);
    });
  }
}
