import {
  PeptideGuide,
  PeptideMassFloor,
  type PeptideGuideDocument,
  type PeptideGuideFacts,
  type PeptideGuideScalar,
  type PeptideGuideText,
} from '@x-nurse/domain';

import type GuideCategoryVocabulary from './guide-category-vocabulary';
import type { GuideCategory } from './guide-category-vocabulary';
import type { Clock, IdSource } from './ports';
import type { NameGuard } from './program-importer';

/** The guide of a snapshot compound is attached to the product the snapshot already created. */
export type GuideAttach = 'steroid' | 'SARM' | 'supply' | 'peptide' | 'supplement';

/** One guide record from the change set the resolver wrote (XNU-135). */
export type GuideSeedRecord = {
  slug: string;
  name: string;
  published: boolean;
  category: GuideCategory;
  scalars: Record<string, PeptideGuideScalar>;
  texts: Record<string, PeptideGuideText>;
  reconstitution: Record<string, PeptideGuideScalar>[] | null;
  syringe: Record<string, PeptideGuideScalar> | null;
  protocolTiers: Record<string, PeptideGuideScalar>[] | null;
  blendComponents: { slug: string; name: string }[] | null;
  gaps: string[];
  insights?: Record<string, unknown>;
  /** When set, the import updates that product and does not insert a peptide. */
  attach?: GuideAttach;
  /** x-synth reference unit price, kept only when the imported record has one (022/FR-001). */
  referenceUnitPriceUsd?: number | null;
  secondReferenceUnitPriceUsd?: number | null;
};

export type GuideChangeSet = { guides: GuideSeedRecord[] };

export type GuideWrite = {
  slug: string;
  name: string;
  published: boolean;
  category: GuideSeedRecord['category'];
  document: PeptideGuideDocument;
  facts: PeptideGuideFacts;
  attach?: GuideAttach;
  referenceUnitPriceUsd: number | null;
  secondReferenceUnitPriceUsd: number | null;
};

export type GuideApplyStatus = 'applied' | 'kept' | 'refused';

export interface GuideSeedStore {
  apply(record: GuideWrite, at: Date, id: string): Promise<GuideApplyStatus>;
}

export type GuideRefusal = {
  slug: string;
  reason: string;
};

export type GuideImportResult = {
  status: 'applied' | 'denied';
  field: string | null;
  applied: number;
  kept: number;
  refused: number;
  refusals: GuideRefusal[];
};

const maxNameLength = 160;
const maxCategoryNameLength = 120;
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/u;

/**
 * Loads quoted guide records. A guarded name writes nothing. A record without a category,
 * or one that does not fit the catalog columns, is refused and the others still load.
 * Aliased category slugs resolve to the canonical x-synth row before any write.
 */
export default class GuideImporter {
  readonly #store: GuideSeedStore;

  readonly #guard: NameGuard;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #categories: GuideCategoryVocabulary;

  constructor(
    store: GuideSeedStore,
    guard: NameGuard,
    clock: Clock,
    ids: IdSource,
    categories: GuideCategoryVocabulary,
  ) {
    this.#store = store;
    this.#guard = guard;
    this.#clock = clock;
    this.#ids = ids;
    this.#categories = categories;
  }

  async execute(changeSet: GuideChangeSet): Promise<GuideImportResult> {
    const hit = this.#walk(changeSet.guides, 'guides');
    if (hit) {
      return {
        status: 'denied', field: hit, applied: 0, kept: 0, refused: 0, refusals: [],
      };
    }
    const at = this.#clock.now();
    const counts = { applied: 0, kept: 0, refused: 0 };
    const refusals: GuideRefusal[] = [];
    await changeSet.guides.reduce(async (previous, record) => {
      await previous;
      const resolved = this.#categories.resolve(record.category);
      const normalized = resolved === record.category ? record : { ...record, category: resolved };
      const chemistry = GuideImporter.#chemistryRefusal(normalized);
      if (chemistry) {
        counts.refused += 1;
        refusals.push(chemistry);
        return;
      }
      if (!GuideImporter.#fits(normalized)) {
        counts.refused += 1;
        return;
      }
      const projected = PeptideGuide.project(normalized);
      const gaps = normalized.category.slug === '' && !projected.document.gaps.includes('category')
        ? [...projected.document.gaps, 'category']
        : projected.document.gaps;
      const status = await this.#store.apply({
        slug: normalized.slug,
        name: normalized.name,
        published: normalized.published,
        category: normalized.category,
        document: { ...projected.document, gaps },
        facts: projected.facts,
        referenceUnitPriceUsd: GuideImporter.#price(normalized.referenceUnitPriceUsd),
        secondReferenceUnitPriceUsd: GuideImporter.#price(normalized.secondReferenceUnitPriceUsd),
        ...(normalized.attach ? { attach: normalized.attach } : {}),
      }, at, this.#ids.next());
      counts[status] += 1;
    }, Promise.resolve());
    return {
      status: 'applied', field: null, ...counts, refusals,
    };
  }

  static #chemistryRefusal(record: GuideSeedRecord): GuideRefusal | null {
    const sequence = record.scalars.aminoAcidSequence;
    const mass = record.scalars.molarMass;
    const reason = PeptideMassFloor.refusal(
      typeof sequence === 'string' ? sequence : null,
      typeof mass === 'number' ? mass : null,
    );
    return reason ? { slug: record.slug, reason } : null;
  }

  static #fits(record: GuideSeedRecord): boolean {
    if (!slugPattern.test(record.slug)) {
      return false;
    }
    if (record.name.trim() === '' || record.name.length > maxNameLength) {
      return false;
    }
    if (record.category.slug === '') {
      return true;
    }
    if (!slugPattern.test(record.category.slug)) {
      return false;
    }
    return record.category.nameEn.length <= maxCategoryNameLength
      && record.category.namePt.length <= maxCategoryNameLength
      && record.category.nameEn.trim() !== ''
      && record.category.namePt.trim() !== '';
  }

  static #price(value: number | null | undefined): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return null;
    }
    return value;
  }

  #walk(value: unknown, path: string): string | null {
    if (typeof value === 'string') {
      return this.#guard.denied(value) ? path : null;
    }
    if (Array.isArray(value)) {
      return value.reduce<string | null>((found, item, index) => (
        found ?? this.#walk(item, `${path}[${index}]`)
      ), null);
    }
    if (typeof value === 'object' && value !== null) {
      return Object.entries(value).reduce<string | null>((found, [key, item]) => (
        found ?? this.#walk(item, `${path}.${key}`)
      ), null);
    }
    return null;
  }
}
