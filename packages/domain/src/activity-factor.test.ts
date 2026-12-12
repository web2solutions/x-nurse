import { describe, expect, it } from 'bun:test';

import ActivityFactor, { activityFactorDefaults, profileActivities } from './activity-factor';

describe('ActivityFactor (008/FR-006, T-009)', () => {
  it('AC-006.1: an athlete profile with no edited factor gives 1.9', () => {
    expect(ActivityFactor.forProfile('athlete', null)).toEqual({ factor: 1.9, edited: false });
    expect(ActivityFactor.forProfile('sedentary', null)).toEqual({ factor: 1.2, edited: false });
    expect(ActivityFactor.forProfile('moderate', null)).toEqual({ factor: 1.55, edited: false });
    expect(ActivityFactor.forProfile('active', null)).toEqual({ factor: 1.725, edited: false });
    expect(activityFactorDefaults.athlete).toBe(1.9);
  });

  it('AC-006.2: a factor the member edited survives a later profile change', () => {
    const edited = ActivityFactor.edit(1.6);
    expect(edited).toEqual({ ok: true, settings: { factor: 1.6, edited: true } });
    const afterChange = ActivityFactor.forProfile('sedentary', { factor: 1.6, edited: true });
    expect(afterChange).toEqual({ factor: 1.6, edited: true });
  });

  it('an unedited factor follows a later profile change', () => {
    expect(ActivityFactor.forProfile('moderate', { factor: 1.2, edited: false })).toEqual({ factor: 1.55, edited: false });
  });

  it('AC-006.3: a factor of 0 or 3 is refused; the profile enum keeps its four levels', () => {
    expect(ActivityFactor.edit(0)).toEqual({ ok: false, reason: 'factor-out-of-range' });
    expect(ActivityFactor.edit(3)).toEqual({ ok: false, reason: 'factor-out-of-range' });
    expect(ActivityFactor.edit(-0.1).ok).toBe(false);
    expect(ActivityFactor.edit(2.5)).toEqual({ ok: true, settings: { factor: 2.5, edited: true } });
    expect(profileActivities).toEqual(['sedentary', 'moderate', 'active', 'athlete']);
  });
});
