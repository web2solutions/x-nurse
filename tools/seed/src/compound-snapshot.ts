import { CatalogProfile, type CatalogSnapshotDraft, type ProductProfile } from '@x-nurse/application';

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
  static load(payload: unknown): { ready: CatalogSnapshotDraft[]; rejected: SnapshotRejection[] } {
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
  ): { ready: CatalogSnapshotDraft[]; rejected: SnapshotRejection[] } {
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
  ): { ready: CatalogSnapshotDraft[]; rejected: SnapshotRejection[] } {
    if (!Array.isArray(payload)) {
      return { ready: [], rejected: [{ name: '', reason: 'the compound snapshot is not a list' }] };
    }
    const ready: CatalogSnapshotDraft[] = [];
    const rejected: SnapshotRejection[] = [];
    payload.forEach((item) => {
      const parsed = CompoundSnapshot.#row(item, accept, typeReason);
      if (typeof parsed === 'string') {
        rejected.push({ name: CompoundSnapshot.#name(item), reason: parsed });
        return;
      }
      ready.push(CompoundSnapshot.#draft(parsed));
    });
    return { ready, rejected };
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
    return item as CompoundRow;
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
