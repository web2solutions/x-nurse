import { describe, expect, it } from 'bun:test';
import { currentPhase, currentPhaseDose } from './phases';

const phases = [
  { dose: '0.25 mg', endAfterDoses: 4, endOn: null },
  { dose: '0.5 mg', endAfterDoses: null, endOn: '2026-12-31' },
];

describe('titration phases', () => {
  it('uses the dose of the current phase', () => {
    expect(currentPhaseDose([], 0, '2026-11-29')).toBeNull();
    expect(currentPhaseDose(phases, 1, '2026-11-29')).toBe('0.25 mg');
    expect(currentPhaseDose(phases, 4, '2026-11-29')).toBe('0.5 mg');
    expect(currentPhaseDose(phases, 4, '2027-01-02')).toBe('0.25 mg');
    expect(currentPhaseDose(phases.slice(0, 1), 4, '2026-11-29')).toBe('0.25 mg');
  });

  it('returns the ruling phase, independent of the dose type', () => {
    const numbered = [
      { doseMg: 0.25, endAfterDoses: 4, endOn: null },
      { doseMg: 0.5, endAfterDoses: null, endOn: '2026-12-31' },
    ];
    expect(currentPhase([], 0, '2026-11-29')).toBeNull();
    expect(currentPhase(numbered, 1, '2026-11-29')).toEqual(numbered[0]!);
    expect(currentPhase(numbered, 4, '2026-11-29')).toEqual(numbered[1]!);
    expect(currentPhase(numbered, 4, '2027-01-02')).toEqual(numbered[0]!);
    expect(currentPhase(numbered.slice(0, 1), 4, '2026-11-29')).toEqual(numbered[0]!);
  });
});
