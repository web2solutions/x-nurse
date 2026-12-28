import { describe, expect, test } from 'bun:test';
import { assessmentNames, passwordCopy, scaleNames } from './copy';

describe('033 professional copy tables', () => {
  test('033/AC-009.1 speaks hunger, energy, digestion, and password strength', () => {
    expect(scaleNames.hunger.name.length).toBeGreaterThan(0);
    expect(scaleNames.hunger.levels).toHaveLength(5);
    expect(scaleNames.energy.name.length).toBeGreaterThan(0);
    expect(scaleNames.energy.levels).toHaveLength(5);
    expect(scaleNames.digestion.name.length).toBeGreaterThan(0);
    expect(scaleNames.digestion.levels).toHaveLength(5);
    expect(passwordCopy.show.length).toBeGreaterThan(0);
    expect(passwordCopy.hide.length).toBeGreaterThan(0);
    expect(passwordCopy.strength.length).toBeGreaterThan(0);
    expect(passwordCopy.levels.danger.length).toBeGreaterThan(0);
    expect(passwordCopy.levels.accent.length).toBeGreaterThan(0);
    expect(passwordCopy.levels.success.length).toBeGreaterThan(0);
    expect(assessmentNames.reason.length).toBeGreaterThan(0);
  });
});
