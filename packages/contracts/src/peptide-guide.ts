import { z } from 'zod';
import { guideInsightsSchema } from './guide-insights';

const scalar = z.union([z.string(), z.number(), z.null()]);
const scalarKeys = new Set([
  'molarMass', 'pubChemCid', 'pubChemSid', 'mixedShelfDaysMin', 'mixedShelfDaysMax',
  'chemicalFormula', 'casNumber', 'aminoAcidSequence', 'pdbId', 'synonyms', 'previousSlugs',
  'guideCategory', 'guideSlug', 'peptideClass', 'difficulty', 'doseCeiling', 'frequencyEn',
  'frequencyPt', 'routeEn', 'routePt', 'routesEn', 'routesPt', 'concentration', 'shelfLife',
  'reconstShelfLife', 'mixedShelfBasis', 'mixedShelfWhyEn', 'mixedShelfWhyPt', 'scienceAlignment',
  'evidenceNote', 'reviewedAt', 'moleculeFormat', 'moleculeSource', 'moleculeStatus',
  'moleculeStructure', 'halfLife', 'vialSize', 'offeredVialMg', 'commonDose', 'primaryRoute',
  'storageTemperature',
  'regulatoryStatus', 'evidenceGrade', 'safetyGrade', 'references',
]);
const textKeys = new Set([
  'description', 'summary', 'mechanism', 'usageOverview', 'usageProtocol', 'dosingByObjective',
  'dosingProtocol', 'titrationProtocol', 'cycleInfo', 'benefits', 'risks', 'contraindications',
  'timeline', 'expectationTimeline', 'applicationTechnique', 'administrationSteps',
  'storageInstructions', 'importantNotes', 'combinations', 'stacks', 'faq', 'reconstitutionSteps',
  'requiredMaterials', 'drugInteractions', 'foodTiming', 'consensus',
]);
const reconstitutionKeys = new Set(['concentration', 'ml', 'vial']);
const syringeKeys = new Set(['concentration', 'dosesPerVial', 'ml', 'targetMcg', 'targetUnit', 'units', 'vial']);
const protocolKeys = new Set(['dose', 'duration', 'frequency', 'name', 'route', 'sourceType']);

class PublicGuideProjection {
  static scalars(values: Record<string, string | number | null>) {
    const projected = Object.fromEntries(
      Object.entries(values).filter(([key]) => scalarKeys.has(key)),
    );
    if (typeof projected.moleculeStructure === 'string') {
      const lines = projected.moleculeStructure.replace(/\r/gu, '').split('\n');
      if (/V(?:2000|3000)/u.test(lines[3] ?? '')) {
        lines[1] = '';
        lines[2] = '';
        projected.moleculeStructure = lines.join('\n');
      }
    }
    return projected;
  }
}

/** Existing imported guide shape, projected onto known public content fields (005/FR-003). */
export const peptideGuideSchema = z.object({
  scalars: z.record(z.string(), scalar).transform(PublicGuideProjection.scalars),
  texts: z.record(z.string(), z.object({ en: z.string().nullable(), pt: z.string().nullable() }))
    .transform((values) => Object.fromEntries(
      Object.entries(values).filter(([key]) => textKeys.has(key)),
    )),
  reconstitution: z.array(z.record(z.string(), scalar).transform((values) => Object.fromEntries(
    Object.entries(values).filter(([key]) => reconstitutionKeys.has(key)),
  ))).nullable(),
  syringe: z.record(z.string(), scalar).transform((values) => Object.fromEntries(
    Object.entries(values).filter(([key]) => syringeKeys.has(key)),
  )).nullable(),
  protocolTiers: z.array(z.record(z.string(), scalar).transform((values) => Object.fromEntries(
    Object.entries(values).filter(([key]) => protocolKeys.has(key)),
  ))).nullable(),
  blendComponents: z.array(z.object({ slug: z.string(), name: z.string() })).nullable(),
  gaps: z.array(z.string()),
  // Curated structured facts (guide v4). Invalid insights are dropped; the guide still shows.
  insights: guideInsightsSchema.optional().catch(undefined),
});

export type PeptideGuide = z.infer<typeof peptideGuideSchema>;
