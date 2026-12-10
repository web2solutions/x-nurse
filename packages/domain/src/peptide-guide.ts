/** Quoted peptide-guide fields (XNU-135, 006/FR-004, FR-005). A missing fact is null. */

export const peptideGuideNumberKeys = [
  'molarMass',
  'pubChemCid',
  'pubChemSid',
  'mixedShelfDaysMin',
  'mixedShelfDaysMax',
] as const;

export const peptideGuideStringKeys = [
  'chemicalFormula',
  'casNumber',
  'aminoAcidSequence',
  'pdbId',
  'synonyms',
  'previousSlugs',
  'guideCategory',
  'guideSlug',
  'peptideClass',
  'difficulty',
  'doseCeiling',
  'frequencyEn',
  'frequencyPt',
  'routeEn',
  'routePt',
  'routesEn',
  'routesPt',
  'concentration',
  'shelfLife',
  'reconstShelfLife',
  'mixedShelfBasis',
  'mixedShelfWhyEn',
  'mixedShelfWhyPt',
  'scienceAlignment',
  'evidenceNote',
  'reviewedAt',
  'moleculeFormat',
  'moleculeSource',
  'moleculeStatus',
  'moleculeStructure',
  'halfLife',
  'vialSize',
  'commonDose',
  'primaryRoute',
  'storageTemperature',
  'regulatoryStatus',
  'evidenceGrade',
  'safetyGrade',
  'references',
] as const;

export const peptideGuideTextKeys = [
  'description',
  'summary',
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

export type PeptideGuideScalar = string | number | null;

export type PeptideGuideText = { en: string | null; pt: string | null };

export type PeptideGuideDocument = {
  scalars: Record<string, PeptideGuideScalar>;
  texts: Record<string, PeptideGuideText>;
  reconstitution: Record<string, PeptideGuideScalar>[] | null;
  syringe: Record<string, PeptideGuideScalar> | null;
  protocolTiers: Record<string, PeptideGuideScalar>[] | null;
  blendComponents: { slug: string; name: string }[] | null;
  gaps: string[];
  /** Curated structured facts (guide v4), validated by the public contract on read. */
  insights?: Record<string, unknown>;
};

export type PeptideGuideGrade = 'A' | 'B' | 'C' | 'D';

/** Columns the thin catalog already stores, copied from the quoted guide without coercion. */
export type PeptideGuideFacts = {
  evidenceGrade: PeptideGuideGrade | null;
  safetyGrade: PeptideGuideGrade | null;
  regulatoryStatus: string | null;
  halfLife: string | null;
  vialSize: string | null;
  commonDose: string | null;
  primaryRoute: string | null;
  storageTemperature: string | null;
  needsRefrigeration: boolean;
  sealedShelfDays: number | null;
  reconstitutedShelfDays: number | null;
};

const dayWord = /\b(?:days?|dias?)\b/iu;
const dayNumber = /\d+/gu;
const shelfDayLimit = 3650;

/**
 * The peptide guide as stored: every known field is present, a missing or mistyped fact is null
 * and named in `gaps`, and a number is never parsed out of a string such as "5 mg".
 */
export default class PeptideGuide {
  static dayCount(text: string | null): number | null {
    if (text === null || text.trim() === '' || !dayWord.test(text)) {
      return null;
    }
    const numbers = [...text.matchAll(dayNumber)].map((match) => Number(match[0]));
    const distinct = new Set(numbers);
    const value = numbers[0];
    if (distinct.size !== 1 || value === undefined || value < 1 || value > shelfDayLimit) {
      return null;
    }
    return value;
  }

  static refrigerates(storage: string | null): boolean {
    return storage !== null && storage.toLowerCase().includes('refriger');
  }

  static grade(value: string | null): PeptideGuideGrade | null {
    if (value === 'A' || value === 'B' || value === 'C' || value === 'D') {
      return value;
    }
    return null;
  }

  static project(
    guide: PeptideGuideDocument,
  ): { document: PeptideGuideDocument; facts: PeptideGuideFacts } {
    const gaps = [...guide.gaps];
    const scalars: Record<string, PeptideGuideScalar> = { ...guide.scalars };
    peptideGuideNumberKeys.forEach((key) => {
      const value = scalars[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        return;
      }
      scalars[key] = null;
      PeptideGuide.#gap(gaps, `scalars.${key}`);
    });
    peptideGuideStringKeys.forEach((key) => {
      const value = scalars[key];
      if (typeof value === 'string') {
        return;
      }
      scalars[key] = null;
      PeptideGuide.#gap(gaps, `scalars.${key}`);
    });
    const texts: Record<string, PeptideGuideText> = { ...guide.texts };
    peptideGuideTextKeys.forEach((key) => {
      const value = texts[key];
      const en = typeof value?.en === 'string' ? value.en : null;
      const pt = typeof value?.pt === 'string' ? value.pt : null;
      if (en === null) {
        PeptideGuide.#gap(gaps, `texts.${key}.en`);
      }
      if (pt === null) {
        PeptideGuide.#gap(gaps, `texts.${key}.pt`);
      }
      texts[key] = { en, pt };
    });
    const halfLife = PeptideGuide.#string(scalars.halfLife);
    const vialSize = PeptideGuide.#string(scalars.vialSize);
    const commonDose = PeptideGuide.#string(scalars.commonDose);
    const primaryRoute = PeptideGuide.#string(scalars.primaryRoute);
    const storageTemperature = PeptideGuide.#string(scalars.storageTemperature);
    return {
      document: {
        scalars,
        texts,
        reconstitution: guide.reconstitution,
        syringe: guide.syringe,
        protocolTiers: guide.protocolTiers,
        blendComponents: guide.blendComponents,
        gaps,
        ...(guide.insights ? { insights: guide.insights } : {}),
      },
      facts: {
        evidenceGrade: PeptideGuide.grade(PeptideGuide.#string(scalars.evidenceGrade)),
        safetyGrade: PeptideGuide.grade(PeptideGuide.#string(scalars.safetyGrade)),
        regulatoryStatus: PeptideGuide.#string(scalars.regulatoryStatus),
        halfLife,
        vialSize,
        commonDose,
        primaryRoute,
        storageTemperature,
        needsRefrigeration: PeptideGuide.refrigerates(storageTemperature),
        sealedShelfDays: PeptideGuide.dayCount(PeptideGuide.#string(scalars.shelfLife)),
        reconstitutedShelfDays: PeptideGuide.dayCount(
          PeptideGuide.#string(scalars.reconstShelfLife),
        ),
      },
    };
  }

  static #string(value: PeptideGuideScalar | undefined): string | null {
    return typeof value === 'string' ? value : null;
  }

  static #gap(gaps: string[], key: string): void {
    if (!gaps.includes(key)) {
      gaps.push(key);
    }
  }
}
