/** Languages every published catalog text must have (005/FR-023). */
export const catalogLanguages = ['pt', 'en'] as const;

export type CatalogLanguage = (typeof catalogLanguages)[number];

/**
 * Text kinds of a product, the full product guide of the catalog model (006 §8). Operator
 * edits of every guide section live in product_texts and prevail over the imported guide
 * (003/FR-007, XNU-155); the names match the public guide projection keys.
 */
export const productTextKinds = [
  'summary',
  'description',
  'mechanism',
  'usageOverview',
  'usageProtocol',
  'dosingByObjective',
  'dosingProtocol',
  'titrationProtocol',
  'cycleInfo',
  'benefits',
  'risks',
  'contraindications',
  'timeline',
  'expectationTimeline',
  'applicationTechnique',
  'administrationSteps',
  'storageInstructions',
  'importantNotes',
  'combinations',
  'stacks',
  'faq',
  'reconstitutionSteps',
  'requiredMaterials',
  'drugInteractions',
  'foodTiming',
  'consensus',
] as const;

export type ProductTextKind = (typeof productTextKinds)[number];

export type LanguageTexts = Partial<Record<CatalogLanguage, string>>;

export type ProductTexts = Partial<Record<ProductTextKind, LanguageTexts>>;

/**
 * Publishing rules of a product (003/FR-006, 003/FR-007, 005/FR-023): the summary exists in
 * both languages, and any other text written in one language is also written in the other.
 * The answer names each missing text as `kind.language`, for example `summary.en`.
 */
export default class CatalogPublication {
  readonly #required: readonly ProductTextKind[] = ['summary'];

  /** AC-006.1 also applies when a catalog source omits a required type. */
  missingFields(product: { type: string | null; texts: ProductTexts }): string[] {
    const missing = this.missingTexts(product.texts);
    return product.type?.trim() ? missing : ['type', ...missing];
  }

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

  /**
   * A sealed or reconstituted shelf life given as text without its days cannot be published
   * (003/FR-006, AC-006.2).
   */
  static missingShelfLifeDays(input: {
    sealedText: string | null;
    sealedDays: number | null;
    reconstitutedText: string | null;
    reconstitutedDays: number | null;
  }): string[] {
    const missing: string[] = [];
    if ((input.sealedText ?? '').trim() !== '' && input.sealedDays === null) {
      missing.push('sealedShelfDays');
    }
    if ((input.reconstitutedText ?? '').trim() !== '' && input.reconstitutedDays === null) {
      missing.push('reconstitutedShelfDays');
    }
    return missing;
  }
}
