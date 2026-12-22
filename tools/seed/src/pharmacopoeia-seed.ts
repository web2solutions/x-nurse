import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';

export type PharmacopoeiaItem = {
  sourceId: string;
  namePt: string | null;
  nameEn: string | null;
  category: string;
  servingUnit: string | null;
  servingSizeGrams: number | null;
  nutrients: Record<string, number | null>;
  scientificName: string;
  identifier: string;
  source: string;
  slug: string;
};

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** Turns a sourced pharmacopoeia row into a published supplement draft. */
export default class PharmacopoeiaSeed {
  static load(payload: unknown): PharmacopoeiaItem[] {
    if (!Array.isArray(payload)) {
      throw new Error('the pharmacopoeia file is not a list');
    }
    return payload.map((row, index) => PharmacopoeiaSeed.#item(row, index));
  }

  static drafts(items: readonly PharmacopoeiaItem[]): CatalogSnapshotDraft[] {
    return items.map((item) => ({
      slug: item.slug,
      name: item.namePt ?? item.scientificName,
      type: 'supplement',
      categorySlug: 'su-pharmacopoeia',
      categoryNameEn: 'Pharmacopoeia',
      categoryNamePt: 'Farmacopeia',
      halfLife: null,
      primaryRoute: null,
      texts: {
        summary: {
          pt: PharmacopoeiaSeed.#summary(item, 'pt'),
          en: PharmacopoeiaSeed.#summary(item, 'en'),
        },
        description: {
          pt: PharmacopoeiaSeed.#summary(item, 'pt'),
          en: PharmacopoeiaSeed.#summary(item, 'en'),
        },
      },
      profile: {
        ...CatalogProfile.blank(),
        synonyms: [item.scientificName],
        externalId: item.identifier,
      },
    }));
  }

  static #summary(item: PharmacopoeiaItem, language: 'pt' | 'en'): string {
    const name = language === 'pt'
      ? (item.namePt ?? item.scientificName)
      : (item.nameEn ?? item.scientificName);
    if (language === 'pt') {
      return `${name} é ${item.scientificName}. O identificador gravado é ${item.identifier}.`;
    }
    return `${name} is ${item.scientificName}. The stored identifier is ${item.identifier}.`;
  }

  static #item(row: unknown, index: number): PharmacopoeiaItem {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`pharmacopoeia row ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const {
      slug, scientificName, identifier, source, sourceId,
    } = record;
    if (typeof slug !== 'string' || !slugPattern.test(slug)) {
      throw new Error(`pharmacopoeia row ${index} has no usable slug`);
    }
    if (typeof scientificName !== 'string' || scientificName.trim() === '') {
      throw new Error(`pharmacopoeia row ${index} has no scientific name`);
    }
    if (typeof identifier !== 'string' || identifier.trim() === '') {
      throw new Error(`pharmacopoeia row ${index} has no identifier`);
    }
    if (typeof source !== 'string' || source.trim() === '') {
      throw new Error(`pharmacopoeia row ${index} has no source`);
    }
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`pharmacopoeia row ${index} has no source id`);
    }
    return {
      sourceId,
      namePt: typeof record.namePt === 'string' ? record.namePt : null,
      nameEn: typeof record.nameEn === 'string' ? record.nameEn : null,
      category: typeof record.category === 'string' ? record.category : '',
      servingUnit: typeof record.servingUnit === 'string' ? record.servingUnit : null,
      servingSizeGrams: typeof record.servingSizeGrams === 'number' ? record.servingSizeGrams : null,
      nutrients: {},
      scientificName,
      identifier,
      source,
      slug,
    };
  }
}
