import { ProgramRules } from '@x-nurse/domain';

import type { Clock, IdSource } from './ports';
import type {
  DayInput,
  ProgramStore,
  RoutineDay,
  RoutineLine,
  RoutineRecord,
  RoutineStore,
} from './training-ports';

export type RoutineResult =
  | { status: 'ok'; value: RoutineRecord }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

export type CatalogView = {
  id: string;
  title: string;
  days: { label: string; lines: Omit<RoutineLine, 'id' | 'targetLoadKg'>[] }[];
}[];

/**
 * Starting a program and building routines (007/FR-001, FR-002, 016/FR-020): the copy keeps
 * the days, the lines, and the exercise names as they were, and holds no link back to the
 * program; a started program becomes the active plan. A started or built routine begins with
 * every target load empty. An edit keeps a load only when the
 * trimmed exercise name matches exactly one previous line that is still unused.
 */
export default class StartProgram {
  readonly #programs: ProgramStore;

  readonly #routines: RoutineStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  constructor(programs: ProgramStore, routines: RoutineStore, clock: Clock, ids: IdSource) {
    this.#programs = programs;
    this.#routines = routines;
    this.#clock = clock;
    this.#ids = ids;
  }

  /** The catalog a member sees: published programs only, never the source identifiers. */
  async catalog(): Promise<CatalogView> {
    const programs = await this.#programs.listCatalog();
    return programs.map((program) => ({
      id: program.id,
      title: program.title,
      days: program.days.map((day) => ({
        label: day.label,
        lines: day.lines.map((line) => ({
          exerciseName: line.exerciseName,
          setCount: line.setCount,
          repLow: line.repLow,
          repHigh: line.repHigh,
          restSeconds: line.restSeconds,
        })),
      })),
    }));
  }

  async routines(memberId: string): Promise<RoutineRecord[]> {
    return this.#routines.list(memberId);
  }

  async routine(memberId: string, id: string): Promise<RoutineResult> {
    const found = await this.#routines.find(memberId, id);
    return found ? { status: 'ok', value: found } : { status: 'not_found' };
  }

  /**
   * Copies a published program into a new detached routine (AC-002.1) and makes it the active
   * plan (016/FR-020). Later edits change the copy only (016/AC-020.2).
   */
  async start(memberId: string, programId: string): Promise<RoutineResult> {
    const program = await this.#programs.find(programId);
    if (!program || program.retiredAt !== null) {
      return { status: 'not_found' };
    }
    const routine: RoutineRecord = {
      id: this.#ids.next(),
      memberId,
      title: program.title,
      createdAt: this.#clock.now(),
      origin: 'team',
      days: program.days.map((day) => ({
        id: this.#ids.next(),
        label: day.label,
        lines: day.lines.map((line) => this.#line(line)),
      })),
    };
    // The copy becomes the member's active plan; the earlier one keeps its history (016/FR-020).
    await this.#routines.replacePlan(routine, routine.createdAt);
    return { status: 'ok', value: routine };
  }

  /** A hand-built routine of one or more days (AC-002.3). */
  async build(
    memberId: string,
    plan: { title: string; days: DayInput[] },
  ): Promise<RoutineResult> {
    const fields = ProgramRules.invalidFields(plan);
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const routine: RoutineRecord = {
      id: this.#ids.next(),
      memberId,
      title: plan.title.trim(),
      createdAt: this.#clock.now(),
      origin: 'own',
      days: plan.days.map((day) => ({
        id: this.#ids.next(),
        label: day.label,
        lines: day.lines.map((line) => this.#line(line)),
      })),
    };
    // A routine the member builds becomes the active plan, as a started program does (007/FR-002).
    await this.#routines.replacePlan(routine, routine.createdAt);
    return { status: 'ok', value: routine };
  }

  /** Replaces the days and lines of a routine: reorder, add, and remove (FR-002). */
  async edit(
    memberId: string,
    id: string,
    plan: { title: string; days: DayInput[] },
  ): Promise<RoutineResult> {
    const existing = await this.#routines.find(memberId, id);
    if (!existing) {
      return { status: 'not_found' };
    }
    const fields = ProgramRules.invalidFields(plan);
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const unused = existing.days.flatMap((day) => day.lines);
    const routine: RoutineRecord = {
      ...existing,
      title: plan.title.trim(),
      days: plan.days.map((day) => ({
        id: this.#ids.next(),
        label: day.label,
        lines: day.lines.map((line) => this.#line(line, unused)),
      })),
    };
    await this.#routines.save(routine);
    return { status: 'ok', value: routine };
  }

  /** A member never publishes a routine into the shared catalog (007/FR-010, AC-010.6). */
  static async publishToCatalog(): Promise<{ status: 'denied' }> {
    return { status: 'denied' };
  }

  #line(line: {
    exerciseName: string;
    setCount: number;
    repLow: number;
    repHigh: number;
    restSeconds: number | null;
  }, unused?: RoutineLine[]): RoutineLine {
    const name = line.exerciseName.trim();
    const matches = (unused ?? []).filter((item) => item.exerciseName.trim() === name);
    const kept = matches.length === 1 ? matches[0] : undefined;
    if (kept && unused) {
      unused.splice(unused.indexOf(kept), 1);
    }
    return {
      id: this.#ids.next(),
      exerciseName: name,
      setCount: line.setCount,
      repLow: line.repLow,
      repHigh: line.repHigh,
      restSeconds: line.restSeconds,
      targetLoadKg: kept ? kept.targetLoadKg : null,
    };
  }
}

/** Type guard used by the screens: a day of a stored routine. */
export function routineDays(routine: RoutineRecord): RoutineDay[] {
  return routine.days;
}
