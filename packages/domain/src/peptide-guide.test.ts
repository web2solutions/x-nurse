import { describe, expect, it } from 'bun:test';
import PeptideGuide from './peptide-guide';

const empty = {
  scalars: {
    molarMass: 848.8,
    pubChemCid: 68816,
    vialSize: '5 mg',
    halfLife: '15 minutes',
    shelfLife: '24 months at -20°C',
    reconstShelfLife: '30 dias / 30 days',
    storageTemperature: 'Refrigerar 2–8°C / Refrigerate 2–8°C',
    safetyGrade: 'B',
    evidenceGrade: null,
  },
  texts: { summary: { en: 'English', pt: 'Português' } },
  reconstitution: null,
  syringe: null,
  protocolTiers: null,
  blendComponents: [],
  gaps: ['scalars.evidenceGrade'],
};

describe('peptide guide projection (XNU-135, 006/FR-004)', () => {
  it('keeps a number as a number and does not parse a unit string', () => {
    const projected = PeptideGuide.project(empty);
    expect(projected.document.scalars.molarMass).toBe(848.8);
    expect(projected.document.scalars.vialSize).toBe('5 mg');
    expect(projected.facts.sealedShelfDays).toBeNull();
    expect(projected.facts.reconstitutedShelfDays).toBe(30);
    expect(projected.facts.needsRefrigeration).toBe(true);
    expect(projected.facts.safetyGrade).toBe('B');
    expect(projected.facts.evidenceGrade).toBeNull();
    expect(projected.facts.halfLife).toBe('15 minutes');
  });

  it('turns a string in a number field into a gap', () => {
    const projected = PeptideGuide.project({
      ...empty,
      scalars: { ...empty.scalars, molarMass: '848.8' },
    });
    expect(projected.document.scalars.molarMass).toBeNull();
    expect(projected.document.gaps).toContain('scalars.molarMass');
  });

  it('counts days only when the text states one day number', () => {
    expect(PeptideGuide.dayCount('28 days')).toBe(28);
    expect(PeptideGuide.dayCount('30 dias / 30 days')).toBe(30);
    expect(PeptideGuide.dayCount('4-6 days')).toBeNull();
    expect(PeptideGuide.dayCount('24 months')).toBeNull();
    expect(PeptideGuide.dayCount(null)).toBeNull();
  });
});
