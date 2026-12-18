import {
  ExerciseName,
  TrainingAnalysis,
  TrainingPlan,
  goalRules,
  type AnalysisSession,
  type CatalogExercise,
  type ExerciseTrend,
  type Fact,
  type PlanAnswers,
  type PlanDay,
  type RecordMoment,
  type WeekRow,
} from '@x-nurse/domain';

import type { WeightHistoryPort } from './nutrition-evolution';
import type { Clock, IdSource } from './ports';
import type { LocalDay } from './training-sessions';
import type {
  CatalogEntry,
  ExerciseCatalogStore,
  RoutineDay,
  RoutinePlan,
  RoutineRecord,
  RoutineStore,
  SessionStore,
  TrainingSessionRecord,
} from './training-ports';

/** A swap the member chose in the preview: the line at a place takes another exercise. */
export type PlanSwap = { day: number; position: number; slug: string };

export type LineChange =
  | { kind: 'numbers'; setCount: number; repLow: number; repHigh: number; restSeconds: number }
  | { kind: 'swap'; slug: string }
  | { kind: 'move'; direction: 'up' | 'down' };

export type TrainerPlanResult =
  | { status: 'ok'; value: RoutineRecord }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

export type PeriodWeeks = 4 | 12 | 26 | 52;

export const periodWeeks: readonly PeriodWeeks[] = [4, 12, 26, 52];

export type TrainerWeekDay = { localDay: string; done: boolean };

export type TodayView = {
  plan: { id: string; title: string; answers: PlanAnswers } | null;
  next: RoutineDay | null;
  week: TrainerWeekDay[];
  doneThisWeek: number;
  streakWeeks: number;
  records: RecordMoment[];
};

export type TrainingEvolution = {
  period: { from: string; to: string; weeks: PeriodWeeks };
  weeks: WeekRow[];
  trends: ExerciseTrend[];
  records: RecordMoment[];
  bodyWeight: { localDay: string; weightKg: number }[];
  plannedPerWeek: number | null;
  goal: PlanAnswers['goal'] | null;
  /** Weekly work sets per muscle the goal aims at; null without a plan. */
  weeklySetRange: { low: number; high: number } | null;
  means: { sessions: number | null; tonnageKg: number | null; meanRpe: number | null };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dayAfter = (day: string, count: number): string => new Date(
  Date.parse(`${day}T00:00:00Z`) + count * DAY_MS,
).toISOString().slice(0, 10);

/** Steppers keep every number in these ranges (016/FR-009). */
const limits = {
  setCount: [1, 10], repLow: [1, 50], repHigh: [1, 50], restSeconds: [0, 600],
} as const;

/**
 * The personal trainer (spec 016): the catalog, the plan wizard, plan edits, Today, evolution,
 * and performance. The rules live in the domain; this class reads and writes the stores.
 */
export default class PersonalTrainer {
  readonly #catalog: ExerciseCatalogStore;

  readonly #routines: RoutineStore;

  readonly #sessions: SessionStore;

  readonly #weights: WeightHistoryPort;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #localDay: LocalDay;

  constructor(ports: {
    catalog: ExerciseCatalogStore;
    routines: RoutineStore;
    sessions: SessionStore;
    weights: WeightHistoryPort;
    clock: Clock;
    ids: IdSource;
    localDay: LocalDay;
  }) {
    this.#catalog = ports.catalog;
    this.#routines = ports.routines;
    this.#sessions = ports.sessions;
    this.#weights = ports.weights;
    this.#clock = ports.clock;
    this.#ids = ports.ids;
    this.#localDay = ports.localDay;
  }

  async catalog(): Promise<CatalogEntry[]> {
    return this.#catalog.catalog();
  }

  /** The week the answers give, before anything is saved (016/FR-006). */
  async preview(answers: PlanAnswers): Promise<PlanDay[] | null> {
    if (!TrainingPlan.validAnswers(answers)) return null;
    return TrainingPlan.generate(answers, PersonalTrainer.#rules(await this.#catalog.catalog()));
  }

  /** The alternatives of one exercise for the equipment (016/FR-007). */
  async alternatives(slug: string, equipment: PlanAnswers['equipment']): Promise<string[]> {
    const rules = PersonalTrainer.#rules(await this.#catalog.catalog());
    return TrainingPlan.alternatives(slug, rules, equipment).map((exercise) => exercise.slug);
  }

  /**
   * Saves the generated week with the member's swaps as the active plan (016/FR-008). The
   * server builds the week again from the answers, so the client never sends exercise names.
   */
  async savePlan(
    memberId: string,
    answers: PlanAnswers,
    swaps: PlanSwap[],
  ): Promise<TrainerPlanResult> {
    if (!TrainingPlan.validAnswers(answers)) return { status: 'invalid', fields: ['answers'] };
    const entries = await this.#catalog.catalog();
    const rules = PersonalTrainer.#rules(entries);
    const week = TrainingPlan.generate(answers, rules);
    const refused = swaps.findIndex((swap) => {
      const lines = week[swap.day]?.lines;
      const line = lines?.[swap.position];
      const chosen = line && TrainingPlan.alternatives(line.slug, rules, answers.equipment)
        .find((exercise) => exercise.slug === swap.slug);
      if (lines && chosen) lines.splice(swap.position, 1, TrainingPlan.line(chosen, answers));
      return !chosen;
    });
    if (refused !== -1) return { status: 'invalid', fields: [`swaps.${refused}`] };
    const nameOf = new Map(entries.map((entry) => [entry.slug, entry.name]));
    const now = this.#clock.now();
    const routine: RoutineRecord = {
      id: this.#ids.next(),
      memberId,
      title: PersonalTrainer.#title(answers),
      createdAt: now,
      plan: { ...answers, replacedAt: null },
      days: week.map((day) => ({
        id: this.#ids.next(),
        label: day.label,
        lines: day.lines.map((line) => ({
          id: this.#ids.next(),
          exerciseName: nameOf.get(line.slug) ?? line.slug,
          setCount: line.setCount,
          repLow: line.repLow,
          repHigh: line.repHigh,
          restSeconds: line.restSeconds,
          targetLoadKg: null,
        })),
      })),
    };
    await this.#routines.replacePlan(routine, now);
    return { status: 'ok', value: routine };
  }

  async plan(memberId: string): Promise<RoutineRecord | null> {
    return this.#routines.activePlan(memberId);
  }

  /** One stepper, swap, or move on a line of the active plan (016/FR-009). */
  async changeLine(
    memberId: string,
    lineId: string,
    change: LineChange,
  ): Promise<TrainerPlanResult> {
    const routine = await this.#routines.activePlan(memberId);
    const day = routine?.days.find((candidate) => (
      candidate.lines.some((line) => line.id === lineId)
    ));
    const index = day?.lines.findIndex((line) => line.id === lineId) ?? -1;
    const line = day?.lines[index];
    if (!routine?.plan || !day || !line) return { status: 'not_found' };
    if (change.kind === 'numbers') {
      const fields = PersonalTrainer.#outOfRange(change);
      if (fields.length > 0) return { status: 'invalid', fields };
      Object.assign(line, {
        setCount: change.setCount,
        repLow: change.repLow,
        repHigh: change.repHigh,
        restSeconds: change.restSeconds,
      });
    } else if (change.kind === 'swap') {
      const entries = await this.#catalog.catalog();
      const current = entries.find((entry) => (
        ExerciseName.normalize(entry.name) === ExerciseName.normalize(line.exerciseName)
      ));
      const allowed = current && TrainingPlan.alternatives(
        current.slug,
        PersonalTrainer.#rules(entries),
        routine.plan.equipment,
      ).some((exercise) => exercise.slug === change.slug);
      const chosen = entries.find((entry) => entry.slug === change.slug);
      if (!allowed || !chosen) return { status: 'invalid', fields: ['slug'] };
      Object.assign(line, { exerciseName: chosen.name, targetLoadKg: null });
    } else {
      const target = change.direction === 'up' ? index - 1 : index + 1;
      const other = day.lines[target];
      if (!other) return { status: 'invalid', fields: ['direction'] };
      day.lines[target] = line;
      day.lines[index] = other;
    }
    await this.#routines.save(routine);
    return { status: 'ok', value: routine };
  }

  /** Today (016/FR-010): the next day of the plan, this week, the streak, recent records. */
  async today(memberId: string): Promise<TodayView> {
    const today = this.#localDay(this.#clock.now());
    // One read after the other: a store may share a single connection whose role is per call.
    const routine = await this.#routines.activePlan(memberId);
    const sessions = await this.#sessions.completedSessions(memberId);
    const monday = TrainingAnalysis.weekStart(today);
    const doneDays = new Set(sessions.map((session) => session.localDay));
    const week = Array.from({ length: 7 }, (_, offset) => {
      const localDay = dayAfter(monday, offset);
      return { localDay, done: doneDays.has(localDay) };
    });
    const analysis = PersonalTrainer.#analysisSessions(sessions, []);
    const records = TrainingAnalysis.records(TrainingAnalysis.trends(analysis)).slice(0, 5);
    if (!routine?.plan) {
      return {
        plan: null, next: null, week, doneThisWeek: 0, streakWeeks: 0, records,
      };
    }
    const planned = routine.plan.daysPerWeek;
    const mine = sessions.filter((session) => session.routineId === routine.id);
    const rows = TrainingAnalysis.weeks(
      analysis,
      TrainingAnalysis.period(today, 52),
    );
    const doneThisWeek = rows.at(-1)?.sessions ?? 0;
    let streakWeeks = doneThisWeek >= planned ? 1 : 0;
    for (let index = rows.length - 2; index >= 0 && (rows[index]?.sessions ?? 0) >= planned;
      index -= 1) {
      streakWeeks += 1;
    }
    return {
      plan: {
        id: routine.id, title: routine.title, answers: PersonalTrainer.#answers(routine.plan),
      },
      next: PersonalTrainer.#nextDay(routine, mine),
      week,
      doneThisWeek,
      streakWeeks,
      records,
    };
  }

  /** Evolução over a period (016/FR-015, FR-016). */
  async evolution(memberId: string, weeks: PeriodWeeks): Promise<TrainingEvolution> {
    const read = await this.#period(memberId, weeks);
    const readings = await this.#weights.readings(memberId, read.period.to);
    const trends = TrainingAnalysis.trends(read.sessions);
    return {
      period: { ...read.period, weeks },
      weeks: read.rows,
      trends,
      records: TrainingAnalysis.records(trends),
      bodyWeight: readings.filter((reading) => reading.localDay >= read.period.from)
        .map(({ localDay, weightKg }) => ({ localDay, weightKg })),
      plannedPerWeek: read.plan?.daysPerWeek ?? null,
      goal: read.plan?.goal ?? null,
      weeklySetRange: read.plan ? {
        low: goalRules[read.plan.goal].weeklySets[0],
        high: goalRules[read.plan.goal].weeklySets[1],
      } : null,
      means: {
        sessions: TrainingAnalysis.meanOverWeeks(read.rows, (row) => row.sessions),
        tonnageKg: TrainingAnalysis.meanOverWeeks(read.rows, (row) => row.tonnageKg),
        meanRpe: TrainingAnalysis.meanOverWeeks(read.rows, (row) => row.meanRpe),
      },
    };
  }

  /** Performance facts over a period (016/FR-017). */
  async performance(memberId: string, weeks: PeriodWeeks): Promise<Fact[]> {
    const read = await this.#period(memberId, weeks);
    return TrainingAnalysis.facts({
      sessions: read.sessions,
      weeks: read.rows,
      goal: read.plan?.goal ?? null,
      plannedPerWeek: read.plan?.daysPerWeek ?? null,
    });
  }

  async #period(memberId: string, weeks: PeriodWeeks) {
    const period = TrainingAnalysis.period(this.#localDay(this.#clock.now()), weeks);
    const routine = await this.#routines.activePlan(memberId);
    const sessions = await this.#sessions.completedSessions(memberId);
    const entries = await this.#catalog.catalog();
    const analysis = TrainingAnalysis.inPeriod(
      PersonalTrainer.#analysisSessions(sessions, entries),
      period,
    );
    return {
      period,
      plan: routine?.plan ?? null,
      sessions: analysis,
      rows: TrainingAnalysis.weeks(analysis, period),
    };
  }

  static #rules(entries: readonly CatalogEntry[]): CatalogExercise[] {
    return entries.map(({
      slug, name, family, pattern, primaryMuscle, equipment, level,
    }) => ({
      slug, name, family, pattern, primaryMuscle, equipment, level,
    }));
  }

  static #answers(plan: RoutinePlan): PlanAnswers {
    const {
      goal, daysPerWeek, sessionMinutes, equipment, level,
    } = plan;
    return {
      goal, daysPerWeek, sessionMinutes, equipment, level,
    };
  }

  static #title(answers: PlanAnswers): string {
    const names: Record<PlanAnswers['goal'], string> = {
      hypertrophy: 'Hipertrofia',
      strength: 'Força',
      'fat-loss': 'Emagrecimento',
      health: 'Saúde',
      endurance: 'Resistência muscular',
      athletic: 'Condicionamento atlético',
      mobility: 'Mobilidade e postura',
    };
    return `${names[answers.goal]} · ${answers.daysPerWeek} dias`;
  }

  /** The day after the last one done from this plan; the first day when none was done. */
  static #nextDay(
    routine: RoutineRecord,
    sessions: readonly TrainingSessionRecord[],
  ): RoutineDay | null {
    const last = [...sessions]
      .filter((session) => session.routineDayId !== null)
      .sort((left, right) => (left.completedAt?.getTime() ?? 0)
        - (right.completedAt?.getTime() ?? 0))
      .at(-1);
    const index = routine.days.findIndex((day) => day.id === last?.routineDayId);
    return routine.days[(index + 1) % routine.days.length] ?? null;
  }

  static #analysisSessions(
    sessions: readonly TrainingSessionRecord[],
    entries: readonly CatalogEntry[],
  ): AnalysisSession[] {
    const patternOf = new Map(entries.map((entry) => [
      ExerciseName.normalize(entry.name), entry.pattern,
    ]));
    return sessions.map((session) => ({
      localDay: session.localDay,
      sets: session.sets.map((set) => ({
        exerciseName: set.exerciseName,
        primaryMuscle: set.primaryMuscle,
        pattern: patternOf.get(ExerciseName.normalize(set.exerciseName)) ?? null,
        loadKg: set.loadKg,
        reps: set.reps,
        kind: set.kind,
        rpe: set.rpe,
      })),
    }));
  }

  static #outOfRange(change: Extract<LineChange, { kind: 'numbers' }>): string[] {
    const fields = (Object.keys(limits) as (keyof typeof limits)[]).filter((field) => {
      const value = change[field];
      const [low, high] = limits[field];
      return !Number.isInteger(value) || value < low || value > high;
    });
    if (change.repHigh < change.repLow && !fields.includes('repHigh')) fields.push('repHigh');
    return fields;
  }
}
