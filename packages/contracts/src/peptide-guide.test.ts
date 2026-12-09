import { describe, expect, it } from 'vitest';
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
