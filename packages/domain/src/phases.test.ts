import { describe, expect, it } from 'bun:test';
import { currentPhaseDose } from './phases';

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
});
