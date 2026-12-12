import { describe, expect, it } from 'bun:test';
import { peptideGuideSchema } from './catalog';

const guide = {
  scalars: {
    molarMass: 0, pubChemCid: null, references: 'Scientific title. Journal. 2001.', commercialPrice: 500, importerIdentity: 'private',
  },
  texts: { summary: { pt: 'Resumo publicado.', en: null }, privateMemo: { pt: 'internal', en: null } },
  reconstitution: [{
    vial: '5 mg', ml: '2', concentration: '2.5 mg/mL', privateCost: 90,
  }],
  syringe: { units: 0, targetMcg: null, privateCost: 90 },
  protocolTiers: [{
    name: 'Published description', dose: null, sourceType: 'community', privateSource: 'private',
  }],
  blendComponents: [{ slug: 'component', name: 'Component', privateSource: 'private' }],
  gaps: ['internal.path'],
};

describe('005/FR-003, 005/FR-025: public guide read contract', () => {
  it('keeps the established content shape, scientific references, zero and null without private extras', () => {
    const result = peptideGuideSchema.parse(guide);
    expect(result.scalars).toEqual({ molarMass: 0, pubChemCid: null, references: 'Scientific title. Journal. 2001.' });
    expect(result.texts).toEqual({ summary: { pt: 'Resumo publicado.', en: null } });
    expect(result.reconstitution).toEqual([{ vial: '5 mg', ml: '2', concentration: '2.5 mg/mL' }]);
    expect(result.syringe).toEqual({ units: 0, targetMcg: null });
    expect(result.protocolTiers).toEqual([{ name: 'Published description', dose: null, sourceType: 'community' }]);
    expect(result.blendComponents).toEqual([{ slug: 'component', name: 'Component' }]);
    expect(result.gaps).toEqual(['internal.path']);
  });

  it('keeps a published list of vial masses', () => {
    const result = peptideGuideSchema.parse({
      ...guide,
      scalars: { ...guide.scalars, offeredVialMg: '50, 100' },
    });
    expect(result.scalars.offeredVialMg).toBe('50, 100');
  });

  it('rejects malformed known content rather than coercing it into useful data', () => {
    const invalidScalar = { ...guide, scalars: { molarMass: {} } };
    const invalidText = { ...guide, texts: { summary: { pt: 4, en: null } } };
    expect(peptideGuideSchema.safeParse(invalidScalar).success).toBe(false);
    expect(peptideGuideSchema.safeParse(invalidText).success).toBe(false);
    expect(peptideGuideSchema.safeParse(null).success).toBe(false);
  });

  it('removes non-scientific SDF generator/comments while preserving chemical identity and geometry', () => {
    const source = 'Chemical identity\nprivate generator\nprivate comment\n  1  0 V2000\ngeometry\n';
    const result = peptideGuideSchema.parse({ ...guide, scalars: { moleculeStructure: source } });
    expect(result.scalars.moleculeStructure).toBe('Chemical identity\n\n\n  1  0 V2000\ngeometry\n');
    const other = peptideGuideSchema.parse({ ...guide, scalars: { moleculeStructure: 'not an SDF' } });
    expect(other.scalars.moleculeStructure).toBe('not an SDF');
  });
});

describe('guide v4 insights', () => {
  const insights = {
    pk: { halfLifeHours: 144, tmaxHours: 48 },
    effects: [{ area: 'fatLoss', score: 10, basis: 'trial' }],
    doseLadder: [{
      level: 'low', min: 0.5, max: 1, unit: 'mg', frequency: 'semanal',
    }],
    titration: [{
      weekFrom: 1, weekTo: 4, dose: 2, unit: 'mg', purpose: 'Tolerância',
    }],
    sideEffects: [{
      name: 'Náusea', tier: 'common', incidencePct: 35, placeboPct: 10,
    }],
    trials: [{
      name: 'Fase 2',
      year: 2023,
      population: 'Adultos com obesidade',
      outcome: 'Peso (%)',
      arms: [{ dose: '12 mg', value: -24.2, placebo: -2.1 }],
    }],
    projection: {
      metric: 'weightPct',
      basisTrial: 'Fase 2',
      points: [{
        dose: 12, unit: 'mg', week: 48, value: -24.2,
      }],
    },
  };

  it('keeps valid insights with defaults for the missing lists', () => {
    const result = peptideGuideSchema.parse({ ...guide, insights });
    expect(result.insights?.pk?.halfLifeHours).toBe(144);
    expect(result.insights?.pk?.bioavailabilityPct).toBeNull();
    expect(result.insights?.mistakes).toEqual([]);
    expect(result.insights?.sideEffects[0]?.mitigation).toBeNull();
    expect(result.insights?.trials[0]?.n).toBeNull();
  });

  it('drops only the insights when they are malformed, and keeps the guide', () => {
    const result = peptideGuideSchema.parse({
      ...guide, insights: { effects: [{ area: 'fatLoss', score: 99, basis: 'trial' }] },
    });
    expect(result.insights).toBeUndefined();
    expect(result.scalars.molarMass).toBe(0);
    expect(peptideGuideSchema.parse(guide).insights).toBeUndefined();
  });
});
