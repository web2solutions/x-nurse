import type { ProductType } from '@x-nurse/contracts';
import { frequencyLabel, routeLabel } from './catalog-query';

/** Which guide sections open, from fields the catalog already published. */
export interface GuideBlocks {
  frequency: string;
  route: string;
  halfLife: string;
  cycle: string;
  showRanges: boolean;
  showCycle: boolean;
  showPlanner: boolean;
}

const kinds: Record<ProductType, string> = {
  steroid: 'esteroides',
  supplement: 'suplementos',
  peptide: 'peptídeos',
  SARM: 'SARMs',
  supply: 'controle de danos',
  blend: 'blends',
};

/** The public kicker for a catalog type. */
export function guideKindLabel(type: ProductType): string {
  return kinds[type];
}

/**
 * A steroid or SARM is always read as a compound. A supply is too, and so is a peptide that has
 * only a compound profile, unless it carries a peptide guide (a grade, a sequence, or protocol
 * tiers), as hCG and hMG do.
 */
export function compoundReading(input: {
  type: ProductType;
  /** The published class of an imported compound; a peptide of the guide has none. */
  productClass?: string | null;
  evidenceGrade: string | null;
  hasSequence: boolean;
  hasProtocolTiers: boolean;
}): boolean {
  if (input.type === 'steroid' || input.type === 'SARM') return true;
  if (input.type !== 'supply' && !(input.type === 'peptide' && input.productClass)) return false;
  return input.evidenceGrade === null && !input.hasSequence && !input.hasProtocolTiers;
}

/** Which peptide widgets a compound card keeps. A peptide card ignores the compound flags. */
export interface CompoundSections {
  compound: boolean;
  wizard: boolean;
  grades: boolean;
  canvas: boolean;
  simulator: boolean;
  ranges: boolean;
}

export function compoundSections(input: {
  type: ProductType;
  productClass?: string | null;
  evidenceGrade: string | null;
  safetyGrade: string | null;
  hasSequence: boolean;
  hasProtocolTiers: boolean;
  reconstitutionRows: number;
  hasSyringe: boolean;
  draws: boolean;
  titrationSteps: number;
  onsetSteps: number;
  rangeRows: number;
}): CompoundSections {
  const compound = compoundReading(input);
  const graded = input.evidenceGrade !== null || input.safetyGrade !== null;
  return {
    compound,
    wizard: input.reconstitutionRows > 0 || input.hasSyringe,
    grades: !compound || graded,
    canvas: input.draws,
    simulator: !compound || input.titrationSteps > 0 || input.onsetSteps > 0,
    ranges: !compound || input.rangeRows > 0,
  };
}

/** The published week span, or nothing when the record has no usable range. */
export function cycleSpan(min: number | null, max: number | null): string {
  if (min === null || max === null || max < min) return '';
  return min === max ? `${min} semanas` : `${min}–${max} semanas`;
}

/** Faixas, Ciclo, and the syringe planner. An oral never opens the planner. */
export function guideBlocks(input: {
  halfLife: string | null;
  primaryRoute: string | null;
  doseFrequency: string | null;
  cycleMinWeeks: number | null;
  cycleMaxWeeks: number | null;
  hasGuideRanges: boolean;
  hasGuideCycle: boolean;
  hasSubcutaneousTier: boolean;
}): GuideBlocks {
  const frequency = input.doseFrequency ? frequencyLabel(input.doseFrequency) : '';
  const route = input.primaryRoute ? routeLabel(input.primaryRoute) : '';
  const halfLife = input.halfLife?.trim() ?? '';
  const cycle = cycleSpan(input.cycleMinWeeks, input.cycleMaxWeeks);
  const catalogRanges = frequency !== '' || route !== '' || halfLife !== '';
  return {
    frequency,
    route,
    halfLife,
    cycle,
    showRanges: catalogRanges || input.hasGuideRanges,
    showCycle: cycle !== '' || input.hasGuideCycle,
    showPlanner: input.hasSubcutaneousTier,
  };
}
