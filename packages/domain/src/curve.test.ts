import { describe, expect, it } from 'bun:test';
import { ConcentrationCurve, exclusionReason } from './curve';

describe('curve', () => {
  it('draws only cycles with a half-life and places a calibration point', () => {
    expect(new ConcentrationCurve([
      { substanceId: 'sema', active: true, halfLife: '7 d' },
      { substanceId: 'b12', active: true, halfLife: null },
    ]).entries()).toEqual({
      included: ['sema'],
      excluded: [{ substanceId: 'b12', reason: exclusionReason }],
    });
    expect(ConcentrationCurve.calibrate({
      value: 650,
      collectedOn: '2026-11-20',
      dosesBefore: 2,
      cycleAverage: 500,
    })).toEqual({
      value: 650,
      collectedOn: '2026-11-20',
      model: 650,
      recommendation: null,
    });
    expect(ConcentrationCurve.calibrate({
      value: 650,
      collectedOn: '2026-11-20',
      dosesBefore: 0,
      cycleAverage: 500,
    }).model).toBe(500);
  });
});
