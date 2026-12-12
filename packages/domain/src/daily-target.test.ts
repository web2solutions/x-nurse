import { describe, expect, it } from 'bun:test';

import DailyTarget, { goalPresets } from './daily-target';

describe('DailyTarget (008/FR-007, T-011)', () => {
  it('AC-007.1: basal 1780, factor 1.2, lose fat gives 1636 / 176.0 / 45.4 / 130.8', () => {
    const result = DailyTarget.compute({
      basalRate: 1780.0,
      factor: 1.2,
      settings: DailyTarget.settingsForGoal('lose-fat'),
      weightKg: 80,
    });
    expect(result).toEqual({
      dayCalories: 1636,
      proteinGrams: 176.0,
      fatGrams: 45.4,
      carbohydrateGrams: 130.8,
      inconsistent: false,
    });
  });

  it('choosing a goal sets its defaults (FR-007)', () => {
    expect(goalPresets['lose-fat']).toEqual({ adjustmentKcal: -500, proteinRatePerKg: 2.2, fatShare: 0.25 });
    expect(goalPresets.maintain).toEqual({
      adjustmentKcal: 0, proteinRatePerKg: 1.8, fatShare: 0.30,
    });
    expect(goalPresets['gain-muscle']).toEqual({ adjustmentKcal: 300, proteinRatePerKg: 2.0, fatShare: 0.25 });
    expect(DailyTarget.settingsForGoal('maintain')).toEqual({
      goal: 'maintain', adjustmentKcal: 0, proteinRatePerKg: 1.8, fatShare: 0.30,
    });
  });

  it('AC-007.2: a negative carbohydrate energy is clamped to 0 and marked inconsistent', () => {
    const settings = DailyTarget.editFatShare(DailyTarget.settingsForGoal('lose-fat'), 0.9);
    const result = DailyTarget.compute({
      basalRate: 1780.0, factor: 1.2, settings, weightKg: 80,
    });
    expect(result.carbohydrateGrams).toBe(0);
    expect(result.inconsistent).toBe(true);
  });

  it('AC-007.3: an edited adjustment remains when the goal is not changed again', () => {
    const settings = DailyTarget.editAdjustment(DailyTarget.settingsForGoal('lose-fat'), -300);
    const result = DailyTarget.compute({
      basalRate: 1780.0, factor: 1.2, settings, weightKg: 80,
    });
    expect(result.dayCalories).toBe(1836);
    expect(settings.adjustmentKcal).toBe(-300);
    expect(settings.proteinRatePerKg).toBe(2.2);
  });

  it('rounds day calories to the nearest integer, halves away from zero', () => {
    const result = DailyTarget.compute({
      basalRate: 1000.5, factor: 1, settings: DailyTarget.settingsForGoal('maintain'), weightKg: 60,
    });
    expect(result.dayCalories).toBe(1001);
    const negative = DailyTarget.compute({
      basalRate: 1000.5,
      factor: 1,
      settings: DailyTarget.editAdjustment(DailyTarget.settingsForGoal('maintain'), -2000.5),
      weightKg: 60,
    });
    expect(negative.dayCalories).toBe(-1000);
  });

  it('an edited protein rate changes only the protein grams', () => {
    const settings = DailyTarget.editProteinRate(DailyTarget.settingsForGoal('maintain'), 2.0);
    expect(settings.proteinRatePerKg).toBe(2.0);
    const result = DailyTarget.compute({
      basalRate: 1780.0, factor: 1.2, settings, weightKg: 80,
    });
    expect(result.proteinGrams).toBe(160.0);
    expect(result.dayCalories).toBe(2136);
  });
});
