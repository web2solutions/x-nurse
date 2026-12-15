import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { guideInsightsSchema } from './guide-insights';

const seed = JSON.parse(readFileSync(
  new URL('../../../seed/peptide-guide-insights.json', import.meta.url),
  'utf8',
)) as Record<string, unknown>;

describe('aggregated peptide insights', () => {
  it('keeps every described tirzepatide cycle and the reconciled mass', () => {
    const insights = guideInsightsSchema.parse(seed.tirzepatide);
    expect(insights.cycles.map((cycle) => cycle.label)).toEqual([
      'Uso contínuo',
      '8 a 24 semanas',
      'Microdose para apetite',
      'Corte padrão',
      'Corte agressivo',
      'Protocolo clínico',
      'Preparação',
      'Manutenção',
    ]);
    expect(insights.pk?.halfLifeHours).toBe(120);
    expect(insights.pk?.molarMass).toBe(4813);
    expect(insights.trials[0]?.arms[0]).toMatchObject({ value: -20.9, placebo: -3.1 });
    expect(JSON.stringify(seed)).not.toContain('null');
  });

  // XNU-148: the exporter (tools/guide-insights) covers the twelve scoped slugs; this gate
  // keeps the published artifact parseable as a whole, whatever the exporter scope becomes.
  it('parses every seeded block with the contract schema', () => {
    const slugs = Object.keys(seed);
    expect(slugs.length).toBeGreaterThanOrEqual(12);
    slugs.forEach((slug) => {
      expect(guideInsightsSchema.safeParse(seed[slug]).success, slug).toBe(true);
    });
  });

  it('references every trial it publishes', () => {
    Object.values(seed).forEach((value) => {
      const insights = guideInsightsSchema.parse(value);
      insights.trials.forEach((trial) => {
        expect(trial.ref, trial.name).not.toBeNull();
      });
    });
  });
});
