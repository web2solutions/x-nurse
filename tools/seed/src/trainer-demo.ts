import { pathToFileURL } from 'node:url';
import { PersonalTrainer, TrainingSessions } from '@x-nurse/application';
import {
  PostgresExerciseCatalogStore,
  PostgresExerciseStore,
  PostgresRoutineStore,
  PostgresSessionStore,
  PostgresWeightStore,
  UuidSource,
} from '@x-nurse/adapters';
import { TrainingAnalysis, TrainingWeek, type PlanAnswers } from '@x-nurse/domain';

type Database = ConstructorParameters<typeof PostgresRoutineStore>[0];

/** One personal trainer plan per account (016/FR-019), so every goal shows on some account. */
export const demoPlans: readonly PlanAnswers[] = [
  {
    goal: 'hypertrophy', daysPerWeek: 4, sessionMinutes: 60, equipment: 'gym', level: 'intermediate',
  },
  {
    goal: 'strength', daysPerWeek: 3, sessionMinutes: 75, equipment: 'gym', level: 'advanced',
  },
  {
    goal: 'fat-loss', daysPerWeek: 4, sessionMinutes: 45, equipment: 'dumbbells', level: 'beginner',
  },
  {
    goal: 'health', daysPerWeek: 2, sessionMinutes: 30, equipment: 'home', level: 'beginner',
  },
  {
    goal: 'endurance', daysPerWeek: 3, sessionMinutes: 45, equipment: 'bands', level: 'intermediate',
  },
  {
    goal: 'athletic', daysPerWeek: 5, sessionMinutes: 60, equipment: 'gym', level: 'advanced',
  },
  {
    goal: 'mobility', daysPerWeek: 3, sessionMinutes: 30, equipment: 'home', level: 'beginner',
  },
];

/**
 * Twelve calendar weeks of plan sessions, Monday to Sunday, ending with last week, then this
 * week up to yesterday; the seventh week is missed whole, so the gap shows (016/FR-016). The
 * first six weeks follow an earlier plan and the rest the active one, so "Meus planos" has a
 * plan with history to compare (016/FR-020, FR-021).
 */
export const planWeeks = 12;
export const missedWeek = 6;
export const switchWeek = 6;
/** The first exercise of the first day stops rising for the last weeks (016/FR-017). */
export const plateauWeeks = 4;

/** Starting load by equipment; body weight and bands log no load. */
const startLoad: Readonly<Record<string, number>> = {
  barbell: 40, dumbbell: 12, kettlebell: 16, cable: 25, machine: 45, plate: 10,
};

/**
 * How much of the equipment's starting load a movement takes: big hinges and squats move the
 * most, isolation and core work the least, so every exercise has its own believable load.
 */
const patternShare: Readonly<Record<string, number>> = {
  hinge: 1.6,
  squat: 1.4,
  'horizontal-push': 1,
  'horizontal-pull': 1,
  'vertical-pull': 0.9,
  lunge: 0.8,
  'vertical-push': 0.7,
  carry: 1.2,
  isolation: 0.45,
  core: 0.4,
  conditioning: 0.5,
  mobility: 0.3,
};

const zone = 'America/Sao_Paulo';
const dayMs = 24 * 60 * 60 * 1000;

/**
 * The personal trainer demo of one account (016/FR-019, FR-020): an earlier plan, then the
 * active plan of its goal, and twelve calendar weeks of completed sessions on the plans'
 * weekdays (FR-022), ending yesterday. Loads rise
 * 3% a week; the first exercise of the first day stops rising for the last four weeks, so the
 * plateau fact has content; one week is missed whole, so the gap shows. An account that
 * already has a wizard plan is left as it is. An own routine that became the active plan
 * does not stop this seed (007/FR-002, 016/FR-019). The e2e suite runs it through the
 * command at the end of this file.
 */
export default class TrainerDemo {
  readonly #ids: { next(): string };

  readonly #now: () => number;

  constructor(ids: { next(): string } = new UuidSource(), now: () => number = Date.now) {
    this.#ids = ids;
    this.#now = now;
  }

  async apply(database: Database, accountId: string, index: number): Promise<boolean> {
    const current = demoPlans[index % demoPlans.length]!;
    // The earlier plan lifts external load, so its statistics show strength and tonnage.
    const loaded = demoPlans.filter((plan) => plan.equipment === 'gym' && plan.goal !== current.goal);
    const earlier = loaded[index % loaded.length]!;
    const first = TrainerDemo.#at(this.#monday(planWeeks), 6);
    const routines = await new PostgresRoutineStore(database).list(accountId);
    if (routines.some((routine) => routine.origin === 'wizard')) return false;
    const old = await this.#trainer(database, accountId, first).savePlan(accountId, earlier, []);
    TrainerDemo.require(old.status, 'the earlier trainer plan was not saved');
    const switched = TrainerDemo.#at(this.#monday(planWeeks - switchWeek), 6);
    const saved = await this.#trainer(database, accountId, switched)
      .savePlan(accountId, current, []);
    TrainerDemo.require(saved.status, 'the trainer plan was not saved');
    if (old.status !== 'ok' || saved.status !== 'ok') return false;
    const catalog = await new PostgresExerciseCatalogStore(database).catalog();
    const byName = new Map(catalog.map((entry) => [entry.name, entry]));
    // Each member starts at their own strength: 85% to 115% of the reference loads.
    const strength = 0.85 + 0.05 * (index % 7);
    const startOf = (name: string): number => {
      const entry = byName.get(name);
      const base = startLoad[entry?.equipment ?? ''] ?? 0;
      return base === 0 ? 0 : base * (patternShare[entry?.pattern ?? ''] ?? 1) * strength;
    };
    const today = TrainerDemo.#day(new Date(this.#now()));
    // Weeks 0 to 11 lie in the past; week 12 is this week, up to yesterday.
    const slots = Array.from({ length: planWeeks + 1 }, (_unused, week) => week)
      .filter((week) => week !== missedWeek)
      .flatMap((week) => {
        const plan = week < switchWeek ? old.value : saved.value;
        const answers = week < switchWeek ? earlier : current;
        return TrainingWeek.defaultWeekdays(answers.daysPerWeek).map((weekday, slot) => ({
          week,
          slot,
          plan,
          at: TrainerDemo.#at(this.#monday(planWeeks - week) + (weekday - 1) * dayMs, 18),
        }));
      })
      .filter(({ at }) => TrainerDemo.#day(at) < today);
    await slots.reduce(async (previous, {
      week, slot, plan, at,
    }) => {
      await previous;
      let logging = false;
      const dated = new TrainingSessions(
        new PostgresSessionStore(database, accountId),
        new PostgresRoutineStore(database),
        new PostgresExerciseStore(database),
        // The session's own dates are in the past, but every set touches the draft at the real
        // time, so the 24-hour draft sweep (007/AC-003.5) never takes a draft mid-seed.
        { now: () => (logging ? new Date(this.#now()) : at) },
        this.#ids,
        (date) => TrainerDemo.#day(date),
      );
      const day = plan.days[slot % plan.days.length]!;
      const opened = await dated.openDraft(accountId, { routineDayId: day.id });
      TrainerDemo.require(opened.status, 'a plan session did not open');
      if (opened.status !== 'ok') return;
      logging = true;
      await day.lines.reduce(async (chain, line, lineIndex) => {
        await chain;
        const base = startOf(line.exerciseName);
        const stalled = plan === saved.value && slot === 0 && lineIndex === 0
          && week >= planWeeks - plateauWeeks;
        const weeks = stalled ? planWeeks - plateauWeeks : week;
        const load = base === 0 ? 0 : Math.round(base * (1 + 0.03 * weeks) * 2) / 2;
        await Array.from({ length: line.setCount }, (_unused, setIndex) => setIndex)
          .reduce(async (sets, setIndex) => {
            await sets;
            const logged = await dated.logSet(accountId, opened.value.id, {
              exerciseName: line.exerciseName,
              loadKg: load,
              // Body-weight work grows in reps instead of load.
              reps: Math.max(line.repLow, line.repHigh - setIndex)
                + (base === 0 ? Math.floor(week / 3) : 0),
              kind: 'work',
              rpe: Math.min(10, 7 + (setIndex % 3)),
            });
            TrainerDemo.require(logged.status, 'a plan set was refused');
          }, Promise.resolve());
      }, Promise.resolve());
      logging = false;
      const done = await dated.complete(accountId, opened.value.id);
      TrainerDemo.require(done.status, 'a plan session did not complete');
    }, Promise.resolve());
    return true;
  }

  /** Stops the seed on a refused step, naming it. */
  static require(status: string, what: string): void {
    if (status !== 'ok') throw new Error(`seed: ${what} (${status}).`);
  }

  #trainer(database: Database, accountId: string, at: Date): PersonalTrainer {
    return new PersonalTrainer({
      catalog: new PostgresExerciseCatalogStore(database),
      routines: new PostgresRoutineStore(database),
      sessions: new PostgresSessionStore(database, accountId),
      weights: new PostgresWeightStore(database),
      clock: { now: () => at },
      ids: this.#ids,
      localDay: (date) => TrainerDemo.#day(date),
    });
  }

  /** Midnight UTC of the Monday a number of weeks before this week, in the demo zone. */
  #monday(weeksBack: number): number {
    const today = TrainerDemo.#day(new Date(this.#now()));
    return Date.parse(`${TrainingAnalysis.weekStart(today)}T00:00:00Z`) - weeksBack * 7 * dayMs;
  }

  static #at(day: number, hour: number): Date {
    // Zone-stable, as the usage demo: the calendar day is the demo zone's day.
    const text = new Date(day).toISOString().slice(0, 10);
    return new Date(`${text}T${String(hour).padStart(2, '0')}:00:00-03:00`);
  }

  static #day(at: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(at);
  }

  /** `trainer-demo.ts <accountId> [goal index]` against DATABASE_URL, for the e2e suite. */
  static async command(
    argv: readonly string[],
    env: Record<string, string | undefined>,
    open: (url: string) => Promise<Database> = async (url) => (
      await import('@x-nurse/adapters')).createSequelize(url),
  ): Promise<number> {
    const accountId = argv[2];
    const url = env.DATABASE_URL;
    if (!accountId || !url) {
      process.stderr.write('usage: DATABASE_URL=… trainer-demo.ts <accountId> [goal index]\n');
      return 2;
    }
    const database = await open(url);
    try {
      await new TrainerDemo().apply(database, accountId, Number(argv[3] ?? 0));
      return 0;
    } finally {
      await database.close();
    }
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await TrainerDemo.command(process.argv, process.env);
}
