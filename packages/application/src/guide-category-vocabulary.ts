/** One guide category row as the change set carries it. */
export type GuideCategory = {
  slug: string;
  nameEn: string;
  namePt: string;
  color: string | null;
};

/**
 * Canonical guide-category vocabulary for the import (006/FR-003, decision 0005: the
 * catalog source is x-synth, its product categories included). The XNU-135 fallout fix
 * coined three short slugs that duplicate x-synth-style categories already carried by
 * other guides, so the public filter listed near-identical labels twice. The importer
 * resolves an aliased slug to the canonical row before writing; an unknown or empty
 * slug is kept as it arrived.
 */
export default class GuideCategoryVocabulary {
  static readonly #xSynthAliases: Readonly<Record<string, GuideCategory>> = {
    'sexual-health': {
      slug: 'sexual-drive-health-support-compound',
      nameEn: 'Sexual drive & health support compound',
      namePt: 'Libido e saúde sexual',
      color: '#e11d48',
    },
    cognitive: {
      slug: 'cognitive-support-compound',
      nameEn: 'Cognitive support compound',
      namePt: 'Suporte cognitivo',
      color: '#8b5cf6',
    },
    immunity: {
      slug: 'immune-support-compound',
      nameEn: 'Immune Support Compound',
      namePt: 'Suporte imunológico',
      color: '#f59e0b',
    },
  };

  readonly #aliases: Readonly<Record<string, GuideCategory>>;

  constructor(
    aliases: Readonly<Record<string, GuideCategory>> = GuideCategoryVocabulary.#xSynthAliases,
  ) {
    this.#aliases = aliases;
  }

  resolve(category: GuideCategory): GuideCategory {
    if (category.slug === '') {
      return category;
    }
    return this.#aliases[category.slug] ?? category;
  }
}
