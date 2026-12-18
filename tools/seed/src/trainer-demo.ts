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
import { TrainingAnalysis, type PlanAnswers } from '@x-nurse/domain';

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
 * Twelve calendar weeks of plan sessions, Monday to Sunday, ending with last week; the seventh
 * week is missed whole, so the gap shows (016/FR-016).
 */
export const planWeeks = 12;
export const missedWeek = 6;
/** The first exercise of the first day stops rising for the last weeks (016/FR-017). */
export const plateauWeeks = 4;

/** Starting load by equipment; body weight and bands log no load. */
const startLoad: Readonly<Record<string, number>> = {
  barbell: 40, dumbbell: 12, kettlebell: 16, cable: 25, machine: 45, plate: 10,
};

/** The weekday of each plan day, Monday first, so days spread over the week. */
const weekdays = [0, 2, 4, 1, 3, 5] as const;

const zone = 'America/Sao_Paulo';
const dayMs = 24 * 60 * 60 * 1000;

/**
 * The personal trainer demo of one account (016/FR-019): a plan generated from the answers of
 * its goal, then twelve calendar weeks of completed sessions on it, ending last week. Loads rise
 * 3% a week; the first exercise of the first day stops rising for the last four weeks, so the
 * plateau fact has content; one week is missed whole, so the gap shows. An account with an
 * active plan is left as it is. The e2e suite runs it through the command at the end of this
 * file.
 */
export default class TrainerDemo {
  readonly #ids: { next(): string };

  readonly #now: () => number;

  constructor(ids: { next(): string } = new UuidSource(), now: () => number = Date.now) {
    this.#ids = ids;
    this.#now = now;
  }

  async apply(database: Database, accountId: string, index: number): Promise<boolean> {
    const answers = demoPlans[index % demoPlans.length]!;
    const first = TrainerDemo.#at(this.#monday(planWeeks) - dayMs, 7);
    if (await this.#trainer(database, accountId, first).plan(accountId)) return false;
    const saved = await this.#trainer(database, accountId, first).savePlan(accountId, answers, []);
    TrainerDemo.require(saved.status, 'the trainer plan was not saved');
    if (saved.status !== 'ok') return false;
    const catalog = await new PostgresExerciseCatalogStore(database).catalog();
    const equipmentOf = new Map(catalog.map((entry) => [entry.name, entry.equipment]));
    const { days } = saved.value;
    const slots = Array.from({ length: planWeeks }, (_unused, week) => week)
      .filter((week) => week !== missedWeek)
      .flatMap((week) => Array.from(
        { length: answers.daysPerWeek },
        (_unused, slot) => ({ week, slot }),
      ));
    await slots.reduce(async (previous, { week, slot }) => {
      await previous;
      let logging = false;
      const at = TrainerDemo.#at(this.#monday(planWeeks - week) + weekdays[slot]! * dayMs, 18);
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
      const day = days[slot % days.length]!;
      const opened = await dated.openDraft(accountId, { routineDayId: day.id });
      TrainerDemo.require(opened.status, 'a plan session did not open');
      if (opened.status !== 'ok') return;
      logging = true;
      await day.lines.reduce(async (chain, line, lineIndex) => {
        await chain;
        const base = startLoad[equipmentOf.get(line.exerciseName) ?? ''] ?? 0;
        const stalled = slot === 0 && lineIndex === 0 && week >= planWeeks - plateauWeeks;
        const weeks = stalled ? planWeeks - plateauWeeks : week;
        const load = base === 0 ? 0 : Math.round(base * (1 + 0.03 * weeks) * 2) / 2;
        await Array.from({ length: line.setCount }, (_unused, setIndex) => setIndex)
          .reduce(async (sets, setIndex) => {
            await sets;
            const logged = await dated.logSet(accountId, opened.value.id, {
              exerciseName: line.exerciseName,
              loadKg: load,
              reps: Math.max(line.repLow, line.repHigh - setIndex),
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
