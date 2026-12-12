import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { guideInsightsSchema } from '@x-nurse/contracts';
import { InsightsModel } from './insights-model';

const fixture = JSON.parse(readFileSync(
  new URL('../../../seed/fixtures/guide-insights-demo.json', import.meta.url),
  'utf8',
)) as Record<string, unknown>;
const demo = guideInsightsSchema.parse(fixture['composto-demo']);
const empty = guideInsightsSchema.parse({});

describe('guide v4 insights model (fictitious fixture)', () => {
  it('labels areas, evidence bases and tiers in Portuguese', () => {
    expect(InsightsModel.area('fatLoss')).toBe('Perda de gordura');
    expect(InsightsModel.basis('in-vitro')).toBe('Estudo in vitro');
    expect(InsightsModel.tier('contraindication')).toBe('Não usar quando');
  });

  it('formats hours as minutes, hours or days', () => {
    expect(InsightsModel.hours(0.5)).toBe('30 min');
    expect(InsightsModel.hours(10)).toBe('10 h');
    expect(InsightsModel.hours(144)).toBe('6 dias');
  });

  it('lists only published PK figures, marking the professional ones', () => {
    const rows = InsightsModel.pk(demo.pk);
    expect(rows.map((row) => row.key)).toEqual(['halfLife', 'duration', 'tmax', 'bio', 'mass']);
    expect(rows.filter((row) => !row.pro).map((row) => row.value)).toEqual(['10 h', '24 h']);
    expect(InsightsModel.pk(null)).toEqual([]);
    const partial = guideInsightsSchema.parse({ pk: { halfLifeHours: 2 } });
    expect(InsightsModel.pk(partial.pk)).toHaveLength(1);
  });

  it('sorts effects and incidence, with excess over placebo', () => {
    expect(InsightsModel.effects(demo.effects)[0]?.score).toBe(8);
    const rows = InsightsModel.incidence(demo.sideEffects);
    expect(rows.map((row) => row.drug)).toEqual([30, 15, 4]);
    expect(rows[0]?.excess).toBe(20);
    const noPlacebo = guideInsightsSchema.parse({ sideEffects: [{ name: 'X', tier: 'common', incidencePct: 5 }] });
    expect(InsightsModel.incidence(noPlacebo.sideEffects)[0]?.excess).toBeNull();
  });

  it('groups side effects by tier without empty tiers', () => {
    expect(InsightsModel.tiers(demo.sideEffects).map((group) => group.tier))
      .toEqual(['common', 'uncommon', 'rare', 'contraindication']);
    expect(InsightsModel.tiers(empty.sideEffects)).toEqual([]);
  });

  it('builds one ladder scale only when units match', () => {
    const scale = InsightsModel.ladderScale(demo.doseLadder);
    expect(scale).toEqual({ min: 1, max: 8, unit: 'mg' });
    expect(InsightsModel.position(4.5, scale!)).toBeCloseTo(0.5);
    expect(InsightsModel.position(3, { min: 3, max: 3 })).toBe(1);
    expect(InsightsModel.ladderScale([])).toBeNull();
    const mixed = guideInsightsSchema.parse({
      doseLadder: [
        {
          level: 'low', min: 1, max: 2, unit: 'mg', frequency: 'f', note: null,
        },
        {
          level: 'high', min: 1, max: 2, unit: 'mcg', frequency: 'f', note: null,
        },
      ],
    });
    expect(InsightsModel.ladderScale(mixed.doseLadder)).toBeNull();
  });

  it('closes titration steps and reads the step and onset of a week', () => {
    const total = InsightsModel.weeks(demo);
    expect(total).toBe(16);
    const steps = InsightsModel.steps(demo.titration, total);
    expect(steps.at(-1)).toMatchObject({ from: 9, to: 16, dose: 4 });
    expect(InsightsModel.stepAt(steps, 6)?.dose).toBe(2);
    expect(InsightsModel.stepAt(steps, 0)).toBeNull();
    expect(InsightsModel.steps(demo.titration, 4)).toHaveLength(1);
    expect(InsightsModel.onsetAt(demo.onset, 13).map((row) => row.effect)).toEqual(['Platô fictício']);
    expect(InsightsModel.weeks(empty)).toBe(4);
  });

  it('projects a published arm without extrapolating past the trial', () => {
    const doses = InsightsModel.projectionDoses(demo.projection);
    expect(doses.map((dose) => dose.dose)).toEqual([1, 2]);
    expect(InsightsModel.projectionDoses(null)).toEqual([]);
    const repeated = guideInsightsSchema.parse({
      projection: {
        metric: 'weightPct',
        basisTrial: 't',
        points: [{
          dose: 1, unit: 'mg', week: 12, value: -2,
        }, {
          dose: 1, unit: 'mg', week: 24, value: -4,
        },
        {
          dose: 1, unit: 'mg', week: 6, value: -1,
        }],
      },
    });
    expect(InsightsModel.projectionDoses(repeated.projection)[0]?.week).toBe(24);
    const arm = doses[1]!;
    expect(InsightsModel.project(arm, 24)).toBeCloseTo(-10);
    expect(InsightsModel.project(arm, 99)).toBeCloseTo(-10);
    expect(InsightsModel.project(arm, -3)).toBeCloseTo(0);
    expect(InsightsModel.project(arm, 12)).toBeLessThan(0);
    expect(InsightsModel.project(arm, 12)).toBeGreaterThan(-10);
    expect(InsightsModel.weightAfter(100, -10)).toBe(90);
  });

  it('scales trials and formats synergy multipliers', () => {
    expect(InsightsModel.trialScale(demo.trials[0]!)).toBe(10);
    expect(InsightsModel.multiplier(1.2)).toBe('+20%');
    expect(InsightsModel.multiplier(0.9)).toBe('-10%');
    expect(InsightsModel.multiplier(null)).toBe('—');
    expect(InsightsModel.num(1.234)).toBe('1,23');
  });

  it('tells whether a block has anything to show', () => {
    expect(InsightsModel.any(demo)).toBe(true);
    expect(InsightsModel.any(empty)).toBe(false);
    expect(InsightsModel.any(undefined)).toBe(false);
  });
});
