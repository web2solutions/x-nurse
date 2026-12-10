import { z } from 'zod';
import {
  CycleEstimate,
  type CycleEnd,
  type CycleEstimateValue,
} from '@x-nurse/domain';

/*
 * Turns one raw x-synth record into an import candidate that keeps only the
 * catalog model of spec 006 §8 (FR-004, FR-005) and nothing the product rules
 * forbid: variant identity, stock, markups, cost bands, the raw cycle-cost
 * text, memos, text history, source maps, and source address lists never
 * become candidate fields. They are not even declared in the input schema, so
 * Zod strips them before mapping; AC-005.1 plants them and proves the absence.
 *
 * The record type comes from the source table, not from the record (FR-006,
 * AC-006.1); provenance is stamped on every candidate (FR-007). The computed
 * cycle estimate reuses the domain arithmetic of decision 0007 through
 * CycleEstimate, one row per protocol level that can be computed (FR-005),
 * labeled an estimate and free of any variant code.
 *
 * Warning and rejection reasons name fields only and never quote source text:
 * the deny list guard (FR-009) runs after mapping, so no reason may smuggle
 * source content into the report.
 */

export type ProductSourceTable = 'product-catalog' | 'supplement-table';

export type ImportedProductType = 'peptide' | 'supplement';

export const productGuideTextKinds = [
  'description',
  'summary',
  'mechanism',
  'usageOverview',
  'usageProtocol',
  'dosingByObjective',
  'dosingProtocol',
  'titrationProtocol',
  'cycle',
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
  'questionsAndAnswers',
  'reconstitutionSteps',
  'requiredMaterials',
  'drugInteractions',
  'foodTiming',
  'consensus',
  'evidenceNote',
] as const;

export type ProductGuideTextKind = (typeof productGuideTextKinds)[number];

export type LocalizedText = {
  readonly en?: string | undefined;
  readonly pt?: string | undefined;
};

export type ProductGuideTexts = {
  readonly [K in ProductGuideTextKind]?: LocalizedText | undefined;
};

export type ReconstitutionRow = {
  readonly vialMass: string;
  readonly diluentVolume: string;
  readonly concentration: string;
};

export type ProtocolTierRow = {
  readonly name: string;
  readonly dose: string | null;
  readonly frequency: string | null;
  readonly duration: string | null;
  readonly route: string | null;
  readonly source: string | null;
  readonly sourceType: string | null;
};

export type ReferenceRow = {
  readonly authors: string | null;
  readonly title: string;
  readonly outlet: string | null;
  readonly year: number | null;
  readonly publicId: string | null;
};

export type ImportedCycleEnd = {
  readonly amountMg: string;
  readonly vials: number;
  readonly unitPriceUsd: string;
  readonly totalUsd: string;
  readonly priceUsed: 'primary' | 'second';
};

export type ImportedCycleEstimateRow = {
  readonly level: string;
  readonly label: 'estimate';
  readonly notice: 'not-an-offer-or-member-dose';
  readonly dose: string;
  readonly frequency: string;
  readonly daySpanDays: { readonly low: number; readonly high: number };
  readonly vialSize: string;
  readonly low: ImportedCycleEnd;
  readonly high: ImportedCycleEnd;
};

export type MixedShelfLifeBasis =
  | 'tested'
  | 'label'
  | 'sheet'
  | 'estimate'
  | 'premixed'
  | 'none'
  | 'owner';

export type ProductImportCandidate = {
  readonly slug: string;
  readonly name: string;
  readonly type: ImportedProductType;
  readonly categorySlug: string;
  readonly lifecycle: 'draft' | 'published';
  readonly formerSlugs: readonly string[];
  readonly synonyms: readonly string[];
  readonly chemicalFormula: string | null;
  readonly molarMass: string | null;
  readonly casNumber: string | null;
  readonly aminoAcidSequence: string | null;
  readonly publicChemistryIdentifiers: Readonly<Record<string, string>>;
  readonly moleculeStructure: string | null;
  readonly moleculeStructureFormat: string | null;
  readonly productClass: string | null;
  readonly guideCategorySlug: string | null;
  readonly regulatoryStatus: string | null;
  readonly evidenceGrade: 'A' | 'B' | 'C' | 'D' | null;
  readonly safetyGrade: 'A' | 'B' | 'C' | 'D' | null;
  readonly difficulty: string | null;
  readonly primaryRoute: string | null;
  readonly halfLifeText: string | null;
  readonly halfLifeHours: number | null;
  readonly shelfLifeSealedText: string | null;
  readonly shelfLifeSealedDays: number | null;
  readonly shelfLifeReconstitutedText: string | null;
  readonly shelfLifeReconstitutedDays: number | null;
  readonly mixedShelfLifeMinDays: number | null;
  readonly mixedShelfLifeMaxDays: number | null;
  readonly mixedShelfLifeBasis: MixedShelfLifeBasis | null;
  readonly mixedShelfLifeExplanation: string | null;
  readonly vialSize: string | null;
  readonly commonDose: string | null;
  readonly doseCeiling: string | null;
  readonly frequency: string | null;
  readonly routes: readonly string[];
  readonly concentration: string | null;
  readonly storageTemperature: string | null;
  readonly syringeExample: string | null;
  readonly reviewedOn: string | null;
  readonly reconstitutionTable: readonly ReconstitutionRow[];
  readonly protocolTiers: readonly ProtocolTierRow[];
  readonly literatureReferences: readonly ReferenceRow[];
  readonly cycleEstimates: readonly ImportedCycleEstimateRow[];
  readonly texts: ProductGuideTexts;
  readonly contentOrigin: 'x-synth';
  readonly importedAt: Date;
};

export type ProductMapWarning = { readonly field: string; readonly reason: string };

export type ProductMapResult =
  | { readonly ok: true; candidate: ProductImportCandidate; warnings: ProductMapWarning[] }
  | { readonly ok: false; field: string; reason: string };

const languageTextsSchema = z.object({
  en: z.string().optional(),
  pt: z.string().optional(),
});

const textsSchema = z.object({
  description: languageTextsSchema.optional(),
  summary: languageTextsSchema.optional(),
  mechanism: languageTextsSchema.optional(),
  usageOverview: languageTextsSchema.optional(),
  usageProtocol: languageTextsSchema.optional(),
  dosingByObjective: languageTextsSchema.optional(),
  dosingProtocol: languageTextsSchema.optional(),
  titrationProtocol: languageTextsSchema.optional(),
  cycle: languageTextsSchema.optional(),
  benefits: languageTextsSchema.optional(),
  risks: languageTextsSchema.optional(),
  contraindications: languageTextsSchema.optional(),
  timeline: languageTextsSchema.optional(),
  expectationTimeline: languageTextsSchema.optional(),
  applicationTechnique: languageTextsSchema.optional(),
  administrationSteps: languageTextsSchema.optional(),
  storageInstructions: languageTextsSchema.optional(),
  importantNotes: languageTextsSchema.optional(),
  combinations: languageTextsSchema.optional(),
  stacks: languageTextsSchema.optional(),
  questionsAndAnswers: languageTextsSchema.optional(),
  reconstitutionSteps: languageTextsSchema.optional(),
  requiredMaterials: languageTextsSchema.optional(),
  drugInteractions: languageTextsSchema.optional(),
  foodTiming: languageTextsSchema.optional(),
  consensus: languageTextsSchema.optional(),
  evidenceNote: languageTextsSchema.optional(),
});

const reconstitutionRowSchema = z.object({
  vialMass: z.string(),
  diluentVolume: z.string(),
  concentration: z.string(),
});

const protocolTierSchema = z.object({
  name: z.string(),
  dose: z.string().nullable().optional(),
  frequency: z.string().nullable().optional(),
  duration: z.string().nullable().optional(),
  route: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  sourceType: z.string().nullable().optional(),
});

const referenceSchema = z.object({
  authors: z.string().nullable().optional(),
  title: z.string(),
  outlet: z.string().nullable().optional(),
  year: z.number().int().nullable().optional(),
  publicId: z.string().nullable().optional(),
});

const gradeSchema = z.enum(['A', 'B', 'C', 'D']);

/*
 * The expected shape of one x-synth catalog record (FR-003, T-007 pins it
 * against recorded responses). Variant, stock, price-band, memo, and
 * source-map fields are deliberately absent: Zod strips unknown keys, so
 * excluded data has no path into the candidate.
 */
const rawProductSchema = z.object({
  slug: z.string(),
  name: z.string(),
  published: z.boolean(),
  categorySlug: z.string(),
  formerSlugs: z.array(z.string()).optional(),
  synonyms: z.array(z.string()).optional(),
  chemicalFormula: z.string().nullable().optional(),
  molarMass: z.string().nullable().optional(),
  casNumber: z.string().nullable().optional(),
  aminoAcidSequence: z.string().nullable().optional(),
  publicChemistryIdentifiers: z.record(z.string(), z.string()).optional(),
  moleculeStructure: z.string().nullable().optional(),
  moleculeStructureFormat: z.string().nullable().optional(),
  productClass: z.string().nullable().optional(),
  guideCategorySlug: z.string().nullable().optional(),
  regulatoryStatus: z.string().nullable().optional(),
  evidenceGrade: gradeSchema.nullable().optional(),
  safetyGrade: gradeSchema.nullable().optional(),
  difficulty: z.string().nullable().optional(),
  primaryRoute: z.string().nullable().optional(),
  halfLife: z.string().nullable().optional(),
  shelfLifeSealed: z.string().nullable().optional(),
  shelfLifeReconstituted: z.string().nullable().optional(),
  mixedShelfLifeMinDays: z.number().nullable().optional(),
  mixedShelfLifeMaxDays: z.number().nullable().optional(),
  mixedShelfLifeBasis: z.enum(['tested', 'label', 'sheet', 'estimate', 'premixed', 'none', 'owner']).nullable().optional(),
  mixedShelfLifeExplanation: z.string().nullable().optional(),
  vialSize: z.string().nullable().optional(),
  commonDose: z.string().nullable().optional(),
  doseCeiling: z.string().nullable().optional(),
  frequency: z.string().nullable().optional(),
  routes: z.array(z.string()).optional(),
  concentration: z.string().nullable().optional(),
  storageTemperature: z.string().nullable().optional(),
  syringeExample: z.string().nullable().optional(),
  reviewedOn: z.string().nullable().optional(),
  reconstitutionTable: z.array(reconstitutionRowSchema).optional(),
  protocolTiers: z.array(protocolTierSchema).optional(),
  literatureReferences: z.array(referenceSchema).optional(),
  referenceUnitPriceUsd: z.number().nonnegative().nullable().optional(),
  secondReferenceUnitPriceUsd: z.number().nonnegative().nullable().optional(),
  texts: textsSchema.optional(),
});

type RawProductRecord = z.infer<typeof rawProductSchema>;

export type ProductMapperClock = { readonly now: () => Date };

const WEEK_DAYS = 7;
const MONTH_DAYS = 30;

/* A duration holds one or two whole numbers with a day, week, or month unit.
 * Kept in step with the domain duration parser of CycleEstimate, which does
 * not expose the parsed span; T-007 contract tests pin both to the source. */
function daySpan(text: string | null | undefined): { low: number; high: number } | null {
  if (text === null || text === undefined || text.trim() === '') {
    return null;
  }
  const match = /^(\d+)(?:\s*-\s*(\d+))?\s+(day|days|dia|dias|week|weeks|semana|semanas|month|months|mes|mês|meses)$/iu
    .exec(text.trim());
  if (!match?.[1]) {
    return null;
  }
  const unit = match[3]?.toLowerCase() ?? '';
  let factor = 1;
  if (unit.startsWith('w') || unit.startsWith('s')) {
    factor = WEEK_DAYS;
  } else if (unit.startsWith('m')) {
    factor = MONTH_DAYS;
  }
  const low = Number(match[1]) * factor;
  const high = (match[2] ? Number(match[2]) : Number(match[1])) * factor;
  return { low: Math.min(low, high), high: Math.max(low, high) };
}

/* FR-004: a shelf life or half-life fills its number only when the text holds
 * one clear number with the matching unit; anything else stays empty and the
 * report lists the field (AC-004.2). */
function quantityFrom(
  text: string | null | undefined,
  pattern: RegExp,
): number | null {
  if (text === null || text === undefined || text.trim() === '') {
    return null;
  }
  const match = pattern.exec(text.trim());
  if (!match?.[1]) {
    return null;
  }
  return Number(match[1]);
}

const DAYS_PATTERN = /^(\d+(?:\.\d+)?)\s+(days?|dias?)\.?$/iu;
const HOURS_PATTERN = /^(\d+(?:\.\d+)?)\s+(hours?|hrs?|horas?)\.?$/iu;

function firstIssueField(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue === undefined || issue.path.length === 0 ? 'record' : issue.path.join('.');
}

export default class ProductMapper {
  readonly #clock: ProductMapperClock;

  constructor(clock: ProductMapperClock) {
    this.#clock = clock;
  }

  map(record: unknown, sourceTable: ProductSourceTable): ProductMapResult {
    const parsed = rawProductSchema.safeParse(record);
    if (!parsed.success) {
      return { ok: false, field: firstIssueField(parsed.error), reason: parsed.error.issues[0]?.message ?? 'invalid record' };
    }
    return this.#candidate(parsed.data, sourceTable);
  }

  #candidate(record: RawProductRecord, sourceTable: ProductSourceTable): ProductMapResult {
    const warnings: ProductMapWarning[] = [];
    const texts = record.texts ?? {};
    const missing = ProductMapper.#missingTexts(texts);
    missing.forEach((name) => {
      warnings.push({ field: name, reason: 'text missing in a language; the product is imported as a draft' });
    });

    const halfLifeHours = quantityFrom(record.halfLife, HOURS_PATTERN);
    if ((record.halfLife ?? '').trim() !== '' && halfLifeHours === null) {
      warnings.push({ field: 'halfLifeHours', reason: 'the half-life text holds no single number with an hour unit' });
    }
    const shelfLifeSealedDays = quantityFrom(record.shelfLifeSealed, DAYS_PATTERN);
    if ((record.shelfLifeSealed ?? '').trim() !== '' && shelfLifeSealedDays === null) {
      warnings.push({ field: 'shelfLifeSealedDays', reason: 'the sealed shelf life text holds no single number with a day unit' });
    }
    const shelfLifeReconstitutedDays = quantityFrom(record.shelfLifeReconstituted, DAYS_PATTERN);
    if ((record.shelfLifeReconstituted ?? '').trim() !== '' && shelfLifeReconstitutedDays === null) {
      warnings.push({ field: 'shelfLifeReconstitutedDays', reason: 'the reconstituted shelf life text holds no single number with a day unit' });
    }

    const type: ImportedProductType = sourceTable === 'product-catalog' ? 'peptide' : 'supplement';
    const lifecycle = record.published && missing.length === 0 ? 'published' : 'draft';

    return {
      ok: true,
      warnings,
      candidate: {
        slug: record.slug,
        name: record.name,
        type,
        categorySlug: record.categorySlug,
        lifecycle,
        formerSlugs: record.formerSlugs ?? [],
        synonyms: record.synonyms ?? [],
        chemicalFormula: record.chemicalFormula ?? null,
        molarMass: record.molarMass ?? null,
        casNumber: record.casNumber ?? null,
        aminoAcidSequence: record.aminoAcidSequence ?? null,
        publicChemistryIdentifiers: record.publicChemistryIdentifiers ?? {},
        moleculeStructure: record.moleculeStructure ?? null,
        moleculeStructureFormat: record.moleculeStructureFormat ?? null,
        productClass: record.productClass ?? null,
        guideCategorySlug: record.guideCategorySlug ?? null,
        regulatoryStatus: record.regulatoryStatus ?? null,
        evidenceGrade: record.evidenceGrade ?? null,
        safetyGrade: record.safetyGrade ?? null,
        difficulty: record.difficulty ?? null,
        primaryRoute: record.primaryRoute ?? null,
        halfLifeText: record.halfLife ?? null,
        halfLifeHours,
        shelfLifeSealedText: record.shelfLifeSealed ?? null,
        shelfLifeSealedDays,
        shelfLifeReconstitutedText: record.shelfLifeReconstituted ?? null,
        shelfLifeReconstitutedDays,
        mixedShelfLifeMinDays: record.mixedShelfLifeMinDays ?? null,
        mixedShelfLifeMaxDays: record.mixedShelfLifeMaxDays ?? null,
        mixedShelfLifeBasis: record.mixedShelfLifeBasis ?? null,
        mixedShelfLifeExplanation: record.mixedShelfLifeExplanation ?? null,
        vialSize: record.vialSize ?? null,
        commonDose: record.commonDose ?? null,
        doseCeiling: record.doseCeiling ?? null,
        frequency: record.frequency ?? null,
        routes: record.routes ?? [],
        concentration: record.concentration ?? null,
        storageTemperature: record.storageTemperature ?? null,
        syringeExample: record.syringeExample ?? null,
        reviewedOn: record.reviewedOn ?? null,
        reconstitutionTable: record.reconstitutionTable ?? [],
        protocolTiers: (record.protocolTiers ?? []).map((tier) => ({
          name: tier.name,
          dose: tier.dose ?? null,
          frequency: tier.frequency ?? null,
          duration: tier.duration ?? null,
          route: tier.route ?? null,
          source: tier.source ?? null,
          sourceType: tier.sourceType ?? null,
        })),
        literatureReferences: (record.literatureReferences ?? []).map((reference) => ({
          authors: reference.authors ?? null,
          title: reference.title,
          outlet: reference.outlet ?? null,
          year: reference.year ?? null,
          publicId: reference.publicId ?? null,
        })),
        cycleEstimates: ProductMapper.#cycleEstimates(record),
        texts,
        contentOrigin: 'x-synth',
        importedAt: this.#clock.now(),
      },
    };
  }

  /*
   * 005/FR-023: the summary exists in both languages, and any other text
   * written in one language is also written in the other. Names come back as
   * `kind.language`; an absent kind is fine unless it is the summary.
   */
  static #missingTexts(texts: ProductGuideTexts): string[] {
    return productGuideTextKinds.flatMap((kind) => {
      const written = (['en', 'pt'] as const).filter(
        (language) => (texts[kind]?.[language] ?? '').trim() !== '',
      );
      if (written.length === 0) {
        return kind === 'summary' ? [`${kind}.en`, `${kind}.pt`] : [];
      }
      return (['en', 'pt'] as const)
        .filter((language) => !written.includes(language))
        .map((language) => `${kind}.${language}`);
    });
  }

  /*
   * One estimate row per protocol level that can be computed (FR-005), with
   * the domain arithmetic of decision 0007. Prices come only from the
   * reference price fields, never from variants, so a variant code cannot
   * reach a row (AC-005.1). Levels that cannot be computed are omitted.
   */
  static #cycleEstimates(record: RawProductRecord): ImportedCycleEstimateRow[] {
    const primaryUsd = record.referenceUnitPriceUsd ?? null;
    const secondUsd = record.secondReferenceUnitPriceUsd ?? null;
    return (record.protocolTiers ?? []).flatMap((tier) => {
      const result = CycleEstimate.estimate({
        doseText: tier.dose ?? null,
        frequencyText: tier.frequency ?? null,
        durationText: tier.duration ?? null,
        vialText: record.vialSize ?? null,
        priceUsd: primaryUsd,
        secondPriceUsd: secondUsd,
        compoundName: record.name,
      });
      const { dose } = tier;
      const { frequency } = tier;
      const span = daySpan(tier.duration);
      if (result.status !== 'estimated' || !dose || !frequency || span === null || primaryUsd === null) {
        return [];
      }
      return [{
        level: tier.name,
        ...ProductMapper.#estimateShape(result.value, primaryUsd, secondUsd),
        dose,
        frequency,
        daySpanDays: span,
        vialSize: record.vialSize ?? '',
      }];
    });
  }

  static #estimateShape(
    value: CycleEstimateValue,
    primaryUsd: number,
    secondUsd: number | null,
  ): {
      label: 'estimate';
      notice: 'not-an-offer-or-member-dose';
      low: ImportedCycleEnd;
      high: ImportedCycleEnd;
    } {
    return {
      label: value.label,
      notice: value.notice,
      low: ProductMapper.#cycleEnd(value.low, primaryUsd, secondUsd),
      high: ProductMapper.#cycleEnd(value.high, primaryUsd, secondUsd),
    };
  }

  /* The unit price is the reference price the domain used for that end — never
   * a variant price. An estimated row guarantees a valid two-decimal price. */
  static #cycleEnd(
    end: CycleEnd,
    primaryUsd: number,
    secondUsd: number | null,
  ): ImportedCycleEnd {
    const unit = end.priceUsed === 'second' && secondUsd !== null ? secondUsd : primaryUsd;
    return {
      amountMg: end.amountMg,
      vials: end.vials,
      unitPriceUsd: unit.toFixed(2),
      totalUsd: end.costUsd,
      priceUsed: end.priceUsed,
    };
  }
}
