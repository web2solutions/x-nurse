import { z } from 'zod';
import { bodyTimelineSchema } from './body-timeline';

/*
 * Curated guide insights (guide v4). Structured facts only: numbers with units, short Portuguese
 * labels, and a reference for each figure. Free prose stays in the guide texts.
 */
const label = (max: number) => z.string().trim().min(1).max(max);
const note = z.string().trim().max(400).nullable()
  .default(null);
const amount = z.number().nonnegative().max(1_000_000);
const unit = z.enum(['mcg', 'mg', 'UI', 'mL']);
const week = z.number().int().min(0).max(520);
const pct = z.number().min(-100).max(100);
const score = z.number().int().min(0).max(10);
const ref = z.string().trim().max(240).nullable()
  .default(null);
export const evidenceBases = ['trial', 'animal', 'in-vitro', 'anecdotal'] as const;
const basis = z.enum(evidenceBases);

export const effectAreas = [
  'fatLoss', 'muscle', 'strength', 'endurance', 'recovery', 'cognition', 'sleep', 'skin',
  'metabolic', 'appetite',
] as const;

const pkSchema = z.object({
  halfLifeHours: amount.nullable().default(null),
  tmaxHours: amount.nullable().default(null),
  durationHours: amount.nullable().default(null),
  bioavailabilityPct: z.number().min(0).max(100).nullable()
    .default(null),
  molarMass: amount.nullable().default(null),
  ref,
});

const effectSchema = z.object({ area: z.enum(effectAreas), score, basis });

const ladderSchema = z.object({
  level: z.enum(['low', 'mid', 'high']),
  min: amount,
  max: amount,
  unit,
  frequency: label(80),
  note,
});

const useCaseSchema = z.object({
  goal: label(80),
  weeksMin: week,
  weeksMax: week,
  dose: label(60),
  titration: note,
});

const titrationSchema = z.object({
  weekFrom: week,
  weekTo: week.nullable().default(null),
  dose: amount,
  unit,
  purpose: label(120),
});

const taperSchema = z.object({ weekFrom: week, dose: amount, unit });

const cycleSchema = z.object({
  weeksMin: week.nullable().default(null),
  weeksMax: week.nullable().default(null),
  plateauWeek: week.nullable().default(null),
  offWeeks: week.nullable().default(null),
});

/** One described way of using the compound. Several may coexist; none replaces another. */
const cycleOptionSchema = cycleSchema.extend({
  label: label(80),
  dose: label(60).nullable().default(null),
  note,
});

const onsetSchema = z.object({
  weekFrom: week,
  weekTo: week.nullable().default(null),
  effect: label(160),
  area: z.enum(effectAreas).nullable().default(null),
});

export const sideEffectTiers = ['common', 'uncommon', 'rare', 'contraindication'] as const;
const sideEffectSchema = z.object({
  name: label(120),
  tier: z.enum(sideEffectTiers),
  incidencePct: z.number().min(0).max(100).nullable()
    .default(null),
  placeboPct: z.number().min(0).max(100).nullable()
    .default(null),
  mitigation: note,
});

const mistakeSchema = z.object({ title: label(140), fix: label(400) });

const synergySchema = z.object({
  partnerSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(120),
  partnerName: label(120),
  kind: z.enum(['synergistic', 'additive', 'caution']),
  lean: z.number().min(0.5).max(2).nullable()
    .default(null),
  fat: z.number().min(0.5).max(2).nullable()
    .default(null),
  recovery: z.number().min(0.5).max(2).nullable()
    .default(null),
  note,
});

const armSchema = z.object({
  dose: label(60),
  value: pct,
  placebo: pct.nullable().default(null),
});

const trialSchema = z.object({
  name: label(120),
  year: z.number().int().min(1950).max(2100),
  n: z.number().int().min(1).max(1_000_000)
    .nullable()
    .default(null),
  weeks: week.nullable().default(null),
  population: label(200),
  outcome: label(120),
  arms: z.array(armSchema).max(12),
  ref,
});

const projectionSchema = z.object({
  metric: z.enum(['weightPct', 'fatLb']),
  points: z.array(z.object({
    dose: amount,
    unit,
    week,
    value: pct,
  })).min(1).max(40),
  basisTrial: label(120),
});

const pathwaySchema = z.object({
  steps: z.array(z.object({ label: label(80), detail: note })).min(2).max(8),
});

/** Structured labels for one compound. The page draws these; it does not narrate them. */
const classificationSchema = z.object({
  mesh: z.array(label(120)).max(12).default([]),
  ghs: z.array(label(8)).max(16).default([]),
  atc: z.string().trim().max(16).nullable()
    .default(null),
  maxPhase: z.number().int().min(0).max(4)
    .nullable()
    .default(null),
  target: z.string().trim().max(120).nullable()
    .default(null),
  food: z.enum(['with-food', 'fasting', 'either']).nullable()
    .default(null),
  contraindications: z.array(z.enum([
    'hypersensitivity', 'pregnancy', 'lactation', 'hepatic',
  ])).max(4)
    .default([]),
});

/** Optional; a bad block drops only the insights, never the guide (see peptide-guide.ts). */
export const guideInsightsSchema = z.object({
  bodyTimeline: bodyTimelineSchema.nullable().optional().catch(undefined),
  bestFor: z.array(label(60)).max(6).default([]),
  pk: pkSchema.nullable().default(null),
  effects: z.array(effectSchema).max(12).default([]),
  doseLadder: z.array(ladderSchema).max(6).default([]),
  useCases: z.array(useCaseSchema).max(10).default([]),
  titration: z.array(titrationSchema).max(16).default([]),
  taper: z.array(taperSchema).max(10).default([]),
  cycle: cycleSchema.nullable().default(null),
  cycles: z.array(cycleOptionSchema).max(12).default([]),
  onset: z.array(onsetSchema).max(16).default([]),
  sideEffects: z.array(sideEffectSchema).max(30).default([]),
  mistakes: z.array(mistakeSchema).max(12).default([]),
  synergy: z.array(synergySchema).max(30).default([]),
  trials: z.array(trialSchema).max(12).default([]),
  projection: projectionSchema.nullable().default(null),
  pathway: pathwaySchema.nullable().default(null),
  classification: classificationSchema.nullable().default(null),
});

export type GuideInsights = z.infer<typeof guideInsightsSchema>;
