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

const noticePt = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';
const noticeEn = 'This is not a prescription, not a dose offer, and not a substitute for professional care.';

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

  /** SARMs and supplies from the separate seed (006/FR-024). Steroids stay in `load`. */
  static loadExtras(
    payload: unknown,
  ): { ready: CatalogSnapshotDraft[]; rejected: SnapshotRejection[] } {
    return CompoundSnapshot.#collect(
      payload,
      (type) => type === 'SARM' || type === 'supply',
      'the type is not a SARM or a supply',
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
    const kind = CompoundSnapshot.#kind(row.type, language);
    // The public header shows the first sentence. The notice has to be that sentence.
    const bits = [
      language === 'pt' ? noticePt : noticeEn,
      language === 'pt'
        ? `${row.name} é uma ficha de referência (${kind}).`
        : `${row.name} is a reference card (${kind}).`,
    ];
    const klass = row.productClass;
    if (klass) {
      bits.push(language === 'pt' ? `Classe descrita: ${klass}.` : `Described class: ${klass}.`);
    }
    if (row.halfLife) {
      bits.push(language === 'pt'
        ? `Meia-vida descrita: ${row.halfLife}.`
        : `Described half-life: ${row.halfLife}.`);
    }
    const route = CompoundSnapshot.#route(row.primaryRoute, language);
    if (route) {
      bits.push(language === 'pt' ? `Via descrita: ${route}.` : `Described route: ${route}.`);
    }
    const frequency = CompoundSnapshot.#frequency(row.doseFrequency, language);
    if (frequency) {
      bits.push(language === 'pt'
        ? `Frequência descrita: ${frequency}.`
        : `Described frequency: ${frequency}.`);
    }
    if (row.type === 'blend') {
      // The composition is a structured fact of the blend; the amounts stay in the link rows.
      const count = (row.components ?? []).length;
      bits.push(language === 'pt'
        ? `Composição descrita pela fonte: ${count} componentes.`
        : `Composition described by the source: ${count} components.`);
    }
    return bits.join(' ');
  }

  static #description(row: CompoundRow, language: 'pt' | 'en'): string {
    const lines = [CompoundSnapshot.#summary(row, language)];
    if (row.cycleMinWeeks !== null && row.cycleMaxWeeks !== null) {
      lines.push(language === 'pt'
        ? `Intervalo de ciclo descrito na fonte: ${row.cycleMinWeeks} a ${row.cycleMaxWeeks} semanas.`
        : `Cycle span described by the source: ${row.cycleMinWeeks} to ${row.cycleMaxWeeks} weeks.`);
    }
    const scores = [
      ['muscleGrowthScore', language === 'pt' ? 'crescimento' : 'growth'],
      ['fatLossScore', language === 'pt' ? 'perda de gordura' : 'fat loss'],
      ['strengthScore', language === 'pt' ? 'força' : 'strength'],
      ['enduranceScore', language === 'pt' ? 'resistência' : 'endurance'],
      ['recoveryScore', language === 'pt' ? 'recuperação' : 'recovery'],
      ['cognitionScore', language === 'pt' ? 'cognição' : 'cognition'],
    ] as const;
    const listed = scores.flatMap(([key, label]) => {
      const value = row[key];
      return value === null || value === undefined ? [] : [`${label} ${value}`];
    });
    if (listed.length > 0) {
      lines.push(language === 'pt'
        ? `Pontuações registradas na fonte, de 0 a 10. Não são grau de evidência nem de segurança: ${listed.join(', ')}.`
        : `Scores recorded by the source, from 0 to 10. They are not an evidence grade or a safety grade: ${listed.join(', ')}.`);
    }
    return lines.join(' ');
  }

  static #kind(type: string, language: 'pt' | 'en'): string {
    const labels: Record<string, [string, string]> = {
      steroid: ['esteroide', 'steroid'],
      SARM: ['SARM', 'SARM'],
      supply: ['insumo', 'supply'],
      blend: ['blend', 'Blend'],
    };
    const pair = labels[type] ?? ['suplemento', 'supplement'];
    return language === 'pt' ? pair[0] : pair[1];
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
