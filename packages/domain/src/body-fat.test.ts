import { describe, expect, it } from 'bun:test';

import BodyFatReport from './body-fat';
import BodyFatGuard, { type BodyFatInputs } from './body-fat-inputs';
import DeurenbergBodyFat from './deurenberg-body-fat';
import JacksonPollockBodyFat from './jackson-pollock-body-fat';
import NavyBodyFat from './navy-body-fat';

function inputs(patch: Partial<BodyFatInputs>): BodyFatInputs {
  return {
    sex: 'male',
    ageYears: 30,
    heightCm: 180,
    weightKg: 80,
    waistCm: null,
    neckCm: null,
    hipCm: null,
    chestMm: null,
    midaxillaryMm: null,
    tricepsMm: null,
    subscapularMm: null,
    abdomenMm: null,
    suprailiacMm: null,
    thighMm: null,
    manualPercent: null,
    ...patch,
  };
}

describe('body-fat formulas (008/FR-008, §8, T-013)', () => {
  it('AC-008.1: Deurenberg is 20.7 for a male of BMI 25 and age 30', () => {
    const given = inputs({ heightCm: 160, weightKg: 64 });
    expect(DeurenbergBodyFat.compute(given)).toBe(20.7);
    const shown = BodyFatReport.results(given);
    expect(shown.map((result) => result.formula)).toEqual(['deurenberg']);
  });

  it('AC-008.1: both Jackson-Pollock formulas are absent without skinfolds', () => {
    const given = inputs({ heightCm: 160, weightKg: 64 });
    expect(JacksonPollockBodyFat.threeSite(given)).toBeNull();
    expect(JacksonPollockBodyFat.sevenSite(given)).toBeNull();
  });

  it('AC-008.2: a female Navy without hip is absent and manual still shows', () => {
    const given = inputs({
      sex: 'female',
      waistCm: 80,
      neckCm: 32,
      hipCm: null,
      manualPercent: 18,
      heightCm: null,
      weightKg: null,
    });
    expect(NavyBodyFat.compute(given)).toBeNull();
    const shown = BodyFatReport.results(given);
    expect(shown.map((result) => result.formula)).toEqual(['manual']);
    expect(shown[0]?.percent).toBe(18);
  });

  it('computes the male Navy result when waist, neck, and height exist', () => {
    const given = inputs({ waistCm: 90, neckCm: 40 });
    const density = 1.0324 - 0.19077 * Math.log10(50) + 0.15456 * Math.log10(180);
    const expected = Math.round((495 / density - 450) * 10) / 10;
    expect(NavyBodyFat.compute(given)).toBe(expected);
  });

  it('computes the female Navy result with hip', () => {
    const given = inputs({
      sex: 'female', waistCm: 75, neckCm: 32, hipCm: 95,
    });
    const density = 1.29579 - 0.35004 * Math.log10(138) + 0.22100 * Math.log10(180);
    const expected = Math.round((495 / density - 450) * 10) / 10;
    expect(NavyBodyFat.compute(given)).toBe(expected);
  });

  it('Navy is absent when the log argument is not positive', () => {
    expect(NavyBodyFat.compute(inputs({ waistCm: 40, neckCm: 40 }))).toBeNull();
    expect(NavyBodyFat.compute(inputs({
      sex: 'female', waistCm: 60, neckCm: 30, hipCm: 30,
    }))).toBeNull();
  });

  it('AC-008.3: sex other shows only the manual result', () => {
    const given = inputs({
      sex: 'other', manualPercent: 18, waistCm: 90, neckCm: 40,
    });
    const shown = BodyFatReport.results(given);
    expect(shown.map((result) => result.formula)).toEqual(['manual']);
    expect(DeurenbergBodyFat.compute(given)).toBeNull();
    expect(NavyBodyFat.compute(given)).toBeNull();
    expect(JacksonPollockBodyFat.threeSite(given)).toBeNull();
    expect(JacksonPollockBodyFat.sevenSite(given)).toBeNull();
  });

  it('a manual value outside 0 to 100 is refused, and the bounds are inclusive', () => {
    const bare = { heightCm: null, weightKg: null };
    expect(BodyFatReport.results(inputs({ ...bare, manualPercent: -1 }))).toEqual([]);
    expect(BodyFatReport.results(inputs({ ...bare, manualPercent: 101 }))).toEqual([]);
    const zero = BodyFatReport.results(inputs({ ...bare, manualPercent: 0 }));
    expect(zero.map((r) => r.percent)).toEqual([0]);
    const hundred = BodyFatReport.results(inputs({ ...bare, manualPercent: 100 }));
    expect(hundred.map((r) => r.percent)).toEqual([100]);
  });

  it('a formula result below 0 or above 100 is absent, not clamped', () => {
    const wild = inputs({ waistCm: 300, neckCm: 10, heightCm: 150 });
    expect(NavyBodyFat.compute(wild)).toBeNull();
  });

  it('Jackson-Pollock 3-site and 7-site follow the sex-specific equations', () => {
    const male3 = inputs({ chestMm: 10, abdomenMm: 20, thighMm: 15 });
    const sum3 = 45;
    const density3 = 1.10938 - 0.0008267 * sum3 + 0.0000016 * sum3 * sum3 - 0.0002574 * 30;
    const expected3 = Math.round(((495 / density3) - 450) * 10) / 10;
    expect(JacksonPollockBodyFat.threeSite(male3)).toBe(expected3);
    const female3 = inputs({
      sex: 'female', tricepsMm: 15, suprailiacMm: 12, thighMm: 20,
    });
    const sumF = 47;
    const densityF = 1.0994921 - 0.0009929 * sumF + 0.0000023 * sumF * sumF - 0.0001392 * 30;
    const expectedF = Math.round(((495 / densityF) - 450) * 10) / 10;
    expect(JacksonPollockBodyFat.threeSite(female3)).toBe(expectedF);
    const allSites = {
      chestMm: 10,
      midaxillaryMm: 12,
      tricepsMm: 11,
      subscapularMm: 13,
      abdomenMm: 20,
      suprailiacMm: 14,
      thighMm: 15,
    };
    const sum7 = 95;
    const density7 = 1.112 - 0.00043499 * sum7 + 0.00000055 * sum7 * sum7 - 0.00028826 * 30;
    const expected7 = Math.round(((495 / density7) - 450) * 10) / 10;
    expect(JacksonPollockBodyFat.sevenSite(inputs(allSites))).toBe(expected7);
    const density7F = 1.097 - 0.00046971 * sum7 + 0.00000056 * sum7 * sum7 - 0.00012828 * 30;
    expect(JacksonPollockBodyFat.sevenSite(inputs({ sex: 'female', ...allSites }))).toBe(Math.round((495 / density7F - 450) * 10) / 10);
  });

  it('AC-008.4: each result and each lean mass is labeled with its formula; none is the true one', () => {
    const given = inputs({ waistCm: 90, neckCm: 40 });
    const shown = BodyFatReport.results(given);
    expect(shown.length).toBe(2);
    shown.forEach((result) => {
      expect(['us-navy', 'deurenberg']).toContain(result.formula);
      expect(result.leanMassKg).not.toBeNull();
      expect('primary' in result).toBe(false);
      expect('accurate' in result).toBe(false);
    });
    const navyShown = shown.find((result) => result.formula === 'us-navy');
    const expected = 80 * (1 - (navyShown?.percent ?? 0) / 100);
    expect(navyShown?.leanMassKg).toBe(Math.round(expected * 10) / 10);
  });

  it('lean mass is absent when weight is missing', () => {
    const shown = BodyFatReport.results(inputs({ waistCm: 90, neckCm: 40, weightKg: null }));
    const navyShown = shown.find((result) => result.formula === 'us-navy');
    expect(navyShown?.percent).not.toBeNull();
    expect(navyShown?.leanMassKg).toBeNull();
  });

  it('a formula with a missing input is absent and fills no gap of another', () => {
    expect(DeurenbergBodyFat.compute(inputs({ ageYears: null }))).toBeNull();
    expect(DeurenbergBodyFat.compute(inputs({ heightCm: null }))).toBeNull();
    expect(DeurenbergBodyFat.compute(inputs({ weightKg: null }))).toBeNull();
    expect(NavyBodyFat.compute(inputs({ waistCm: 90 }))).toBeNull();
    expect(JacksonPollockBodyFat.sevenSite(inputs({ chestMm: 10 }))).toBeNull();
  });

  it('a female Navy without a hip is absent even when height, waist, and neck exist', () => {
    expect(NavyBodyFat.compute(inputs({
      sex: 'female', waistCm: 80, neckCm: 32, hipCm: null,
    }))).toBeNull();
  });

  it('a female Navy is absent when waist plus hip do not exceed the neck', () => {
    expect(NavyBodyFat.compute(inputs({
      sex: 'female', waistCm: 40, neckCm: 60, hipCm: 20,
    }))).toBeNull();
  });

  it('a non-positive density is absent, never a number', () => {
    expect(BodyFatGuard.shown(0, true)).toBeNull();
    expect(BodyFatGuard.shown(-1.5, true)).toBeNull();
  });
});
