import {
  ExerciseName,
  OperatorGate,
  ProgramRules,
  type OperatorRole,
} from '@x-nurse/domain';

import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';
import type {
  DayInput,
  ExerciseRecord,
  ExerciseStore,
  ProgramRecord,
  ProgramStore,
} from './training-ports';

export type BackofficeResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

type AuditSink = ConstructorParameters<typeof OperatorGate>[0];

const ok = <T>(value: T): { status: 'ok'; value: T } => ({ status: 'ok', value });

/** The program fields an operator can confirm for the launched public pages (007/FR-009). */
export const confirmableProgramFields = ['title', 'days'] as const;

/**
 * Backoffice training editing (007/FR-013): a catalog editor edits and retires a shared
 * program and a library exercise; the edit stamps the record so the next import skips it
 * (FR-010), and the muscle the operator sets counts as confirmed. Every call passes the role
 * gate, which audits every attempt. No method here opens a member's session, routine, post,
 * or measurement.
 */
export default class BackofficeTraining {
  readonly #programs: ProgramStore;

  readonly #exercises: ExerciseStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  constructor(
    programs: ProgramStore,
    exercises: ExerciseStore,
    clock: Clock,
    audit: AuditSink,
  ) {
    this.#programs = programs;
    this.#exercises = exercises;
    this.#clock = clock;
    this.#gate = new OperatorGate(audit);
  }

  /** The shared program catalog with provenance, for the backoffice list (FR-013). */
  async programs(operator: OperatorContext): Promise<BackofficeResult<ProgramRecord[]>> {
    if (!await this.#allowed(operator, 'programs', 'catalog:read')) {
      return { status: 'denied' };
    }
    return ok(await this.#programs.listForBackoffice());
  }

  /** The exercise library, for the backoffice list (FR-013). */
  async exercises(operator: OperatorContext): Promise<BackofficeResult<ExerciseRecord[]>> {
    if (!await this.#allowed(operator, 'exercises', 'catalog:read')) {
      return { status: 'denied' };
    }
    return ok(await this.#exercises.listLibrary());
  }

  /** Edits the title or the structure; the stamp makes the next import skip it (AC-013.1). */
  async editProgram(
    operator: OperatorContext,
    id: string,
    patch: { title?: string | undefined; days?: DayInput[] | undefined },
  ): Promise<BackofficeResult<ProgramRecord>> {
    if (!await this.#allowed(operator, `program:${id}`)) {
      return { status: 'denied' };
    }
    const program = await this.#programs.find(id);
    if (!program) {
      return { status: 'not_found' };
    }
    const fields = BackofficeTraining.#programPatchFields(patch);
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    await this.#programs.edit(id, patch, this.#clock.now());
    const reloaded = await this.#programs.find(id);
    return reloaded ? ok(reloaded) : { status: 'not_found' };
  }

  /** Retiring removes the program from the catalog the members see (AC-013.2). */
  async retireProgram(
    operator: OperatorContext,
    id: string,
  ): Promise<BackofficeResult<ProgramRecord>> {
    if (!await this.#allowed(operator, `program:${id}:retire`)) {
      return { status: 'denied' };
    }
    const program = await this.#programs.find(id);
    if (!program) {
      return { status: 'not_found' };
    }
    await this.#programs.retire(id, this.#clock.now());
    const reloaded = await this.#programs.find(id);
    return reloaded ? ok(reloaded) : { status: 'not_found' };
  }

  /** Confirms the fields the launched public page can show (007/FR-009). */
  async confirmProgramFields(
    operator: OperatorContext,
    id: string,
    fields: string[],
  ): Promise<BackofficeResult<ProgramRecord>> {
    if (!await this.#allowed(operator, `program:${id}:confirm`)) {
      return { status: 'denied' };
    }
    const program = await this.#programs.find(id);
    if (!program) {
      return { status: 'not_found' };
    }
    const known = fields.filter(
      (field) => (confirmableProgramFields as readonly string[]).includes(field),
    );
    if (known.length !== fields.length) {
      return { status: 'invalid', fields: ['confirmedFields'] };
    }
    const next: ProgramRecord = {
      ...program,
      confirmedFields: [...new Set(fields)],
      operatorEditedAt: this.#clock.now(),
    };
    await this.#programs.save(next);
    return ok(next);
  }

  /** Edits the library exercise; the operator-set muscle counts as confirmed (FR-013). */
  async editExercise(
    operator: OperatorContext,
    id: string,
    patch: {
      name?: string | undefined;
      primaryMuscle?: string | null | undefined;
      equipment?: string | null | undefined;
    },
  ): Promise<BackofficeResult<ExerciseRecord>> {
    if (!await this.#allowed(operator, `exercise:${id}`)) {
      return { status: 'denied' };
    }
    const exercise = await this.#exercises.find(id);
    if (!exercise) {
      return { status: 'not_found' };
    }
    const fields = BackofficeTraining.#exercisePatchFields(patch);
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const name = patch.name?.trim() ?? exercise.name;
    const renamed = patch.name !== undefined;
    const muscleSet = patch.primaryMuscle !== undefined;
    const next: ExerciseRecord = {
      ...exercise,
      name,
      normalizedName: renamed ? ExerciseName.normalize(name) : exercise.normalizedName,
      primaryMuscle: muscleSet ? patch.primaryMuscle ?? null : exercise.primaryMuscle,
      muscleConfirmed: muscleSet ? true : exercise.muscleConfirmed,
      conflictingMuscle: muscleSet ? null : exercise.conflictingMuscle,
      equipment: patch.equipment === undefined ? exercise.equipment : patch.equipment,
    };
    await this.#exercises.save(next);
    return ok(next);
  }

  async retireExercise(
    operator: OperatorContext,
    id: string,
  ): Promise<BackofficeResult<ExerciseRecord>> {
    if (!await this.#allowed(operator, `exercise:${id}:retire`)) {
      return { status: 'denied' };
    }
    const exercise = await this.#exercises.find(id);
    if (!exercise) {
      return { status: 'not_found' };
    }
    const next: ExerciseRecord = { ...exercise, retiredAt: this.#clock.now() };
    await this.#exercises.save(next);
    return ok(next);
  }

  /** An operator never opens a member's session, routine, post, or measurement (AC-013.3). */
  static async memberSession(): Promise<{ status: 'denied' }> {
    return { status: 'denied' };
  }

  static #programPatchFields(patch: {
    title?: string | undefined;
    days?: DayInput[] | undefined;
  }): string[] {
    if (patch.title !== undefined && patch.title.trim().length === 0) {
      return ['title'];
    }
    if (patch.days !== undefined) {
      return ProgramRules.invalidFields({ days: patch.days });
    }
    return [];
  }

  static #exercisePatchFields(patch: { name?: string | undefined }): string[] {
    const name = patch.name?.trim();
    if (name !== undefined && (name.length === 0 || name.length > ProgramRules.nameMax)) {
      return ['name'];
    }
    return [];
  }

  async #allowed(
    operator: OperatorContext,
    target: string,
    action: 'catalog:write' | 'catalog:read' = 'catalog:write',
  ): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action,
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
