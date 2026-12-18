import Epley from './epley';
import ExerciseName from './exercise-name';
import {
  goalRules, muscles, type Goal, type Pattern,
} from './training-plan';

/**
 * Evolution and performance readings (016/FR-015, FR-016, FR-017). Every number comes from the
 * member's completed sets; a week with no session is a gap, never zero, and stays out of every
 * average. A reading is a calculated fact, never a diagnosis.
 */

export type AnalysisSet = {
  exerciseName: string;
  primaryMuscle: string | null;
  pattern: Pattern | null;
  loadKg: number;
  reps: number;
  kind: 'work' | 'warm-up' | 'drop' | 'failure';
  rpe: number | null;
  /**
   * How progress is read (016/FR-024): `load` for exercises moved with external weight, `reps`
   * for body-weight, band, and assisted exercises, which never yield an estimated 1RM.
   */
  measure: 'load' | 'reps';
};

export type AnalysisSession = { localDay: string; sets: readonly AnalysisSet[] };

export type Period = { from: string; to: string };

export type WeekRow = {
  weekStart: string;
  sessions: number;
  /** Null when the week has no session: a gap. */
  tonnageKg: number | null;
  workSets: number | null;
  meanRpe: number | null;
  setsByMuscle: Record<string, number> | null;
};

export type TrendPoint = { localDay: string; estimateKg: number; bestLoadKg: number };

export type ExerciseTrend = {
  exerciseName: string;
  points: TrendPoint[];
  bestEstimateKg: number;
};

export type RecordMoment =
  | { localDay: string; exerciseName: string; measure: 'load'; estimateKg: number }
  | { localDay: string; exerciseName: string; measure: 'reps'; reps: number };

export type Fact =
  | { kind: 'plateau'; exerciseName: string; sessions: number; bestKg: number }
  | {
    kind: 'regression'; exerciseName: string; latestKg: number; bestKg: number;
    dropPercent: number;
  }
  | {
    kind: 'balance'; push: number; pull: number; upper: number; lower: number;
    pushPerPull: number | null; upperPerLower: number | null; uneven: boolean;
  }
  | { kind: 'below-range'; muscle: string; meanSets: number; low: number }
  | { kind: 'consistency'; done: number; planned: number; percent: number };

const DAY_MS = 24 * 60 * 60 * 1000;
const upperMuscles = ['chest', 'back', 'shoulders', 'arms'];
const pushPatterns = ['horizontal-push', 'vertical-push'];
const pullPatterns = ['horizontal-pull', 'vertical-pull'];
const lowerMuscles = ['legs', 'glutes'];

const dayValue = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const dayText = (value: number): string => new Date(value).toISOString().slice(0, 10);
const round = (value: number, places = 1): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};
const counts = (set: AnalysisSet): boolean => set.kind !== 'warm-up';
const ratio = (top: number, bottom: number): number | null => (
  bottom === 0 ? null : round(top / bottom, 2)
);
const mean = (values: readonly number[]): number | null => (
  values.length === 0 ? null : round(values.reduce((sum, value) => sum + value, 0) / values.length)
);
const outside = (value: number | null): boolean => value !== null && (value > 1.5 || value < 0.67);

export default class TrainingAnalysis {
  /** The Monday that starts the week of a day. */
  static weekStart(day: string): string {
    const value = dayValue(day);
    const weekday = (new Date(value).getUTCDay() + 6) % 7;
    return dayText(value - weekday * DAY_MS);
  }

  /** The period that ends on a day and spans a number of weeks, whole weeks only. */
  static period(today: string, weeks: number): Period {
    const end = dayValue(TrainingAnalysis.weekStart(today)) + 6 * DAY_MS;
    return { from: dayText(end - (weeks * 7 - 1) * DAY_MS), to: dayText(end) };
  }

  static inPeriod<T extends AnalysisSession>(sessions: readonly T[], period: Period): T[] {
    return sessions.filter((session) => TrainingAnalysis.#within(session.localDay, period));
  }

  /** One row per week of the period, gaps included (FR-016). */
  static weeks(sessions: readonly AnalysisSession[], period: Period): WeekRow[] {
    const rows: WeekRow[] = [];
    for (let start = dayValue(TrainingAnalysis.weekStart(period.from));
      start <= dayValue(period.to); start += 7 * DAY_MS) {
      const weekStart = dayText(start);
      const week = sessions.filter((session) => (
        TrainingAnalysis.weekStart(session.localDay) === weekStart
        && TrainingAnalysis.#within(session.localDay, period)
      ));
      rows.push(TrainingAnalysis.#week(weekStart, week));
    }
    return rows;
  }

  /** The mean of a weekly number over the weeks that have sessions; null with none. */
  static meanOverWeeks(
    rows: readonly WeekRow[],
    pick: (row: WeekRow) => number | null,
  ): number | null {
    const values = rows.filter((row) => row.sessions > 0).map(pick)
      .filter((value): value is number => value !== null);
    return mean(values);
  }

  /** The best Epley estimate and load of each session, per exercise (FR-015). */
  static trends(sessions: readonly AnalysisSession[]): ExerciseTrend[] {
    const byExercise = new Map<string, { name: string; points: TrendPoint[] }>();
    [...sessions].sort((left, right) => left.localDay.localeCompare(right.localDay))
      .forEach((session) => {
        const best = new Map<string, TrendPoint & { name: string }>();
        session.sets.filter((set) => counts(set) && set.measure === 'load').forEach((set) => {
          const estimate = Epley.estimate(set.loadKg, set.reps);
          if (estimate === null) return;
          const key = ExerciseName.normalize(set.exerciseName);
          const current = best.get(key);
          best.set(key, {
            name: current?.name ?? set.exerciseName,
            localDay: session.localDay,
            estimateKg: Math.max(current?.estimateKg ?? 0, estimate),
            bestLoadKg: Math.max(current?.bestLoadKg ?? 0, set.loadKg),
          });
        });
        best.forEach(({ name, ...point }, key) => {
          const entry = byExercise.get(key) ?? { name, points: [] };
          entry.points.push(point);
          byExercise.set(key, entry);
        });
      });
    return [...byExercise.values()]
      .map(({ name, points }) => ({
        exerciseName: name,
        points,
        bestEstimateKg: Math.max(...points.map((point) => point.estimateKg)),
      }))
      .sort((left, right) => right.points.length - left.points.length
        || left.exerciseName.localeCompare(right.exerciseName, 'pt-BR'));
  }

  /**
   * Each session where an exercise beat its earlier best (FR-024): the estimated 1RM of a loaded
   * exercise, or the most reps in one set of a body-weight one. A loaded exercise's first session
   * is its first record, since its estimate already says what the member can lift; a reps record
   * needs an earlier session to beat, so a first set of a few repetitions is not celebrated.
   */
  static records(
    trends: readonly ExerciseTrend[],
    sessions: readonly AnalysisSession[] = [],
  ): RecordMoment[] {
    const loads = trends.flatMap(({ exerciseName, points }) => {
      let best = Number.POSITIVE_INFINITY;
      return points.flatMap((point): RecordMoment[] => {
        const beaten = point.estimateKg > best;
        const { localDay, estimateKg } = point;
        best = best === Number.POSITIVE_INFINITY ? estimateKg : Math.max(best, estimateKg);
        return beaten ? [{
          localDay, exerciseName, measure: 'load', estimateKg,
        }] : [];
      });
    });
    const bestReps = new Map<string, number>();
    const reps = [...sessions].sort((left, right) => left.localDay.localeCompare(right.localDay))
      .flatMap((session) => {
        const top = new Map<string, { name: string; reps: number }>();
        session.sets.filter((set) => counts(set) && set.measure === 'reps').forEach((set) => {
          const key = ExerciseName.normalize(set.exerciseName);
          if ((top.get(key)?.reps ?? 0) < set.reps) {
            top.set(key, { name: set.exerciseName, reps: set.reps });
          }
        });
        return [...top.entries()].flatMap(([key, value]): RecordMoment[] => {
          const earlier = bestReps.get(key);
          bestReps.set(key, Math.max(earlier ?? 0, value.reps));
          return earlier !== undefined && value.reps > earlier ? [{
            localDay: session.localDay, exerciseName: value.name, measure: 'reps', reps: value.reps,
          }] : [];
        });
      });
    return [...loads, ...reps].sort((left, right) => right.localDay.localeCompare(left.localDay)
      || left.exerciseName.localeCompare(right.exerciseName, 'pt-BR'));
  }

  /** The facts of a period (FR-017), most pressing first. */
  static facts(input: {
    sessions: readonly AnalysisSession[];
    weeks: readonly WeekRow[];
    goal: Goal | null;
    plannedPerWeek: number | null;
  }): Fact[] {
    const facts: Fact[] = [];
    TrainingAnalysis.trends(input.sessions).forEach((trend) => {
      const fact = TrainingAnalysis.#progress(trend);
      if (fact) facts.push(fact);
    });
    if (input.goal !== null && input.goal !== 'mobility') {
      const { weeklySets } = goalRules[input.goal];
      muscles.forEach((muscle) => {
        const meanSets = TrainingAnalysis.meanOverWeeks(
          input.weeks,
          (row) => row.setsByMuscle?.[muscle] ?? 0,
        );
        if (meanSets !== null && meanSets < weeklySets[0]) {
          facts.push({
            kind: 'below-range', muscle, meanSets, low: weeklySets[0],
          });
        }
      });
    }
    const balance = TrainingAnalysis.#balance(input.sessions);
    if (balance) facts.push(balance);
    if (input.plannedPerWeek !== null && input.weeks.length > 0) {
      // Sessions beyond the plan in a week do not make up for another week: the share is of
      // planned sessions, so it never passes 100%.
      const planned = input.plannedPerWeek;
      const done = input.weeks.reduce((sum, row) => sum + Math.min(row.sessions, planned), 0);
      const total = planned * input.weeks.length;
      facts.push({
        kind: 'consistency', done, planned: total, percent: Math.round((done / total) * 100),
      });
    }
    return facts;
  }

  static #within(day: string, period: Period): boolean {
    return day >= period.from && day <= period.to;
  }

  static #week(weekStart: string, week: readonly AnalysisSession[]): WeekRow {
    if (week.length === 0) {
      return {
        weekStart, sessions: 0, tonnageKg: null, workSets: null, meanRpe: null, setsByMuscle: null,
      };
    }
    const sets = week.flatMap((session) => session.sets).filter(counts);
    const work = sets.filter((set) => set.kind === 'work');
    const rpes = sets.map((set) => set.rpe).filter((rpe): rpe is number => rpe !== null);
    const setsByMuscle: Record<string, number> = {};
    work.forEach((set) => {
      if (set.primaryMuscle !== null) {
        setsByMuscle[set.primaryMuscle] = (setsByMuscle[set.primaryMuscle] ?? 0) + 1;
      }
    });
    return {
      weekStart,
      sessions: week.length,
      tonnageKg: round(sets.reduce((sum, set) => sum + set.loadKg * set.reps, 0)),
      workSets: work.length,
      meanRpe: mean(rpes),
      setsByMuscle,
    };
  }

  /** A regression wins over a plateau: it already says the estimate did not rise. */
  static #progress({ exerciseName, points, bestEstimateKg }: ExerciseTrend): Fact | null {
    const latest = points.at(-1);
    // An exercise with no load (body weight, bands) has no estimate to judge.
    if (latest === undefined || points.length < 2 || bestEstimateKg <= 0) return null;
    if (latest.estimateKg <= bestEstimateKg * 0.95) {
      return {
        kind: 'regression',
        exerciseName,
        latestKg: latest.estimateKg,
        bestKg: bestEstimateKg,
        dropPercent: round((1 - latest.estimateKg / bestEstimateKg) * 100),
      };
    }
    let lastRise = 0;
    let best = points[0]?.estimateKg ?? 0;
    points.forEach((point, index) => {
      if (point.estimateKg > best) {
        best = point.estimateKg;
        lastRise = index;
      }
    });
    const sessions = points.length - 1 - lastRise;
    return sessions >= 3 ? {
      kind: 'plateau', exerciseName, sessions, bestKg: best,
    } : null;
  }

  static #balance(sessions: readonly AnalysisSession[]): Fact | null {
    const work = sessions.flatMap((session) => session.sets).filter((set) => set.kind === 'work');
    if (work.length === 0) return null;
    const count = (test: (set: AnalysisSet) => boolean) => work.filter(test).length;
    const push = count((set) => pushPatterns.includes(set.pattern ?? ''));
    const pull = count((set) => pullPatterns.includes(set.pattern ?? ''));
    const upper = count((set) => upperMuscles.includes(set.primaryMuscle ?? ''));
    const lower = count((set) => lowerMuscles.includes(set.primaryMuscle ?? ''));
    const pushPerPull = ratio(push, pull);
    const upperPerLower = ratio(upper, lower);
    return {
      kind: 'balance',
      push,
      pull,
      upper,
      lower,
      pushPerPull,
      upperPerLower,
      uneven: outside(pushPerPull) || outside(upperPerLower),
    };
  }
}
