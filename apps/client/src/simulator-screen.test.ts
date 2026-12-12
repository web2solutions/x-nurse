import { describe, expect, it } from 'bun:test';
import { calibrate, openCurve, showSimulator } from './simulator-screen';

describe('simulator', () => {
  it('shows the organization notice and no dose recommendation', () => {
    const view = showSimulator('en');
    expect(view.notice).toBe('This is organization, not a recommendation.');
    expect(view.recommendation).toBeNull();
    expect(showSimulator('pt').notice).toContain('organização');
    expect(openCurve([
      { substanceId: 'sema', active: true, halfLife: '7 d' },
      { substanceId: 'b12', active: true, halfLife: null },
    ]).included).toEqual(['sema']);
    expect(calibrate({
      value: 650,
      collectedOn: '2026-11-20',
      dosesBefore: 2,
      cycleAverage: 500,
    }).recommendation).toBeNull();
  });
});
