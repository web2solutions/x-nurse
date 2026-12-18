import {
  ExerciseName,
  TrainingAnalysis,
  TrainingPlan,
  TrainingWeek,
  goalRules,
  type AnalysisSession,
  type CatalogExercise,
  type ExerciseTrend,
  type Fact,
  type PlanAnswers,
  type PlanDay,
  type RecordMoment,
  type WeekDay,
  type WeekRow,
} from '@x-nurse/domain';

import type { WeightHistoryPort } from './nutrition-evolution';
import type { Clock, IdSource } from './ports';
import type { LocalDay } from './training-sessions';
import type {
  CatalogEntry,
  ExerciseCatalogStore,
  PlanActivation,
  PlanOrigin,
  RoutineDay,
  RoutinePlan,
  RoutineRecord,
  RoutineStore,
  SessionStore,
  TrainingSessionRecord,
  Weekday,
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

export type TrainerWeekDay = WeekDay;

export type TodayView = {
  plan: {
    id: string;
    title: string;
    origin: PlanOrigin;
    answers: PlanAnswers | null;
    weekdays: Weekday[];
  } | null;
  /** The plan day the member trains next, whether that is today or later. */
  next: RoutineDay | null;
  /** The local day of the next training, or null without a plan. */
  nextOn: string | null;
  /** True when the next training is today; false when today is a rest day or already done. */
  trainsToday: boolean;
  /** True when a session was completed today, so a training day reads as done, not rest. */
  trainedToday: boolean;
  week: TrainerWeekDay[];
  doneThisWeek: number;
  plannedThisWeek: number;
  streakWeeks: number;
  records: RecordMoment[];
};

/** One plan as "Meus planos" lists it (016/FR-020). */
export type PlanSummary = {
  id: string;
  title: string;
  origin: PlanOrigin;
  answers: PlanAnswers | null;
  weekdays: Weekday[];
  dayLabels: string[];
  exerciseCount: number;
  createdAt: Date;
  active: boolean;
  archivedAt: Date | null;
  /** The first day the plan was active and the last one, today while it still is. */
  firstDay: string | null;
  lastDay: string | null;
  sessionsDone: number;
  sessionsPlanned: number;
};

/** The statistics of one plan over the time it was active (016/FR-021). */
export type PlanStats = {
  plan: PlanSummary;
  adherence: { weekStart: string; done: number; planned: number }[];
  weeks: WeekRow[];
  trends: ExerciseTrend[];
  records: RecordMoment[];
  tonnageKg: number;
  workSets: number;
  setsByMuscle: Record<string, number>;
};

export type PlanActionResult =
  | { status: 'ok' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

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
      plan: { ...answers },
      origin: 'wizard',
      weekdays: null,
      archivedAt: null,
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
    if (!routine || !day || !line) return { status: 'not_found' };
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
        routine.plan?.equipment ?? 'gym',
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

  /**
   * Today (016/FR-010, FR-022): the real week with today marked, the next training of the
   * active plan and whether it is today, the streak, and the latest honest records.
   */
  async today(memberId: string): Promise<TodayView> {
    const today = this.#localDay(this.#clock.now());
    // One read after the other: a store may share a single connection whose role is per call.
    const routine = await this.#routines.activePlan(memberId);
    const sessions = await this.#sessions.completedSessions(memberId);
    const entries = await this.#catalog.catalog();
    const doneDays = new Set(sessions.map((session) => session.localDay));
    const analysis = PersonalTrainer.#analysisSessions(sessions, entries);
    const records = TrainingAnalysis.records(TrainingAnalysis.trends(analysis), analysis)
      .slice(0, 6);
    const weekdays = routine ? PersonalTrainer.weekdaysOf(routine) : null;
    const since = routine
      ? (await this.#routines.activations(memberId))
        .filter((row) => row.routineId === routine.id && row.endedAt === null)
        .map((row) => this.#localDay(row.startedAt))[0] ?? null
      : null;
    const week = TrainingWeek.week({
      today, weekdays, doneDays, since,
    });
    // The counter speaks of the current plan: days done before it started stay done on the
    // strip but do not count toward it.
    const doneThisWeek = week
      .filter((day) => day.status === 'done' && day.localDay >= (since ?? '')).length;
    if (!routine || !weekdays) {
      return {
        plan: null,
        next: null,
        nextOn: null,
        trainsToday: false,
        trainedToday: doneDays.has(today),
        week,
        doneThisWeek,
        plannedThisWeek: 0,
        streakWeeks: 0,
        records,
      };
    }
    // This week plans only the plan's weekdays from the day it became active (FR-022).
    const chosen = new Set(weekdays);
    const plannedThisWeek = week.filter((day) => (
      chosen.has(day.weekday) && day.localDay >= (since ?? '')
    )).length;
    const streakWeeks = await this.#streak(memberId, analysis, today, {
      done: doneThisWeek, planned: plannedThisWeek,
    });
    const nextOn = TrainingWeek.nextTrainingDay({
      today, weekdays, doneToday: doneDays.has(today),
    });
    return {
      plan: {
        id: routine.id,
        title: routine.title,
        origin: routine.origin ?? 'own',
        answers: routine.plan ? PersonalTrainer.#answers(routine.plan) : null,
        weekdays,
      },
      next: PersonalTrainer.#nextDay(
        routine,
        sessions.filter((session) => session.routineId === routine.id),
      ),
      nextOn,
      trainsToday: nextOn === today,
      trainedToday: doneDays.has(today),
      week,
      doneThisWeek,
      plannedThisWeek,
      streakWeeks,
      records,
    };
  }

  /** "Meus planos" (016/FR-020): the active plan first, then the rest, newest first. */
  async plans(memberId: string): Promise<PlanSummary[]> {
    const routines = await this.#routines.list(memberId);
    const activations = await this.#routines.activations(memberId);
    const sessions = await this.#sessions.completedSessions(memberId);
    const today = this.#localDay(this.#clock.now());
    return routines
      .map((routine) => this.#summary(routine, activations, sessions, today))
      .sort((left, right) => Number(right.active) - Number(left.active)
        || Number(left.archivedAt !== null) - Number(right.archivedAt !== null)
        || right.createdAt.getTime() - left.createdAt.getTime());
  }

  /** Makes one plan the active one; the earlier active plan keeps its history (FR-020). */
  async activate(memberId: string, routineId: string): Promise<PlanActionResult> {
    const found = await this.#routines.activate(memberId, routineId, this.#clock.now());
    return found ? { status: 'ok' } : { status: 'not_found' };
  }

  async archive(memberId: string, routineId: string): Promise<PlanActionResult> {
    const found = await this.#routines.archive(memberId, routineId, this.#clock.now());
    return found ? { status: 'ok' } : { status: 'not_found' };
  }

  /** The training weekdays of a plan, chosen by tapping (FR-022); null restores the default. */
  async setWeekdays(
    memberId: string,
    routineId: string,
    weekdays: number[] | null,
  ): Promise<PlanActionResult> {
    const normalized = weekdays === null ? null : TrainingWeek.normalize(weekdays);
    if (weekdays !== null && normalized === null) return { status: 'invalid', fields: ['weekdays'] };
    const found = await this.#routines.setWeekdays(memberId, routineId, normalized);
    return found ? { status: 'ok' } : { status: 'not_found' };
  }

  /** The statistics of one plan over every stretch it was active (FR-021). */
  async planStats(memberId: string, routineId: string): Promise<PlanStats | null> {
    const routine = await this.#routines.find(memberId, routineId);
    if (!routine) return null;
    const activations = await this.#routines.activations(memberId);
    const sessions = await this.#sessions.completedSessions(memberId);
    const entries = await this.#catalog.catalog();
    const today = this.#localDay(this.#clock.now());
    const summary = this.#summary(routine, activations, sessions, today);
    const mine = sessions.filter((session) => session.routineId === routineId);
    const analysis = PersonalTrainer.#analysisSessions(mine, entries);
    const trends = TrainingAnalysis.trends(analysis);
    const spans = this.#spans(routineId, activations, today);
    const from = summary.firstDay ?? mine.map((session) => session.localDay).sort()[0] ?? today;
    const to = summary.lastDay ?? today;
    const weeks = TrainingAnalysis.weeks(analysis, { from: TrainingWeek.monday(from), to });
    const weekdays = PersonalTrainer.weekdaysOf(routine);
    const adherence = weeks.map((row) => {
      const end = TrainingWeek.addDays(row.weekStart, 6);
      const planned = spans.reduce((total, span) => total + TrainingWeek.plannedDays(
        span.from > row.weekStart ? span.from : row.weekStart,
        span.to < end ? span.to : end,
        weekdays,
      ), 0);
      return { weekStart: row.weekStart, done: Math.min(row.sessions, planned), planned };
    });
    const setsByMuscle: Record<string, number> = {};
    weeks.forEach((row) => Object.entries(row.setsByMuscle ?? {}).forEach(([muscle, count]) => {
      setsByMuscle[muscle] = (setsByMuscle[muscle] ?? 0) + count;
    }));
    return {
      plan: summary,
      adherence,
      weeks,
      trends,
      records: TrainingAnalysis.records(trends, analysis),
      tonnageKg: Math.round(weeks.reduce((total, row) => total + (row.tonnageKg ?? 0), 0)),
      workSets: weeks.reduce((total, row) => total + (row.workSets ?? 0), 0),
      setsByMuscle,
    };
  }

  /**
   * Weeks in a row that met their plan (FR-010): each earlier week is judged by the plans
   * active in it, over their stretches, so a switch to a plan with more days keeps the streak
   * the member earned. This week counts once it is met; a week with nothing planned ends it.
   */
  async #streak(
    memberId: string,
    analysis: readonly AnalysisSession[],
    today: string,
    thisWeek: { done: number; planned: number },
  ): Promise<number> {
    const routines = await this.#routines.list(memberId);
    const activations = await this.#routines.activations(memberId);
    const stretches = routines.flatMap((routine) => this.#spans(routine.id, activations, today)
      .map((span) => ({ ...span, weekdays: PersonalTrainer.weekdaysOf(routine) })));
    const rows = TrainingAnalysis.weeks(analysis, TrainingAnalysis.period(today, 52));
    let streak = thisWeek.planned > 0 && thisWeek.done >= thisWeek.planned ? 1 : 0;
    for (let index = rows.length - 2; index >= 0; index -= 1) {
      const row = rows[index]!;
      const end = TrainingWeek.addDays(row.weekStart, 6);
      const planned = stretches.reduce((total, span) => total + TrainingWeek.plannedDays(
        span.from > row.weekStart ? span.from : row.weekStart,
        span.to < end ? span.to : end,
        span.weekdays,
      ), 0);
      if (planned === 0 || row.sessions < planned) break;
      streak += 1;
    }
    return streak;
  }

  #spans(
    routineId: string,
    activations: readonly PlanActivation[],
    today: string,
  ): { from: string; to: string }[] {
    // The day a plan ends belongs to the plan that follows it, so a switch never counts one
    // day as planned for two plans; a plan ended on the day it began plans nothing.
    return activations.filter((row) => row.routineId === routineId).map((row) => ({
      from: this.#localDay(row.startedAt),
      to: row.endedAt === null
        ? today
        : TrainingWeek.addDays(this.#localDay(row.endedAt), -1),
    })).filter((span) => span.from <= span.to);
  }

  #summary(
    routine: RoutineRecord,
    activations: readonly PlanActivation[],
    sessions: readonly TrainingSessionRecord[],
    today: string,
  ): PlanSummary {
    const spans = this.#spans(routine.id, activations, today);
    const weekdays = PersonalTrainer.weekdaysOf(routine);
    return {
      id: routine.id,
      title: routine.title,
      origin: routine.origin ?? 'own',
      answers: routine.plan ? PersonalTrainer.#answers(routine.plan) : null,
      weekdays,
      dayLabels: routine.days.map((day) => day.label),
      exerciseCount: routine.days.reduce((total, day) => total + day.lines.length, 0),
      createdAt: routine.createdAt,
      active: activations.some((row) => row.routineId === routine.id && row.endedAt === null),
      archivedAt: routine.archivedAt ?? null,
      firstDay: spans[0]?.from ?? null,
      lastDay: spans.at(-1)?.to ?? null,
      sessionsDone: sessions.filter((session) => session.routineId === routine.id).length,
      sessionsPlanned: spans.reduce(
        (total, span) => total + TrainingWeek.plannedDays(span.from, span.to, weekdays),
        0,
      ),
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
      records: TrainingAnalysis.records(trends, read.sessions),
      bodyWeight: readings.filter((reading) => reading.localDay >= read.period.from)
        .map(({ localDay, weightKg }) => ({ localDay, weightKg })),
      plannedPerWeek: read.plannedPerWeek,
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
      plannedPerWeek: read.plannedPerWeek,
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
      plannedPerWeek: routine ? PersonalTrainer.weekdaysOf(routine).length : null,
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
    const byName = new Map(entries.map((entry) => [ExerciseName.normalize(entry.name), entry]));
    return sessions.map((session) => ({
      localDay: session.localDay,
      sets: session.sets.map((set) => {
        const entry = byName.get(ExerciseName.normalize(set.exerciseName));
        return {
          exerciseName: set.exerciseName,
          primaryMuscle: set.primaryMuscle,
          pattern: entry?.pattern ?? null,
          loadKg: set.loadKg,
          reps: set.reps,
          kind: set.kind,
          rpe: set.rpe,
          measure: PersonalTrainer.measureOf(entry ?? null, set.exerciseName),
        };
      }),
    }));
  }

  /**
   * How an exercise's progress is read (016/FR-024): body-weight, band, and assisted work in
   * reps; anything moved with external weight, or not in the catalog, by its estimated 1RM.
   */
  static measureOf(entry: Pick<CatalogEntry, 'equipment'> | null, name: string): 'load' | 'reps' {
    if (/assistid/iu.test(name)) return 'reps';
    return entry?.equipment === 'bodyweight' || entry?.equipment === 'band' ? 'reps' : 'load';
  }

  /** The weekdays a routine trains on: its own, or the default for its number of days. */
  static weekdaysOf(routine: RoutineRecord): Weekday[] {
    return routine.weekdays && routine.weekdays.length > 0
      ? [...routine.weekdays]
      : TrainingWeek.defaultWeekdays(routine.plan?.daysPerWeek ?? routine.days.length);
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
