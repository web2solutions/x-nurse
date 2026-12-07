import { ExerciseName } from '@x-nurse/domain';

import type { Clock, IdSource } from './ports';
import type {
  ExerciseStore,
  ProgramRecord,
  ProgramStore,
  StoredDay,
} from './training-ports';

/** The confidential-name guard (constitution IX): true when the string must not enter. */
export interface NameGuard {
  denied(text: string): boolean;
}

export type ChangeSetExercise = {
  name: string;
  sets: number;
  repLow: number;
  repHigh: number;
  rest?: number;
  primaryMuscle?: string;
  equipment?: string;
};

export type ChangeSetDay = {
  label: string;
  exercises: ChangeSetExercise[];
};

export type ChangeSetRow = {
  kind?: 'program' | 'retire' | 'session' | 'post';
  sourceKey: string;
  externalId: string;
  title?: string;
  days?: ChangeSetDay[];
} & Record<string, unknown>;

export type ChangeSet = { programs: ChangeSetRow[] };

export type ImportReport = {
  applied: number;
  updated: number;
  retired: number;
  skipped: { sourceKey: string; externalId: string; reason: 'operator_edited' }[];
  rejected: { sourceKey: string; externalId: string; field: string; reason: string }[];
};

export type ImportResult =
  | { status: 'ok'; report: ImportReport }
  | { status: 'denied'; field: string };

type RowOutcome =
  | { kind: 'applied' | 'updated' | 'retired' | 'none' }
  | { kind: 'skipped'; entry: ImportReport['skipped'][number] }
  | { kind: 'rejected'; entry: ImportReport['rejected'][number] };

const allowedRowFields = new Set(['kind', 'sourceKey', 'externalId', 'title', 'days']);
const allowedDayFields = new Set(['label', 'exercises']);
const allowedExerciseFields = new Set([
  'name', 'sets', 'repLow', 'repHigh', 'rest', 'primaryMuscle', 'equipment',
]);

const textMax = 120;

/**
 * Applies a program change set (007/FR-010): upsert by source key and external id, an
 * operator-edited program is skipped, a logged-session or social-post row is rejected, a
 * deny-list match anywhere rejects the whole file before any write, and new exercise names
 * join the library without media. A different muscle on an operator-confirmed exercise is kept
 * as a conflict.
 */
export default class ProgramImporter {
  readonly #programs: ProgramStore;

  readonly #exercises: ExerciseStore;

  readonly #guard: NameGuard;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  constructor(
    programs: ProgramStore,
    exercises: ExerciseStore,
    guard: NameGuard,
    clock: Clock,
    ids: IdSource,
  ) {
    this.#programs = programs;
    this.#exercises = exercises;
    this.#guard = guard;
    this.#clock = clock;
    this.#ids = ids;
  }

  async apply(changeSet: ChangeSet): Promise<ImportResult> {
    const hit = this.#denyHit(changeSet.programs, 'programs');
    if (hit !== null) {
      return { status: 'denied', field: hit };
    }
    const outcomes = await changeSet.programs.reduce<Promise<RowOutcome[]>>(
      (prev, row) => prev.then(async (list) => [...list, await this.#applyRow(row)]),
      Promise.resolve([]),
    );
    const report: ImportReport = {
      applied: outcomes.filter((outcome) => outcome.kind === 'applied').length,
      updated: outcomes.filter((outcome) => outcome.kind === 'updated').length,
      retired: outcomes.filter((outcome) => outcome.kind === 'retired').length,
      skipped: outcomes.flatMap((outcome) => (outcome.kind === 'skipped' ? [outcome.entry] : [])),
      rejected: outcomes.flatMap((outcome) => (outcome.kind === 'rejected' ? [outcome.entry] : [])),
    };
    return { status: 'ok', report };
  }

  async #applyRow(row: ChangeSetRow): Promise<RowOutcome> {
    const reject = (field: string, reason: string): RowOutcome => ({
      kind: 'rejected',
      entry: {
        sourceKey: String(row.sourceKey ?? ''),
        externalId: String(row.externalId ?? ''),
        field,
        reason,
      },
    });
    if (row.kind === 'session' || row.kind === 'post') {
      return reject('kind', 'not_a_program');
    }
    if (row.kind === 'retire') {
      return this.#retire(row);
    }
    const field = ProgramImporter.#invalidField(row);
    if (field !== null) {
      return reject(field, 'invalid');
    }
    const sourceKey = String(row.sourceKey);
    const externalId = String(row.externalId);
    const existing = await this.#programs.findBySource(sourceKey, externalId);
    if (existing?.operatorEditedAt) {
      return {
        kind: 'skipped',
        entry: {
          sourceKey: existing.sourceKey,
          externalId: existing.externalId,
          reason: 'operator_edited',
        },
      };
    }
    const record: ProgramRecord = {
      id: existing?.id ?? this.#ids.next(),
      title: String(row.title).trim(),
      sourceKey: String(row.sourceKey),
      externalId: String(row.externalId),
      retiredAt: existing?.retiredAt ?? null,
      operatorEditedAt: null,
      confirmedFields: existing?.confirmedFields ?? [],
      days: this.#days(row.days ?? []),
    };
    await this.#programs.save(record);
    await this.#library(row.days ?? []);
    return { kind: existing ? 'updated' : 'applied' };
  }

  async #retire(row: ChangeSetRow): Promise<RowOutcome> {
    const existing = await this.#programs.findBySource(
      String(row.sourceKey),
      String(row.externalId),
    );
    if (existing && existing.retiredAt === null) {
      await this.#programs.retire(existing.id, this.#clock.now());
      return { kind: 'retired' };
    }
    return { kind: 'none' };
  }

  #days(days: ChangeSetDay[]): StoredDay[] {
    return days.map((day) => ({
      id: this.#ids.next(),
      label: day.label.trim(),
      lines: day.exercises.map((exercise) => ({
        id: this.#ids.next(),
        exerciseName: exercise.name.trim(),
        setCount: exercise.sets,
        repLow: exercise.repLow,
        repHigh: exercise.repHigh,
        restSeconds: exercise.rest ?? null,
      })),
    }));
  }

  /** New names join the library; a different muscle on a confirmed name stays a conflict. */
  async #library(days: ChangeSetDay[]): Promise<void> {
    const exercises = days.flatMap((day) => day.exercises);
    await exercises.reduce<Promise<void>>(
      (prev, exercise) => prev.then(() => this.#libraryOne(exercise)),
      Promise.resolve(),
    );
  }

  async #libraryOne(exercise: ChangeSetExercise): Promise<void> {
    const normalized = ExerciseName.normalize(exercise.name);
    const existing = await this.#exercises.findByNormalized(normalized);
    const muscle = exercise.primaryMuscle ?? null;
    if (!existing) {
      await this.#exercises.save({
        id: this.#ids.next(),
        name: exercise.name.trim(),
        normalizedName: normalized,
        primaryMuscle: muscle,
        muscleConfirmed: false,
        conflictingMuscle: null,
        equipment: exercise.equipment ?? null,
        retiredAt: null,
      });
      return;
    }
    if (muscle !== null && existing.primaryMuscle !== muscle) {
      await this.#exercises.save({
        ...existing,
        ...(existing.muscleConfirmed
          ? { conflictingMuscle: muscle }
          : { primaryMuscle: existing.primaryMuscle ?? muscle }),
      });
    }
  }

  /** The first field that fails the row rules, or null when the row is a valid program. */
  static #invalidField(row: ChangeSetRow): string | null {
    const unknown = Object.keys(row).find((key) => !allowedRowFields.has(key));
    if (unknown) {
      return unknown;
    }
    if (typeof row.title !== 'string' || row.title.trim().length === 0 || row.title.length > textMax) {
      return 'title';
    }
    if (typeof row.sourceKey !== 'string' || row.sourceKey.trim().length === 0) {
      return 'sourceKey';
    }
    if (typeof row.externalId !== 'string' || row.externalId.trim().length === 0) {
      return 'externalId';
    }
    if (!Array.isArray(row.days) || row.days.length === 0) {
      return 'days';
    }
    const dayField = row.days.map((day) => ProgramImporter.#invalidDay(day));
    return dayField.find((field) => field !== null) ?? null;
  }

  static #invalidDay(day: ChangeSetDay): string | null {
    const badDayField = Object.keys(day).find((key) => !allowedDayFields.has(key));
    if (badDayField) {
      return badDayField;
    }
    if (typeof day.label !== 'string' || day.label.trim().length === 0 || day.label.length > textMax) {
      return 'label';
    }
    if (!Array.isArray(day.exercises) || day.exercises.length === 0) {
      return 'exercises';
    }
    const exerciseField = day.exercises.map(
      (exercise) => ProgramImporter.#invalidExercise(exercise),
    );
    return exerciseField.find((field) => field !== null) ?? null;
  }

  static #invalidExercise(exercise: ChangeSetExercise): string | null {
    const badField = Object.keys(exercise).find((key) => !allowedExerciseFields.has(key));
    if (badField) {
      return badField;
    }
    if (typeof exercise.name !== 'string'
      || exercise.name.trim().length === 0
      || exercise.name.length > textMax) {
      return 'name';
    }
    if (!Number.isInteger(exercise.sets) || exercise.sets < 1) {
      return 'sets';
    }
    if (!Number.isInteger(exercise.repLow) || !Number.isInteger(exercise.repHigh)
      || exercise.repLow < 1 || exercise.repLow > exercise.repHigh) {
      return 'repLow';
    }
    if (exercise.rest !== undefined && (!Number.isInteger(exercise.rest) || exercise.rest < 0)) {
      return 'rest';
    }
    return null;
  }

  /** The field path of the first deny-list match, walking every string before any write. */
  #denyHit(value: unknown, path: string): string | null {
    if (Array.isArray(value)) {
      const hits = value.map((item, index) => this.#denyHit(item, `${path}[${index}]`));
      return hits.find((hit) => hit !== null) ?? null;
    }
    if (value !== null && typeof value === 'object') {
      const hits = Object.entries(value).map(([key, item]) => (
        typeof item === 'string' && this.#guard.denied(item)
          ? `${path}.${key}`
          : this.#denyHit(item, `${path}.${key}`)
      ));
      return hits.find((hit) => hit !== null) ?? null;
    }
    return null;
  }
}
