import { ExerciseName, SetRules } from '@x-nurse/domain';

import type { Clock, IdSource } from './ports';
import type {
  ExerciseStore,
  RoutineStore,
  TrainingSessionRecord,
  SessionStore,
  SetKind,
  SetRecord,
} from './training-ports';

export type SetInput = {
  exerciseName: string;
  loadKg: number;
  reps: number;
  kind: SetKind;
  rpe?: number | null | undefined;
  supersetGroup?: string | null | undefined;
  restSeconds?: number | null | undefined;
  plates?: SetRecord['plates'] | undefined;
};

export type SessionResult =
  | { status: 'ok'; value: TrainingSessionRecord }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

export type SetResult =
  | { status: 'ok'; value: SetRecord }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

/** Reads the local day of an instant in the group's time zone (007/FR-012). */
export type LocalDay = (now: Date) => string;

/**
 * Draft and completed sessions (007/FR-003): a draft lives on the server, takes sets one at a
 * time, completes only with at least one set, stays out of history, and dies 24 hours after
 * its last update.
 */
export default class TrainingSessions {
  static readonly draftLifetimeMs = 24 * 60 * 60 * 1000;

  readonly #sessions: SessionStore;

  readonly #routines: RoutineStore;

  readonly #exercises: ExerciseStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #localDay: LocalDay;

  constructor(
    sessions: SessionStore,
    routines: RoutineStore,
    exercises: ExerciseStore,
    clock: Clock,
    ids: IdSource,
    localDay: LocalDay,
  ) {
    this.#sessions = sessions;
    this.#routines = routines;
    this.#exercises = exercises;
    this.#clock = clock;
    this.#ids = ids;
    this.#localDay = localDay;
  }

  async session(memberId: string, id: string): Promise<SessionResult> {
    const found = await this.#sessions.find(memberId, id);
    return found ? { status: 'ok', value: found } : { status: 'not_found' };
  }

  /** Opens a draft, from a routine day or free (007/FR-003, scenario 2). */
  async openDraft(
    memberId: string,
    input: { routineDayId?: string | undefined },
  ): Promise<SessionResult> {
    const now = this.#clock.now();
    let routineId: string | null = null;
    let routineTitle: string | null = null;
    let routineDayId: string | null = null;
    if (input.routineDayId) {
      const routines = await this.#routines.list(memberId);
      const routine = routines.find((candidate) => (
        candidate.days.some((day) => day.id === input.routineDayId)
      ));
      if (!routine) {
        return { status: 'not_found' };
      }
      routineId = routine.id;
      routineTitle = routine.title;
      routineDayId = input.routineDayId;
    }
    const session: TrainingSessionRecord = {
      id: this.#ids.next(),
      memberId,
      status: 'draft',
      localDay: this.#localDay(now),
      routineId,
      routineDayId,
      routineTitle,
      updatedAt: now,
      completedAt: null,
      sets: [],
    };
    await this.#sessions.create(session);
    return { status: 'ok', value: session };
  }

  /** Logs one set onto a draft (AC-003.1); the exercise name and muscle are snapshots. */
  async logSet(memberId: string, sessionId: string, input: SetInput): Promise<SetResult> {
    const session = await this.#sessions.find(memberId, sessionId);
    if (!session) {
      return { status: 'not_found' };
    }
    if (session.status !== 'draft') {
      return { status: 'invalid', fields: ['status'] };
    }
    const fields = SetRules.invalidFields(input);
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const exerciseName = input.exerciseName.trim();
    const library = await this.#exercises.findByNormalized(ExerciseName.normalize(exerciseName));
    const now = this.#clock.now();
    const set: SetRecord = {
      id: this.#ids.next(),
      sessionId,
      position: session.sets.length + 1,
      exerciseName,
      primaryMuscle: library?.primaryMuscle ?? null,
      loadKg: input.loadKg,
      reps: input.reps,
      kind: input.kind,
      rpe: input.rpe ?? null,
      supersetGroup: input.supersetGroup ?? null,
      restSeconds: input.restSeconds ?? null,
      plates: input.plates ?? null,
    };
    await this.#sessions.addSet(set, now);
    return { status: 'ok', value: set };
  }

  /** Completes a draft; a session with no sets is refused (AC-003.3). */
  async complete(memberId: string, sessionId: string): Promise<SessionResult> {
    const session = await this.#sessions.find(memberId, sessionId);
    if (!session) {
      return { status: 'not_found' };
    }
    if (session.sets.length === 0) {
      return { status: 'invalid', fields: ['sets'] };
    }
    if (session.status === 'completed') {
      return { status: 'ok', value: session };
    }
    const now = this.#clock.now();
    await this.#sessions.complete(memberId, sessionId, now);
    const done = await this.#sessions.find(memberId, sessionId);
    return done ? { status: 'ok', value: done } : { status: 'not_found' };
  }

  /** Completed sessions only; drafts never enter history (AC-003.4). */
  async history(memberId: string): Promise<TrainingSessionRecord[]> {
    return this.#sessions.completedSessions(memberId);
  }

  /** The 24-hour draft job: deletes stale drafts, never a completed session (AC-003.5). */
  async sweepDrafts(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - TrainingSessions.draftLifetimeMs);
    return this.#sessions.deleteStaleDrafts(cutoff);
  }
}
