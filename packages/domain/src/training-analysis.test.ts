import { describe, expect, it } from 'bun:test';
import TrainingAnalysis, { type AnalysisSession, type AnalysisSet } from './training-analysis';

const set = (
  exerciseName: string,
  loadKg: number,
  reps: number,
  patch: Partial<AnalysisSet> = {},
): AnalysisSet => ({
  exerciseName,
  primaryMuscle: 'chest',
  pattern: 'horizontal-push',
  loadKg,
  reps,
  kind: 'work',
  rpe: 8,
  measure: 'load',
  ...patch,
});

const session = (localDay: string, sets: AnalysisSet[]): AnalysisSession => ({ localDay, sets });

describe('TrainingAnalysis weeks (016/FR-015, FR-016)', () => {
  it('starts weeks on Monday and builds whole-week periods', () => {
    expect(TrainingAnalysis.weekStart('2026-12-18')).toBe('2026-12-14');
    expect(TrainingAnalysis.weekStart('2026-12-14')).toBe('2026-12-14');
    expect(TrainingAnalysis.weekStart('2026-12-20')).toBe('2026-12-14');
    expect(TrainingAnalysis.period('2026-12-18', 4))
      .toEqual({ from: '2026-11-23', to: '2026-12-20' });
  });

  it('AC-016.1: a week with no session is a gap and stays out of the average', () => {
    const period = TrainingAnalysis.period('2026-12-18', 3);
    const sessions = [
      session('2026-11-30', [set('Supino reto', 100, 5)]),
      session('2026-12-02', [
        set('Supino reto', 100, 5), set('Supino reto', 20, 10, { kind: 'warm-up' }),
      ]),
      session('2026-12-16', [
        set('Agachamento', 120, 5, { primaryMuscle: 'legs', pattern: 'squat', rpe: null }),
      ]),
      session('2026-11-01', [set('Fora', 1, 1)]),
    ];
    const weeks = TrainingAnalysis.weeks(sessions, period);
    expect(weeks.map((row) => row.sessions)).toEqual([2, 0, 1]);
    expect(weeks[1]).toEqual({
      weekStart: '2026-12-07',
      sessions: 0,
      tonnageKg: null,
      workSets: null,
      meanRpe: null,
      setsByMuscle: null,
    });
    expect(weeks[0]).toMatchObject({
      tonnageKg: 1000, workSets: 2, meanRpe: 8, setsByMuscle: { chest: 2 },
    });
    expect(weeks[2]).toMatchObject({ meanRpe: null, setsByMuscle: { legs: 1 } });
    expect(TrainingAnalysis.meanOverWeeks(weeks, (row) => row.sessions)).toBe(1.5);
    expect(TrainingAnalysis.meanOverWeeks([], (row) => row.sessions)).toBeNull();
    expect(TrainingAnalysis.inPeriod(sessions, period)).toHaveLength(3);
  });

  it('leaves a set with no muscle out of the muscle count', () => {
    const [week] = TrainingAnalysis.weeks(
      [session('2026-12-14', [set('Livre', 10, 10, { primaryMuscle: null })])],
      { from: '2026-12-14', to: '2026-12-20' },
    );
    expect(week?.setsByMuscle).toEqual({});
  });
});

describe('TrainingAnalysis trends and records (016/FR-015)', () => {
  const history = [
    session('2026-12-01', [set('Supino reto', 100, 5), set('supino  reto', 90, 10)]),
    session('2026-12-03', [set('Supino reto', 105, 5), set('Supino reto', 0, 0)]),
    session('2026-12-05', [
      set('Supino reto', 100, 5), set('Remada', 80, 8, { pattern: 'horizontal-pull' }),
    ]),
  ];

  it('keeps the best estimate and load of each session, per exercise', () => {
    const [bench, row] = TrainingAnalysis.trends(history);
    expect(bench?.exerciseName).toBe('Supino reto');
    expect(bench?.points).toEqual([
      { localDay: '2026-12-01', estimateKg: 120, bestLoadKg: 100 },
      { localDay: '2026-12-03', estimateKg: 122.5, bestLoadKg: 105 },
      { localDay: '2026-12-05', estimateKg: 116.7, bestLoadKg: 100 },
    ]);
    expect(bench?.bestEstimateKg).toBe(122.5);
    expect(row?.points).toHaveLength(1);
  });

  it('marks a record only when an earlier best is beaten', () => {
    expect(TrainingAnalysis.records(TrainingAnalysis.trends(history))).toEqual([
      {
        localDay: '2026-12-03', exerciseName: 'Supino reto', measure: 'load', estimateKg: 122.5,
      },
    ]);
  });

  it('AC-024.1: reads body-weight records in reps and never as an estimated 1RM', () => {
    const pullUp = (reps: number) => set('Barra fixa', 58, reps, {
      measure: 'reps', primaryMuscle: 'back', pattern: 'vertical-pull',
    });
    const sessions = [
      session('2026-12-01', [pullUp(8), pullUp(6)]),
      session('2026-12-03', [pullUp(10), set('Barra fixa', 0, 12, { kind: 'warm-up', measure: 'reps' })]),
      session('2026-12-05', [pullUp(9)]),
      session('2026-12-07', [pullUp(11)]),
    ];
    const trends = TrainingAnalysis.trends(sessions);
    expect(trends).toEqual([]);
    expect(TrainingAnalysis.records(trends, sessions)).toEqual([
      {
        localDay: '2026-12-07', exerciseName: 'Barra fixa', measure: 'reps', reps: 11,
      },
      {
        localDay: '2026-12-03', exerciseName: 'Barra fixa', measure: 'reps', reps: 10,
      },
    ]);
  });
});

describe('TrainingAnalysis facts (016/FR-017)', () => {
  const weeks = (sessions: AnalysisSession[]) => TrainingAnalysis.weeks(
    sessions,
    { from: '2026-11-30', to: '2026-12-13' },
  );

  it('AC-017.1: names a plateau with the number of sessions without a rise', () => {
    const sessions = [100, 102.5, 102.5, 102.5, 100].map((load, index) => (
      session(`2026-12-0${index + 1}`, [set('Supino reto', load, 5)])
    ));
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: null, plannedPerWeek: null,
    });
    expect(facts).toContainEqual({
      kind: 'plateau', exerciseName: 'Supino reto', sessions: 3, bestKg: 119.6,
    });
  });

  it('prefers a regression of 5% or more over a plateau', () => {
    const sessions = [100, 100, 100, 90].map((load, index) => (
      session(`2026-12-0${index + 1}`, [set('Supino reto', load, 5)])
    ));
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: null, plannedPerWeek: null,
    });
    expect(facts.filter((fact) => fact.kind === 'plateau')).toEqual([]);
    expect(facts).toContainEqual({
      kind: 'regression',
      exerciseName: 'Supino reto',
      latestKg: 105,
      bestKg: 116.7,
      dropPercent: 10,
    });
  });

  it('says nothing about progress with one session or a steady rise', () => {
    const rising = [100, 102.5, 105, 107.5].map((load, index) => (
      session(`2026-12-0${index + 1}`, [set('Supino reto', load, 5)])
    ));
    const facts = TrainingAnalysis.facts({
      sessions: rising, weeks: weeks(rising), goal: null, plannedPerWeek: null,
    });
    expect(facts.map((fact) => fact.kind)).toEqual(['balance']);
    expect(TrainingAnalysis.facts({
      sessions: [], weeks: [], goal: null, plannedPerWeek: null,
    })).toEqual([]);
  });

  it('measures push and pull, upper and lower, and flags an uneven split', () => {
    const sessions = [session('2026-12-01', [
      set('Supino reto', 100, 5), set('Supino reto', 100, 5), set('Desenvolvimento', 50, 5, {
        pattern: 'vertical-push', primaryMuscle: 'shoulders',
      }),
      set('Remada', 80, 8, { pattern: 'horizontal-pull', primaryMuscle: 'back' }),
      set('Agachamento', 100, 5, { pattern: 'squat', primaryMuscle: 'legs' }),
    ])];
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: null, plannedPerWeek: null,
    });
    expect(facts).toContainEqual({
      kind: 'balance',
      push: 3,
      pull: 1,
      upper: 4,
      lower: 1,
      pushPerPull: 3,
      upperPerLower: 4,
      uneven: true,
    });
    const onlyPush = [session('2026-12-01', [set('Supino reto', 100, 5)])];
    expect(TrainingAnalysis.facts({
      sessions: onlyPush, weeks: weeks(onlyPush), goal: null, plannedPerWeek: null,
    }))
      .toContainEqual({
        kind: 'balance',
        push: 1,
        pull: 0,
        upper: 1,
        lower: 0,
        pushPerPull: null,
        upperPerLower: null,
        uneven: false,
      });
  });

  it('judges no progress on an exercise without load', () => {
    const sessions = [0, 0, 0, 0].map((load, index) => (
      session(`2026-12-0${index + 1}`, [set('Prancha', load, 1)])
    ));
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: null, plannedPerWeek: null,
    });
    expect(facts.filter((fact) => fact.kind === 'regression' || fact.kind === 'plateau'))
      .toEqual([]);
  });

  it('counts at most the planned sessions of each week toward consistency', () => {
    const sessions = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']
      .map((day) => session(day, [set('Supino reto', 100, 5)]));
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: null, plannedPerWeek: 2,
    });
    expect(facts).toContainEqual({
      kind: 'consistency', done: 2, planned: 4, percent: 50,
    });
  });

  it('lists muscles below the goal range over weeks with sessions, and consistency', () => {
    const sessions = [session('2026-12-01', [set('Supino reto', 100, 5)])];
    const facts = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: 'hypertrophy', plannedPerWeek: 3,
    });
    expect(facts).toContainEqual({
      kind: 'below-range', muscle: 'chest', meanSets: 1, low: 10,
    });
    expect(facts).toContainEqual({
      kind: 'below-range', muscle: 'legs', meanSets: 0, low: 10,
    });
    expect(facts).toContainEqual({
      kind: 'consistency', done: 1, planned: 6, percent: 17,
    });
    const mobility = TrainingAnalysis.facts({
      sessions, weeks: weeks(sessions), goal: 'mobility', plannedPerWeek: null,
    });
    expect(mobility.some((fact) => fact.kind === 'below-range')).toBe(false);
  });
});
