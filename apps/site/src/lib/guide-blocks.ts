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
  supply: 'insumos',
  blend: 'blends',
};

/** The public kicker for a catalog type. */
export function guideKindLabel(type: ProductType): string {
  return kinds[type];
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
