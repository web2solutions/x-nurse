import {
  CatalogProfile, type CatalogContribution, type CatalogIdentityPairDraft,
  type CatalogSnapshotDraft, type ProductProfile,
} from '@x-nurse/application';
import { FieldConsistency } from '@x-nurse/domain';

/** One component a blend row names (006/FR-003 §8, decision 0019 item 12). */
export type CompoundComponent = {
  sourceId: string;
  amount: string;
};

/** One row of the committed compound snapshot (006/FR-022). */
export type CompoundRow = {
  externalId: string | null;
  slug: string;
  name: string;
  type: string;
  synonyms: string[];
  productClass: string | null;
  categorySlug: string;
  categoryNameEn: string;
  categoryNamePt: string;
  halfLife: string | null;
  primaryRoute: string | null;
  doseFrequency: string | null;
  cycleMinWeeks: number | null;
  cycleMaxWeeks: number | null;
  pctRequired: boolean;
  ancillaryRequired: boolean;
  weeklyDecayFactor: number | null;
  maxEfficacyWeeks: number | null;
  muscleGrowthScore: number | null;
  fatLossScore: number | null;
  strengthScore: number | null;
  enduranceScore: number | null;
  recoveryScore: number | null;
  cognitionScore: number | null;
  leanMassGainPerWeekMaleLb: number | null;
  leanMassGainPerWeekFemaleLb: number | null;
  fatLossPerWeekMaleLb: number | null;
  fatLossPerWeekFemaleLb: number | null;
  sourceNotes: string | null;
  /** Components of a blend row; absent for every other type. */
  components?: CompoundComponent[];
  sourceKey?: string;
  contributions?: CatalogContribution[];
  identityPairs?: CatalogIdentityPairDraft[];
};

export type SnapshotRejection = { name: string; reason: string };

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const frequencyPt: Record<string, string> = {
  'once-daily': 'uma vez ao dia',
  'twice-daily': 'duas vezes ao dia',
  'three-times-daily': 'três vezes ao dia',
  'twice-weekly': 'duas vezes por semana',
  'three-times-weekly': 'três vezes por semana',
  weekly: 'uma vez por semana',
  'as-needed': 'quando necessário',
  custom: 'sem frequência padrão descrita',
};

const frequencyEn: Record<string, string> = {
  'once-daily': 'once a day',
  'twice-daily': 'twice a day',
  'three-times-daily': 'three times a day',
  'twice-weekly': 'twice a week',
  'three-times-weekly': 'three times a week',
  weekly: 'once a week',
  'as-needed': 'as needed',
  custom: 'no standard frequency is described',
};

const routePt: Record<string, string> = {
  Oral: 'oral',
  IM: 'intramuscular',
  SubQ: 'subcutânea',
  Sublingual: 'sublingual',
};

const routeEn: Record<string, string> = {
  Oral: 'oral',
  IM: 'intramuscular',
  SubQ: 'subcutaneous',
  Sublingual: 'sublingual',
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

// A comma split of a chemical name leaves position markers ("4'", "3′", "2α").
// Those are not names a reader can search for.
const positionMarker = /^\d+[a-zαβ′']*$/iu;

/**
 * Turns a compound snapshot into catalog drafts. Public text is written here from the
 * structured fields. Source prose is stored on the profile and is not copied into the text.
 */
export default class CompoundSnapshot {
  static load(payload: unknown): {
    ready: CatalogSnapshotDraft[];
    rejected: SnapshotRejection[];
    pairs: CatalogIdentityPairDraft[];
  } {
    return CompoundSnapshot.#collect(
      payload,
      (type) => type === 'steroid' || type === 'supplement' || type === 'blend',
      'the type is not a steroid, a supplement, or a blend',
    );
  }

  /**
   * SARMs, supplies, and the peptides and supplements of harm control from the separate seed
   * (006/FR-024, 023/FR-007). Steroids stay in `load`.
   */
  static loadExtras(
    payload: unknown,
  ): {
      ready: CatalogSnapshotDraft[];
      rejected: SnapshotRejection[];
      pairs: CatalogIdentityPairDraft[];
    } {
    return CompoundSnapshot.#collect(
      payload,
      (type) => ['SARM', 'supply', 'peptide', 'supplement'].includes(type),
      'the type is not a SARM, a supply, a peptide, or a supplement',
    );
  }

  static #collect(
    payload: unknown,
    accept: (type: string) => boolean,
    typeReason: string,
  ): {
      ready: CatalogSnapshotDraft[];
      rejected: SnapshotRejection[];
      pairs: CatalogIdentityPairDraft[];
    } {
    if (!Array.isArray(payload)) {
      return {
        ready: [],
        rejected: [{ name: '', reason: 'the compound snapshot is not a list' }],
        pairs: [],
      };
    }
    const ready: CatalogSnapshotDraft[] = [];
    const rejected: SnapshotRejection[] = [];
    const pairs: CatalogIdentityPairDraft[] = [];
    payload.forEach((item) => {
      const parsed = CompoundSnapshot.#row(item, accept, typeReason);
      if (typeof parsed === 'string') {
        rejected.push({ name: CompoundSnapshot.#name(item), reason: parsed });
        return;
      }
      ready.push(CompoundSnapshot.#draft(parsed));
      pairs.push(...(parsed.identityPairs ?? []));
    });
    return { ready, rejected, pairs };
  }

  static #name(item: unknown): string {
    return isRecord(item) && typeof item.name === 'string' ? item.name : '';
  }

  static #row(
    item: unknown,
    accept: (type: string) => boolean,
    typeReason: string,
  ): CompoundRow | string {
    if (!isRecord(item)) {
      return 'the record is not an object';
    }
    const { slug, name, type } = item;
    if (typeof name !== 'string' || name.trim() === '') {
      return 'the name is missing';
    }
    if (typeof type !== 'string' || !accept(type)) {
      return typeReason;
    }
    if (typeof slug !== 'string' || !slugPattern.test(slug) || slug.length > 120) {
      return 'the slug is not usable';
    }
    const { categorySlug } = item;
    if (typeof categorySlug !== 'string' || !slugPattern.test(categorySlug)) {
      return 'the category slug is not usable';
    }
    if (type === 'blend') {
      const { components } = item;
      if (!Array.isArray(components) || components.length === 0) {
        return 'the blend names no component';
      }
      const broken = components.some((component) => (
        !isRecord(component)
        || typeof component.sourceId !== 'string'
        || component.sourceId.trim() === ''
        || typeof component.amount !== 'string'
        || component.amount.trim() === ''
      ));
      if (broken) {
        return 'a blend component misses the source id or the amount';
      }
    }
    const extras = CompoundSnapshot.#provenance(item);
    if (typeof extras === 'string') {
      return extras;
    }
    return { ...(item as CompoundRow), ...extras };
  }

  static #provenance(item: Record<string, unknown>): {
    sourceKey?: string;
    contributions?: CatalogContribution[];
    identityPairs?: CatalogIdentityPairDraft[];
  } | string {
    const extras: {
      sourceKey?: string;
      contributions?: CatalogContribution[];
      identityPairs?: CatalogIdentityPairDraft[];
    } = {};
    if (item.sourceKey !== undefined) {
      if (typeof item.sourceKey !== 'string' || !FieldConsistency.opaqueSourceKey(item.sourceKey)) {
        return 'the source key is not opaque';
      }
      if (item.sourceKey === 'imported-guide') {
        return 'the source key is reserved';
      }
      extras.sourceKey = item.sourceKey;
    }
    if (item.contributions !== undefined) {
      const contributions = CompoundSnapshot.#contributions(
        item.contributions,
        extras.sourceKey ?? 'imported-snapshot',
      );
      if (typeof contributions === 'string') {
        return contributions;
      }
      extras.contributions = contributions;
    }
    if (item.identityPairs !== undefined) {
      const pairs = CompoundSnapshot.#pairs(item.identityPairs);
      if (typeof pairs === 'string') {
        return pairs;
      }
      extras.identityPairs = pairs;
    }
    return extras;
  }

  static #contributions(value: unknown, baseKey: string): CatalogContribution[] | string {
    if (!Array.isArray(value)) {
      return 'the contributions are not a list';
    }
    const rows: CatalogContribution[] = [];
    const seen = new Set<string>();
    const broken = value.some((entry) => {
      if (!isRecord(entry)) {
        return true;
      }
      const {
        field, value: text, class: kind, sourceKey,
      } = entry;
      if (
        typeof field !== 'string' || !FieldConsistency.importedField(field.trim())
        || typeof text !== 'string' || text.trim() === ''
        || typeof kind !== 'string' || !FieldConsistency.sourceClass(kind.trim())
        || typeof sourceKey !== 'string' || !FieldConsistency.opaqueSourceKey(sourceKey)
      ) {
        return true;
      }
      if (
        sourceKey === baseKey
        || sourceKey === 'imported-snapshot'
        || sourceKey === 'imported-guide'
      ) {
        return true;
      }
      const pair = `${field.trim()}\0${sourceKey}`;
      if (seen.has(pair)) {
        return true;
      }
      seen.add(pair);
      const contribution = {
        field: field.trim(),
        value: text.trim(),
        class: kind.trim(),
        sourceKey,
        citationCid: CompoundSnapshot.#citationText(entry.citationCid),
        citationTitle: typeof entry.citationTitle === 'string' ? entry.citationTitle : null,
        citationJournal: typeof entry.citationJournal === 'string' ? entry.citationJournal : null,
        citationYear: typeof entry.citationYear === 'number' ? entry.citationYear : null,
        citationPublicId: CompoundSnapshot.#citationText(entry.citationPublicId),
      };
      if (
        !FieldConsistency.citationsComplete(contribution)
        || !FieldConsistency.citationsAllowed(contribution)
      ) {
        return true;
      }
      rows.push(contribution);
      return false;
    });
    return broken ? 'a contribution is incomplete or names a host' : rows;
  }

  static #pairs(value: unknown): CatalogIdentityPairDraft[] | string {
    if (!Array.isArray(value)) {
      return 'the identity pairs are not a list';
    }
    const rows: CatalogIdentityPairDraft[] = [];
    const broken = value.some((entry) => {
      if (!isRecord(entry)) {
        return true;
      }
      const { leftSlug, rightSlug, reason } = entry;
      if (
        typeof leftSlug !== 'string' || !slugPattern.test(leftSlug)
        || typeof rightSlug !== 'string' || !slugPattern.test(rightSlug)
        || leftSlug === rightSlug
        || typeof reason !== 'string' || reason.trim() === ''
      ) {
        return true;
      }
      rows.push({ leftSlug, rightSlug, reason: reason.trim() });
      return false;
    });
    return broken ? 'an identity pair is incomplete' : rows;
  }

  static #draft(row: CompoundRow): CatalogSnapshotDraft {
    const profile = CompoundSnapshot.#profile(row);
    return {
      slug: row.slug,
      name: row.name,
      type: row.type as CatalogSnapshotDraft['type'],
      categorySlug: row.categorySlug,
      categoryNameEn: row.categoryNameEn,
      categoryNamePt: row.categoryNamePt,
      halfLife: row.halfLife ?? null,
      primaryRoute: row.primaryRoute ?? null,
      texts: {
        summary: {
          pt: CompoundSnapshot.#summary(row, 'pt'),
          en: CompoundSnapshot.#summary(row, 'en'),
        },
        description: {
          pt: CompoundSnapshot.#description(row, 'pt'),
          en: CompoundSnapshot.#description(row, 'en'),
        },
      },
      profile,
      ...(row.type === 'blend'
        ? {
          components: (row.components ?? []).map((component) => ({
            sourceId: component.sourceId.trim(),
            amount: component.amount.trim(),
          })),
        }
        : {}),
      ...(row.sourceKey ? { sourceKey: row.sourceKey } : {}),
      ...(row.contributions ? { contributions: row.contributions } : {}),
    };
  }

  static #profile(row: CompoundRow): ProductProfile {
    const number = (value: number | null | undefined): number | null => (
      typeof value === 'number' ? value : null
    );
    return {
      ...CatalogProfile.blank(),
      synonyms: CompoundSnapshot.#synonyms(row.synonyms),
      productClass: row.productClass ?? null,
      externalId: row.externalId ?? null,
      doseFrequency: row.doseFrequency ?? null,
      cycleMinWeeks: number(row.cycleMinWeeks),
      cycleMaxWeeks: number(row.cycleMaxWeeks),
      pctRequired: row.pctRequired === true,
      ancillaryRequired: row.ancillaryRequired === true,
      weeklyDecayFactor: number(row.weeklyDecayFactor),
      maxEfficacyWeeks: number(row.maxEfficacyWeeks),
      muscleGrowthScore: number(row.muscleGrowthScore),
      fatLossScore: number(row.fatLossScore),
      strengthScore: number(row.strengthScore),
      enduranceScore: number(row.enduranceScore),
      recoveryScore: number(row.recoveryScore),
      cognitionScore: number(row.cognitionScore),
      leanMassGainPerWeekMaleLb: number(row.leanMassGainPerWeekMaleLb),
      leanMassGainPerWeekFemaleLb: number(row.leanMassGainPerWeekFemaleLb),
      fatLossPerWeekMaleLb: number(row.fatLossPerWeekMaleLb),
      fatLossPerWeekFemaleLb: number(row.fatLossPerWeekFemaleLb),
      sourceNotes: row.sourceNotes ?? null,
    };
  }

  static #citationText(value: unknown): string | null {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
    if (typeof value === 'bigint') {
      return String(value);
    }
    return null;
  }

  static #synonyms(values: unknown): string[] {
    if (!Array.isArray(values)) {
      return [];
    }
    return values.filter((value): value is string => (
      typeof value === 'string'
      && value.trim() !== ''
      && !positionMarker.test(value.trim())
    ));
  }

  static #summary(row: CompoundRow, language: 'pt' | 'en'): string {
    const classLabel = language === 'pt' ? 'Classe descrita' : 'Described class';
    const named = row.productClass
      ? `${row.name}. ${classLabel}: ${row.productClass}.`
      : `${row.name}.`;
    const bits = [named];
    if (row.type === 'blend') {
      const count = (row.components ?? []).length;
      bits.push(language === 'pt'
        ? `Composição descrita pela fonte: ${count} componentes.`
        : `Composition described by the source: ${count} components.`);
    }
    return bits.join(' ');
  }

  static #description(row: CompoundRow, language: 'pt' | 'en'): string {
    return CompoundSnapshot.#summary(row, language);
  }

  /** The same sentences the catalog snapshot publishes, for the guide texts. */
  static described(
    row: CompoundRow,
    language: 'pt' | 'en',
  ): { summary: string; description: string; route: string | null; frequency: string | null } {
    return {
      summary: CompoundSnapshot.#summary(row, language),
      description: CompoundSnapshot.#description(row, language),
      route: CompoundSnapshot.#route(row.primaryRoute, language),
      frequency: CompoundSnapshot.#frequency(row.doseFrequency, language),
    };
  }

  static #route(route: string | null, language: 'pt' | 'en'): string | null {
    if (!route) {
      return null;
    }
    const table = language === 'pt' ? routePt : routeEn;
    return table[route] ?? route;
  }

  static #frequency(frequency: string | null, language: 'pt' | 'en'): string | null {
    if (!frequency) {
      return null;
    }
    const table = language === 'pt' ? frequencyPt : frequencyEn;
    return table[frequency] ?? frequency;
  }
}
