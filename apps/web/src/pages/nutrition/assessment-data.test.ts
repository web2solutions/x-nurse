import { describe, expect, it } from 'bun:test';
import type { SettingsView } from '@x-nurse/contracts';
import {
  controlRange, fieldsOf, goalOfChange, macroPlate, macrosOf, measuresToSave, movedTo, recordedText,
  settingsPatch, weeklyPace, wholeGoal, withSuggestion,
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

describe('the goal control (029/FR-060, FR-061)', () => {
  it('starts at the basal rate or just above it, in whole steps', () => {
    expect(controlRange(1358, 1629.6, 0)).toEqual({ low: -250, high: 500 });
    expect(1629.6 + controlRange(1358, 1629.6, 0).low).toBeGreaterThanOrEqual(1358);
    expect(controlRange(1780, 2759, 800)).toEqual({ low: -975, high: 800 });
  });

  it('never passes the limits of the settings, nor an expenditure below the basal rate', () => {
    expect(controlRange(1500, 3700, 0).low).toBe(-2000);
    expect(controlRange(1500, 750, 0)).toEqual({ low: 750, high: 750 });
    expect(Object.is(controlRange(1500, 1500, 0).low, 0)).toBe(true);
  });

  it('names the goal by the side of the control, and brings its defaults only when it changes', () => {
    expect([-25, 0, 25].map(goalOfChange)).toEqual(['lose-fat', 'maintain', 'gain-muscle']);
    const moved = movedTo({ proteinRatePerKg: '2.3' }, -300, current);
    expect(moved).toEqual({ proteinRatePerKg: '2.3', goal: 'lose-fat', adjustmentKcal: '-300' });
    expect(movedTo(moved, 0, current)).toEqual({ proteinRatePerKg: '2.3' });
    expect(movedTo({}, -200, { ...current, goal: 'lose-fat', adjustmentKcal: -500 }))
      .toEqual({ adjustmentKcal: '-200' });
  });

  it('computes the pace of a week from 7,700 kcal for each kilogram', () => {
    expect(weeklyPace(-550)).toBeCloseTo(-0.5, 5);
    expect(weeklyPace(0)).toBe(0);
  });

  it('gives back the whole goal, with a factor that followed the level', () => {
    expect(wholeGoal(current)).toMatchObject({ goal: 'maintain', adjustmentKcal: 0, factor: null });
    expect(wholeGoal({ ...current, factor: 1.6, factorEdited: true }).factor).toBe(1.6);
  });

  it('draws no food for a macronutrient of zero', () => {
    expect(macroPlate({
      dayCalories: 1500, proteinGrams: 100, carbohydrateGrams: 0, fatGrams: 100, inconsistent: true,
    }).map(({ foodName }) => foodName)).toEqual(['Tofu', 'Abacate']);
  });
});
