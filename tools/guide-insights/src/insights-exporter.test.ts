import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { guideInsightsSchema } from '@x-nurse/contracts';
import InsightsExporter from './insights-exporter.ts';

const catalog = new Set(['alfa', 'beta', 'gama']);

function block(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    bestFor: ['Perda de gordura'],
    pk: { halfLifeHours: 120, molarMass: 4000, ref: 'Ensaio et al., 2024' },
    ...overrides,
  };
}

describe('InsightsExporter', () => {
  it('keeps a valid block and normalizes empty fields away', () => {
    const { seed, warnings, errors } = new InsightsExporter().export(
      { alfa: block({ taper: [], cycle: null }) },
      catalog,
    );
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(seed.alfa).toEqual(block());
    expect(JSON.stringify(seed)).not.toContain('null');
  });

  it('drops only the schema-invalid slug, with a warning', () => {
    const { seed, warnings, errors } = new InsightsExporter().export(
      { alfa: block(), beta: { effects: [{ area: 'fatLoss', score: 99, basis: 'trial' }] } },
      catalog,
    );
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('beta');
    expect(Object.keys(seed)).toEqual(['alfa']);
  });

  it('rejects a block that is not an object', () => {
    const { errors } = new InsightsExporter().export({ alfa: [1, 2] }, catalog);
    expect(errors).toEqual(['alfa: the insights block is not an object']);
  });

  it('rejects a slug outside the guide catalog', () => {
    const { seed, errors } = new InsightsExporter().export({ delta: block() }, catalog);
    expect(seed).toEqual({});
    expect(errors).toEqual(['delta: the slug is not in the guide catalog']);
  });

  it('rejects a blocked name without carrying the term', () => {
    const guard = { denied: (text: string) => text.includes('loja') };
    const { errors } = new InsightsExporter(guard).export(
      { alfa: block({ bestFor: ['compre na loja'] }) },
      catalog,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('alfa.bestFor[0]');
    expect(errors[0]).not.toContain('loja');
  });

  it('requires a reference when pk carries figures', () => {
    const { errors } = new InsightsExporter().export(
      { alfa: { pk: { halfLifeHours: 120 } } },
      catalog,
    );
    expect(errors).toEqual(['alfa: pk has figures without a reference']);
  });

  it('requires a reference on every trial', () => {
    const trial = {
      name: 'X', year: 2024, population: 'p', outcome: 'o', arms: [{ dose: '1 mg', value: -1 }],
    };
    const { errors } = new InsightsExporter().export({ alfa: block({ trials: [trial] }) }, catalog);
    expect(errors).toEqual(['alfa: trial[0] has no reference']);
  });

  it('requires synergy partners to exist in the catalog', () => {
    const partner = { partnerSlug: 'omega', partnerName: 'Omega', kind: 'additive' };
    const { errors } = new InsightsExporter().export(
      { alfa: block({ synergy: [partner] }) },
      catalog,
    );
    expect(errors).toEqual(["alfa: synergy partner 'omega' is not in the catalog"]);
  });

  it('warns and drops a block that is empty after normalization', () => {
    const { seed, warnings, errors } = new InsightsExporter().export(
      { alfa: { bestFor: [], pk: null } },
      catalog,
    );
    expect(errors).toEqual([]);
    expect(warnings).toEqual(['alfa: empty after normalization; dropped']);
    expect(seed).toEqual({});
  });
});

describe('curated source (XNU-148)', () => {
  const source = JSON.parse(readFileSync(
    new URL('../data/insights-source.json', import.meta.url),
    'utf8',
  )) as Record<string, unknown>;
  const guideSeed = JSON.parse(readFileSync(
    new URL('../../../seed/peptide-guide.json', import.meta.url),
    'utf8',
  )) as { guides: { slug: string }[] };
  const slugs = new Set(guideSeed.guides.map((guide) => guide.slug));
  const result = new InsightsExporter().export(source, slugs);

  it('exports the twelve scoped slugs with no warning and no error', () => {
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(Object.keys(result.seed).sort()).toEqual([
      'aod9604',
      'bpc-157',
      'cjc-1295-without-dac',
      'ghk-cu',
      'ipamorelin',
      'liraglutide',
      'mots-c',
      'retatrutide',
      'semaglutide',
      'tb500-thymosin-b4-acetate',
      'tesamorelin',
      'tirzepatide',
    ]);
  });

  it('keeps the curated blocks unchanged inside the committed seed', () => {
    const committed = JSON.parse(readFileSync(
      new URL('../../../seed/peptide-guide-insights.json', import.meta.url),
      'utf8',
    )) as Record<string, unknown>;
    const peptideOnly = Object.fromEntries(
      Object.keys(result.seed).map((slug) => [slug, committed[slug]]),
    );
    expect(`${JSON.stringify(peptideOnly, null, 2)}\n`).toBe(`${JSON.stringify(result.seed, null, 2)}\n`);
  });

  it('parses every exported block with the contract schema', () => {
    Object.values(result.seed).forEach((value) => {
      expect(guideInsightsSchema.safeParse(value).success).toBe(true);
    });
  });
});
