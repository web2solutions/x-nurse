import { guideInsightsSchema } from '@x-nurse/contracts';
import { blockStrings, type NameGuard } from './name-guard.ts';
import normalizeInsights from './normalize.ts';

export type InsightsSource = Record<string, unknown>;

export interface ExportResult {
  seed: Record<string, unknown>;
  warnings: string[];
  errors: string[];
}

const pkNumberFields = [
  'halfLifeHours', 'tmaxHours', 'durationHours', 'bioavailabilityPct', 'molarMass',
] as const;

/**
 * Turns the curated source (tools/guide-insights/data/insights-source.json) into the
 * published seed (seed/peptide-guide-insights.json), XNU-148. The pipeline mirrors the
 * importer contract: a schema-invalid block drops only that slug (warning); an unknown
 * slug, a synergy partner outside the catalog, a pk figure without a reference, a trial
 * without a reference, or a blocked name are hard errors — they would either break the
 * import (the name guard denies the whole change set) or violate the sourcing rule.
 */
export default class InsightsExporter {
  readonly #guard: NameGuard | undefined;

  constructor(guard: NameGuard | undefined = undefined) {
    this.#guard = guard;
  }

  export(source: InsightsSource, catalogSlugs: ReadonlySet<string>): ExportResult {
    const warnings: string[] = [];
    const errors: string[] = [];
    const seed: Record<string, unknown> = {};
    Object.entries(source).forEach(([slug, rawBlock]) => {
      const blockErrors = this.#block(slug, rawBlock, catalogSlugs, warnings);
      errors.push(...blockErrors);
      if (blockErrors.length === 0 && !warnings.some((warning) => warning.startsWith(`${slug}:`))) {
        const block = normalizeInsights(rawBlock);
        if (block !== undefined) {
          seed[slug] = block;
        }
      }
    });
    return { seed, warnings, errors };
  }

  #block(
    slug: string,
    rawBlock: unknown,
    catalogSlugs: ReadonlySet<string>,
    warnings: string[],
  ): string[] {
    if (typeof rawBlock !== 'object' || rawBlock === null || Array.isArray(rawBlock)) {
      return [`${slug}: the insights block is not an object`];
    }
    if (!catalogSlugs.has(slug)) {
      return [`${slug}: the slug is not in the guide catalog`];
    }
    const hit = this.#guard
      ? blockStrings(rawBlock, slug).find(([, text]) => this.#guard?.denied(text))
      : undefined;
    if (hit) {
      return [`${hit[0]}: blocked name (constitution IX)`];
    }
    const block = normalizeInsights(rawBlock);
    if (block === undefined || typeof block !== 'object') {
      warnings.push(`${slug}: empty after normalization; dropped`);
      return [];
    }
    const parsed = guideInsightsSchema.safeParse(block);
    if (!parsed.success) {
      const paths = parsed.error.issues
        .map((issue) => issue.path.join('.'))
        .filter((issuePath) => issuePath !== '')
        .join(', ');
      warnings.push(`${slug}: invalid block dropped (${paths || 'schema'})`);
      return [];
    }
    return InsightsExporter.#sourcing(slug, block as Record<string, unknown>, catalogSlugs);
  }

  /** Every figure needs a source: pk numbers need pk.ref; a trial needs trial.ref. */
  static #sourcing(
    slug: string,
    block: Record<string, unknown>,
    catalogSlugs: ReadonlySet<string>,
  ): string[] {
    const errors: string[] = [];
    const pk = block.pk as Record<string, unknown> | undefined;
    if (pk) {
      const hasNumber = pkNumberFields.some((field) => typeof pk[field] === 'number');
      if (hasNumber && typeof pk.ref !== 'string') {
        errors.push(`${slug}: pk has figures without a reference`);
      }
    }
    const trials = Array.isArray(block.trials) ? block.trials : [];
    trials.forEach((trial, index) => {
      if (typeof (trial as Record<string, unknown>).ref !== 'string') {
        errors.push(`${slug}: trial[${index}] has no reference`);
      }
    });
    const synergy = Array.isArray(block.synergy) ? block.synergy : [];
    synergy.forEach((row) => {
      const partner = (row as Record<string, unknown>).partnerSlug;
      if (typeof partner === 'string' && !catalogSlugs.has(partner)) {
        errors.push(`${slug}: synergy partner '${partner}' is not in the catalog`);
      }
    });
    return errors;
  }
}
