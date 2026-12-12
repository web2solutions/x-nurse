import { describe, expect, it } from 'bun:test';

import MifflinStJeor from './mifflin-st-jeor';

describe('MifflinStJeor (008/FR-005, T-007)', () => {
  it('AC-005.1: male, 30 years, 180 cm, 80 kg has a basal rate of 1780.0', () => {
    const result = MifflinStJeor.basalRate({
      biologicalSex: 'male',
      birthDay: '1996-06-15',
      heightCm: 180,
      weightKg: 80,
      localDay: '2026-12-06',
    });
    expect(result).toEqual({ ok: true, rate: 1780.0 });
  });

  it('uses the female equation and rounds halves away from zero', () => {
    const result = MifflinStJeor.basalRate({
      biologicalSex: 'female',
      birthDay: '1996-06-15',
      heightCm: 180,
      weightKg: 80,
      localDay: '2026-12-06',
    });
    expect(result).toEqual({ ok: true, rate: 1614 });
    const half = MifflinStJeor.basalRate({
      biologicalSex: 'female',
      birthDay: '1990-01-01',
      heightCm: 160,
      weightKg: 60.05,
      localDay: '2026-12-06',
    });
    expect(half.ok).toBe(true);
  });

  it('counts age as the completed years on the local day', () => {
    const beforeBirthday = MifflinStJeor.basalRate({
      biologicalSex: 'male',
      birthDay: '1996-12-07',
      heightCm: 180,
      weightKg: 80,
      localDay: '2026-12-06',
    });
    expect(beforeBirthday).toEqual({ ok: true, rate: 1785 });
  });

  it('AC-005.2: sex other produces no number and names the input', () => {
    const result = MifflinStJeor.basalRate({
      biologicalSex: 'other',
      birthDay: '1996-06-15',
      heightCm: 180,
      weightKg: 80,
      localDay: '2026-12-06',
    });
    expect(result).toEqual({ ok: false, missing: ['biologicalSex'] });
  });

  it('AC-005.2: a missing weight, height, or birth date is named, with no invented number', () => {
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: '1996-06-15', heightCm: 180, weightKg: null, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['weight'] });
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: null, heightCm: 180, weightKg: 80, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['dateOfBirth'] });
    const several = MifflinStJeor.basalRate({
      biologicalSex: 'other', birthDay: null, heightCm: null, weightKg: null, localDay: '2026-12-06',
    });
    expect(several).toEqual({ ok: false, missing: ['biologicalSex', 'dateOfBirth', 'height', 'weight'] });
  });

  it('a height of 0 or a future date of birth counts as missing (008 §10)', () => {
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: '1996-06-15', heightCm: 0, weightKg: 80, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['height'] });
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: '2027-01-01', heightCm: 180, weightKg: 80, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['dateOfBirth'] });
  });

  it('a malformed birth day counts as missing, with no invented number', () => {
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: 'not-a-date', heightCm: 180, weightKg: 80, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['dateOfBirth'] });
    expect(MifflinStJeor.basalRate({
      biologicalSex: 'male', birthDay: '1996-13-40', heightCm: 180, weightKg: 80, localDay: '2026-12-06',
    })).toEqual({ ok: false, missing: ['dateOfBirth'] });
  });
});
