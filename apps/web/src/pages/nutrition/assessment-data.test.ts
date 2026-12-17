import { describe, expect, it } from 'bun:test';
import type { SettingsView } from '@x-nurse/contracts';
import {
  fieldsOf, macrosOf, measuresToSave, recordedText, settingsPatch, withSuggestion,
} from './assessment-data';

const current: SettingsView = {
  factor: 1.55, factorEdited: false, goal: 'maintain', adjustmentKcal: 0, proteinRatePerKg: 1.8, fatShare: 0.25,
};

describe('what each method asks for (014/AC-040.4)', () => {
  it('asks only for the sites of the formula of that sex', () => {
    expect(fieldsOf('navy', 'male')).toEqual(['waistCm', 'neckCm']);
    expect(fieldsOf('navy', 'female')).toEqual(['waistCm', 'neckCm', 'hipCm']);
    expect(fieldsOf('jp3', 'male')).toEqual(['chestMm', 'abdomenMm', 'thighMm']);
    expect(fieldsOf('jp3', 'female')).toEqual(['tricepsMm', 'suprailiacMm', 'thighMm']);
    expect(fieldsOf('jp7', 'female')).toHaveLength(7);
  });

  it('answers null when the formula needs a sex the member has not recorded', () => {
    expect(fieldsOf('navy', null)).toBeNull();
    expect(fieldsOf('jp3', 'other')).toBeNull();
    expect(fieldsOf('jp7', null)).toBeNull();
    expect(fieldsOf('tape', null)).toHaveLength(3);
    expect(fieldsOf('manual', 'other')).toEqual([]);
  });
});

describe('what a measurement save sends', () => {
  it('sends only what changed, and null for an emptied field', () => {
    expect(measuresToSave(
      {
        waistCm: '85.5', neckCm: '38', hipCm: '', chestMm: '',
      },
      {
        waistCm: 90, neckCm: 38, hipCm: 100, chestMm: null,
      },
    )).toEqual({ waistCm: 85.5, hipCm: null });
  });
});

describe('the change of a target (014/AC-040.2)', () => {
  it('is null until a value differs from the recorded one', () => {
    expect(settingsPatch({}, current)).toBeNull();
    expect(settingsPatch({ goal: 'maintain', factor: '1.55', fatPercent: '25' }, current)).toBeNull();
    expect(settingsPatch({ factor: ' ' }, current)).toBeNull();
  });

  it('sends only the changed values, with the fat as a share', () => {
    expect(settingsPatch({ adjustmentKcal: '-300', fatPercent: '30' }, current))
      .toEqual({ adjustmentKcal: -300, fatShare: 0.3 });
  });

  it('sends a typed number with a new goal even when it equals the recorded one', () => {
    expect(settingsPatch({ goal: 'lose-fat' }, current)).toEqual({ goal: 'lose-fat' });
    expect(settingsPatch({ goal: 'lose-fat', proteinRatePerKg: '1.8' }, current))
      .toEqual({ goal: 'lose-fat', proteinRatePerKg: 1.8 });
  });

  it('shows the fat as a percentage', () => {
    expect(recordedText(current, 'fatPercent')).toBe('25');
    expect(recordedText(current, 'factor')).toBe('1.55');
  });

  it('splits the energy between the macronutrients', () => {
    const parts = macrosOf({
      dayCalories: 2000,
      proteinGrams: 100,
      carbohydrateGrams: 200,
      fatGrams: 88.9,
      inconsistent: false,
    });
    expect(parts.map(({ macro }) => macro)).toEqual(['protein', 'carbohydrate', 'fat']);
    expect(parts.map(({ share }) => Number(share.toFixed(2)))).toEqual([0.2, 0.4, 0.4]);
  });
});

describe('a suggestion in the assessment', () => {
  it('is added once and keeps what was written', () => {
    expect(withSuggestion('', 'Leite')).toBe('Leite');
    expect(withSuggestion('Amendoim ', 'Leite')).toBe('Amendoim, Leite');
    expect(withSuggestion('amendoim, leite', 'Leite')).toBe('amendoim, leite');
    expect(withSuggestion('leiteiro', 'Leite')).toBe('leiteiro, Leite');
    expect(withSuggestion('frutos do mar.', 'Frutos do mar')).toBe('frutos do mar.');
  });
});
