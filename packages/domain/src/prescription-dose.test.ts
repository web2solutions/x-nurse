import { describe, expect, it } from 'bun:test';
import PrescriptionDose from './prescription-dose';

describe('prescription dose suggestion (025/FR-008, FR-021)', () => {
  it('prefers the protocol dose, then one catalog value, then the low end of a range', () => {
    expect(PrescriptionDose.suggest('0.5 mg', '2 mg')).toEqual({
      doseText: '0.5 mg', rangeText: null, source: 'protocol',
    });
    expect(PrescriptionDose.suggest(null, '250 mcg')).toEqual({
      doseText: '250 mcg', rangeText: null, source: 'catalog',
    });
    expect(PrescriptionDose.suggest(null, '100-200 mcg')).toEqual({
      doseText: '100 mcg', rangeText: '100-200 mcg', source: 'range',
    });
    expect(PrescriptionDose.suggest(null, null).source).toBe('missing');
    expect(PrescriptionDose.suggest('  ', 'as directed')).toEqual({
      doseText: null, rangeText: 'as directed', source: 'missing',
    });
    expect(PrescriptionDose.suggest(null, '').source).toBe('missing');
  });

  it('reads milligrams and converts a microgram phrase', () => {
    expect(PrescriptionDose.milligrams('0.5 mg')).toBe(0.5);
    expect(PrescriptionDose.milligrams('250 mcg')).toBe(0.25);
    expect(PrescriptionDose.milligrams(null)).toBeNull();
    expect(PrescriptionDose.milligrams('as directed')).toBeNull();
    expect(PrescriptionDose.milligrams('0 mg')).toBeNull();
    expect(PrescriptionDose.milligrams('2')).toBe(2);
  });

  it('never suggests Detox from a stored goal', () => {
    expect(PrescriptionDose.diet('lose-fat')).toBe('low-carb');
    expect(PrescriptionDose.diet('maintain')).toBe('mediterranea');
    expect(PrescriptionDose.diet('gain-muscle')).toBe('iifym');
    expect(PrescriptionDose.diet(null)).toBeNull();
  });

  it('compares substance names without case, accents, or extra spaces (025/FR-006)', () => {
    expect(PrescriptionDose.sameSubstance(' Cafeína  Anidra', 'CAFEINA anidra')).toBe(true);
    expect(PrescriptionDose.sameSubstance('BPC-157', 'BPC-15')).toBe(false);
  });
});
