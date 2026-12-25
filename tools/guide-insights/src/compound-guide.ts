import { guideInsightsSchema } from '@x-nurse/contracts';
import {
  peptideGuideNumberKeys,
  peptideGuideStringKeys,
  peptideGuideTextKeys,
  type PeptideGuideScalar,
  type PeptideGuideText,
} from '@x-nurse/domain';
import CompoundSnapshot, { type CompoundRow } from '@x-nurse/seed/src/compound-snapshot.ts';
import publishedEffects from '../data/compound-side-effects.json' with { type: 'json' };
import type { ChemistryCache, ChemistryHit } from './chemistry.ts';
import { blockStrings, type NameGuard } from './name-guard.ts';
import normalizeInsights from './normalize.ts';
import {
  guideOverlay,
  type SourceCache,
  type StackRecord,
} from './source-facts.ts';

// Reviewed facts survive --fetch, which replaces the generated caches.
const sideEffectsBySlug = new Map(Object.entries(publishedEffects));
const positionMarker = /^\d+[a-zαβ′']*$/iu;
const hourUnit = /(?:hours?|hrs?)\b/iu;
const dayUnit = /(?:days?|(?<![a-z])d(?![a-z]))\b/iu;

const explicitGaps = [
  'syringe',
  'reconstitution',
  'protocolTiers',
  'insights.trials',
  'insights.pathway',
  'insights.effects',
  'insights.sideEffects',
];

export type CompoundGuideBuild = {
  guides: Record<string, unknown>[];
  insights: Record<string, Record<string, unknown>>;
  errors: string[];
};

/**
 * One clear number with one unit becomes hours (006/FR-004). A range, two routes,
 * or a missing unit stays text and does not become a figure.
 */
export function halfLifeHours(text: string | null): number | null {
  if (text === null || text.trim() === '') {
    return null;
  }
  const normalized = text.replace(/[–—]/gu, '-');
  const numbers = normalized.match(/\d+(?:\.\d+)?/gu);
  if (numbers === null || numbers.length !== 1) {
    return null;
  }
  const hours = hourUnit.test(normalized);
  const days = dayUnit.test(normalized);
  if (hours === days) {
    return null;
  }
  const value = Number(numbers[0]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const converted = days ? value * 24 : value;
  return converted <= 1_000_000 ? converted : null;
}

export type SnapshotType = 'steroid' | 'SARM' | 'supply' | 'peptide' | 'supplement';

/** The harm-control items of the separate snapshot: drugs, peptides, and supplements. */
export const harmControlTypes: readonly SnapshotType[] = ['supply', 'peptide', 'supplement'];

export function snapshotRows(payload: unknown, ...types: readonly SnapshotType[]): CompoundRow[] {
  if (!Array.isArray(payload)) {
    return [];
  }
  return payload.flatMap((item) => {
    if (typeof item !== 'object' || item === null || !('type' in item) || !(types as readonly unknown[]).includes(item.type)) {
      return [];
    }
    if (!('slug' in item) || typeof item.slug !== 'string' || !('name' in item)) {
      return [];
    }
    return [item as CompoundRow];
  });
}

class CompoundGuideBuilder {
  static one(
    row: CompoundRow,
    cache: ChemistryCache,
    guard: NameGuard | undefined,
    sources: SourceCache | undefined,
    stacks: readonly StackRecord[],
    catalog: ReadonlySet<string>,
  ): { guide: Record<string, unknown>; insights: Record<string, unknown> | undefined } | string {
    if (!(row.slug in cache)) {
      return `${row.slug}: chemistry cache has no entry`;
    }
    if (sources && !(row.slug in sources)) {
      return `${row.slug}: source cache has no entry`;
    }
    if (guard?.denied(row.name)) {
      return `${row.slug}: blocked name (constitution IX)`;
    }
    const chemistry = cache[row.slug] ?? null;
    const source = sources ? sources[row.slug] ?? null : undefined;
    const overlay = guideOverlay(row, chemistry, source, stacks, catalog);
    const effects = sideEffectsBySlug.get(row.slug);
    if (effects?.length) {
      overlay.dropGaps.push('insights.sideEffects');
    }
    const guide = CompoundGuideBuilder.record(row, chemistry, guard, overlay);
    const details = CompoundGuideBuilder.insightBlock(row, chemistry, overlay);
    const insights = effects?.length ? { ...details, sideEffects: effects } : details;
    const hit = guard
      ? [...blockStrings(guide, row.slug), ...blockStrings(insights, row.slug)]
        .find(([, text]) => guard.denied(text))
      : undefined;
    if (hit) {
      return `${hit[0]}: blocked name (constitution IX)`;
    }
    if (insights !== undefined) {
      const parsed = guideInsightsSchema.safeParse(insights);
      if (!parsed.success) {
        return `${row.slug}: insights do not match the contract`;
      }
    }
    return { guide, insights };
  }

  static record(
    row: CompoundRow,
    chemistry: ChemistryHit | null,
    guard: NameGuard | undefined,
    overlay: ReturnType<typeof guideOverlay>,
  ): Record<string, unknown> {
    const pt = CompoundSnapshot.described(row, 'pt');
    const en = CompoundSnapshot.described(row, 'en');
    const scalars = CompoundGuideBuilder.blankScalars();
    scalars.peptideClass = row.productClass;
    scalars.halfLife = row.halfLife;
    scalars.primaryRoute = row.primaryRoute;
    scalars.routeEn = en.route;
    scalars.routePt = pt.route;
    scalars.frequencyEn = en.frequency;
    scalars.frequencyPt = pt.frequency;
    scalars.guideSlug = row.slug;
    scalars.guideCategory = row.categoryNameEn;
    scalars.synonyms = CompoundGuideBuilder.publicSynonyms(row, chemistry, guard);
    if (chemistry) {
      scalars.chemicalFormula = chemistry.formula;
      scalars.molarMass = chemistry.molarMass;
      scalars.pubChemCid = chemistry.cid;
      scalars.casNumber = chemistry.cas;
      scalars.references = `PubChem CID ${chemistry.cid}`;
    }
    Object.assign(scalars, overlay.scalars);
    const texts = CompoundGuideBuilder.blankTexts();
    texts.summary = { en: en.summary, pt: pt.summary };
    texts.description = { en: en.description, pt: pt.description };
    const cycle = CompoundGuideBuilder.cycleSpan(row);
    if (cycle) {
      texts.cycleInfo = { en: cycle.en, pt: cycle.pt };
    }
    Object.assign(texts, overlay.texts);
    const gaps = explicitGaps.filter((gap) => !overlay.dropGaps.includes(gap));
    return {
      attach: row.type,
      slug: row.slug,
      name: row.name,
      published: true,
      category: {
        color: null,
        nameEn: row.categoryNameEn,
        namePt: row.categoryNamePt,
        slug: row.categorySlug,
      },
      scalars,
      texts,
      reconstitution: overlay.reconstitution,
      syringe: overlay.syringe,
      protocolTiers: null,
      blendComponents: null,
      gaps,
    };
  }

  static insightBlock(
    row: CompoundRow,
    chemistry: ChemistryHit | null,
    overlay: ReturnType<typeof guideOverlay>,
  ): Record<string, unknown> | undefined {
    const hours = halfLifeHours(row.halfLife);
    const cycle = CompoundGuideBuilder.cycleSpan(row);
    const pk = CompoundGuideBuilder.pkBlock(hours, chemistry);
    const plateau = overlay.insight.cycle;
    const plateauWeek = typeof plateau === 'object' && plateau !== null && 'plateauWeek' in plateau
      ? plateau.plateauWeek
      : undefined;
    const rest = Object.fromEntries(
      Object.entries(overlay.insight).filter(([key]) => key !== 'cycle'),
    );
    const block = {
      ...(pk ? { pk } : {}),
      ...(cycle || plateauWeek !== undefined ? {
        cycle: {
          ...(cycle ? { weeksMin: cycle.weeksMin, weeksMax: cycle.weeksMax } : {}),
          ...(plateauWeek !== undefined ? { plateauWeek } : {}),
        },
      } : {}),
      ...rest,
    };
    const normalized = normalizeInsights(block);
    if ((normalized === undefined || typeof normalized !== 'object' || Array.isArray(normalized))
      && overlay.trials.length === 0) {
      return undefined;
    }
    const insight: Record<string, unknown> = (
      normalized !== undefined && typeof normalized === 'object' && !Array.isArray(normalized)
        ? { ...normalized }
        : {}
    );
    if (overlay.trials.length > 0) {
      insight.trials = overlay.trials.map((trial) => ({
        name: trial.name,
        year: trial.year,
        ...(trial.n !== null ? { n: trial.n } : {}),
        ...(trial.weeks !== null ? { weeks: trial.weeks } : {}),
        population: trial.population,
        outcome: trial.outcome,
        arms: trial.arms,
        ref: trial.nct,
      }));
    }
    return insight;
  }

  static pkBlock(
    hours: number | null,
    chemistry: ChemistryHit | null,
  ): Record<string, unknown> | null {
    if (hours === null && chemistry === null) {
      return null;
    }
    const refs = [
      ...(chemistry ? [`PubChem CID ${chemistry.cid}`] : []),
      ...(hours !== null ? ['Meia-vida descrita no snapshot do catálogo'] : []),
    ];
    return {
      ...(hours !== null ? { halfLifeHours: hours } : {}),
      ...(chemistry ? { molarMass: chemistry.molarMass } : {}),
      ref: refs.join('. '),
    };
  }

  static cycleSpan(
    row: CompoundRow,
  ): { weeksMin: number; weeksMax: number; en: string; pt: string } | null {
    const weeksMin = CompoundGuideBuilder.weeks(row.cycleMinWeeks);
    const weeksMax = CompoundGuideBuilder.weeks(row.cycleMaxWeeks);
    if (weeksMin === null || weeksMax === null) {
      return null;
    }
    return {
      weeksMin,
      weeksMax,
      pt: `Intervalo de ciclo descrito na fonte: ${weeksMin} a ${weeksMax} semanas.`,
      en: `Cycle span described by the source: ${weeksMin} to ${weeksMax} weeks.`,
    };
  }

  static weeks(value: number | null): number | null {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 520) {
      return null;
    }
    return value;
  }

  static publicSynonyms(
    row: CompoundRow,
    chemistry: ChemistryHit | null,
    guard: NameGuard | undefined,
  ): string | null {
    const iupac = chemistry?.iupac ?? null;
    const extra = iupac !== null && iupac.length <= 180 ? [iupac] : [];
    const values = [...(row.synonyms ?? []), ...extra];
    const kept: string[] = [];
    values.forEach((value) => {
      const text = value.trim();
      const blocked = guard?.denied(text) === true;
      const duplicate = kept.some((item) => item.toLowerCase() === text.toLowerCase());
      if (text === '' || positionMarker.test(text) || blocked || duplicate) {
        return;
      }
      kept.push(text);
    });
    return kept.length > 0 ? kept.join(', ') : null;
  }

  static blankScalars(): Record<string, PeptideGuideScalar> {
    const scalars: Record<string, PeptideGuideScalar> = {};
    peptideGuideNumberKeys.forEach((key) => {
      scalars[key] = null;
    });
    peptideGuideStringKeys.forEach((key) => {
      scalars[key] = null;
    });
    return scalars;
  }

  static blankTexts(): Record<string, PeptideGuideText> {
    const texts: Record<string, PeptideGuideText> = {};
    peptideGuideTextKeys.forEach((key) => {
      texts[key] = { en: null, pt: null };
    });
    return texts;
  }
}

/**
 * Guide records and insight blocks for the steroids and SARMs already in the snapshot.
 * Public sentences are the snapshot's own sentences. Source notes are not copied.
 * Chemistry comes only from a committed PubChem hit.
 */
export default function buildCompoundGuides(
  rows: readonly CompoundRow[],
  cache: ChemistryCache,
  guard: NameGuard | undefined = undefined,
  sources: SourceCache | undefined = undefined,
  stacks: readonly StackRecord[] = [],
): CompoundGuideBuild {
  const guides: Record<string, unknown>[] = [];
  const insights: Record<string, Record<string, unknown>> = {};
  const errors: string[] = [];
  const catalog = new Set(rows.map((row) => row.slug));
  rows.forEach((row) => {
    const built = CompoundGuideBuilder.one(row, cache, guard, sources, stacks, catalog);
    if (typeof built === 'string') {
      errors.push(built);
      return;
    }
    guides.push(built.guide);
    if (built.insights) {
      insights[row.slug] = built.insights;
    }
  });
  return { guides, insights, errors };
}
