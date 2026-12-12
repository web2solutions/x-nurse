import { describe, expect, it } from 'bun:test';

import BackofficeTraining from './backoffice-training';
import type { OperatorContext } from './catalog-editor';
import ProgramImporter from './program-importer';
import type { ExerciseRecord, ProgramRecord } from './training-ports';
import {
  FakeExerciseStore,
  FakeProgramStore,
  fixedClock,
  fixedIds,
} from './training-fakes';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000b1',
  roles: ['catalog editor'],
  origin: '127.0.0.1',
};

const support: OperatorContext = { ...editor, roles: ['support'] };

function program(overrides: Partial<ProgramRecord> = {}): ProgramRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000c1',
    title: 'Base strength',
    sourceKey: 'source',
    externalId: 'p-1',
    retiredAt: null,
    operatorEditedAt: null,
    confirmedFields: [],
    days: [{
      id: 'day-1',
      label: 'A',
      lines: [{
        id: 'line-1',
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 6,
        repHigh: 8,
        restSeconds: null,
      }],
    }],
    ...overrides,
  };
}

function exercise(overrides: Partial<ExerciseRecord> = {}): ExerciseRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000c2',
    name: 'Squat',
    normalizedName: 'squat',
    primaryMuscle: null,
    muscleConfirmed: false,
    conflictingMuscle: 'quadriceps',
    equipment: null,
    retiredAt: null,
    ...overrides,
  };
}

function useCase(
  programs: ProgramRecord[] = [program()],
  exercises: ExerciseRecord[] = [exercise()],
) {
  const programStore = new FakeProgramStore(programs);
  const exerciseStore = new FakeExerciseStore(exercises);
  const audit: unknown[] = [];
  const service = new BackofficeTraining(programStore, exerciseStore, fixedClock, async (row) => {
    audit.push(row);
  });
  return {
    programStore, exerciseStore, audit, service,
  };
}

describe('BackofficeTraining (007/T-023, T-024, FR-013)', () => {
  it('records the title edit so the next import skips the program (AC-013.1)', async () => {
    const use = useCase();
    const edited = await use.service.editProgram(editor, program().id, { title: 'New title' });
    if (edited.status !== 'ok') throw new Error('expected the edit');
    expect(edited.value.title).toBe('New title');
    expect(edited.value.operatorEditedAt).toEqual(fixedClock.now());

    const importer = new ProgramImporter(
      use.programStore,
      use.exerciseStore,
      { denied: () => false },
      fixedClock,
      fixedIds(),
    );
    const result = await importer.apply({
      programs: [{
        sourceKey: 'source',
        externalId: 'p-1',
        title: 'Imported title',
        days: [{
          label: 'A',
          exercises: [{
            name: 'Squat', sets: 3, repLow: 6, repHigh: 8,
          }],
        }],
      }],
    });
    if (result.status !== 'ok') throw new Error('expected the import');
    expect(result.report.skipped).toEqual([{
      sourceKey: 'source', externalId: 'p-1', reason: 'operator_edited',
    }]);
    const kept = await use.programStore.find(program().id);
    expect(kept?.title).toBe('New title');
  });

  it('hides a retired program from the member catalog (AC-013.2)', async () => {
    const use = useCase();
    await expect(use.programStore.listCatalog()).resolves.toHaveLength(1);
    const retired = await use.service.retireProgram(editor, program().id);
    if (retired.status !== 'ok') throw new Error('expected the retire');
    expect(retired.value.retiredAt).toEqual(fixedClock.now());
    await expect(use.programStore.listCatalog()).resolves.toEqual([]);
    // The backoffice review list keeps the retired row, labeled by its retiredAt stamp.
    const review = await use.service.programs(editor);
    if (review.status !== 'ok') throw new Error('expected the backoffice list');
    expect(review.value).toHaveLength(1);
  });

  it('denies the operator any member session read (AC-013.3)', async () => {
    await expect(BackofficeTraining.memberSession()).resolves.toEqual({ status: 'denied' });
  });

  it('denies a support role the edit and audits the attempt (FR-013)', async () => {
    const use = useCase();
    await expect(use.service.editProgram(support, program().id, { title: 'X' }))
      .resolves.toEqual({ status: 'denied' });
    const kept = await use.programStore.find(program().id);
    expect(kept?.title).toBe('Base strength');
    expect(use.audit).toHaveLength(1);
    expect(use.audit[0]).toMatchObject({ result: 'rejected', action: 'catalog:write' });
  });

  it('confirms program fields for the launched page and rejects an unknown field', async () => {
    const use = useCase();
    const confirmed = await use.service.confirmProgramFields(editor, program().id, ['title', 'days']);
    if (confirmed.status !== 'ok') throw new Error('expected the confirm');
    expect(confirmed.value.confirmedFields).toEqual(['title', 'days']);
    await expect(use.service.confirmProgramFields(editor, program().id, ['sourceKey']))
      .resolves.toEqual({ status: 'invalid', fields: ['confirmedFields'] });
  });

  it('confirms the muscle an operator sets and clears the import conflict (FR-013)', async () => {
    const use = useCase();
    const edited = await use.service.editExercise(editor, exercise().id, {
      primaryMuscle: 'quadriceps',
      equipment: 'barbell',
    });
    if (edited.status !== 'ok') throw new Error('expected the edit');
    expect(edited.value).toMatchObject({
      primaryMuscle: 'quadriceps',
      muscleConfirmed: true,
      conflictingMuscle: null,
      equipment: 'barbell',
    });
  });

  it('retires a library exercise out of the library list (FR-013)', async () => {
    const use = useCase();
    const retired = await use.service.retireExercise(editor, exercise().id);
    if (retired.status !== 'ok') throw new Error('expected the retire');
    expect(retired.value.retiredAt).toEqual(fixedClock.now());
    await expect(use.exerciseStore.listLibrary()).resolves.toEqual([]);
  });

  it('returns not_found for an unknown program and an unknown exercise', async () => {
    const use = useCase();
    const missing = '00000000-0000-4000-8000-0000000000ff';
    await expect(use.service.editProgram(editor, missing, { title: 'X' }))
      .resolves.toEqual({ status: 'not_found' });
    await expect(use.service.retireExercise(editor, missing))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('rejects an invalid program structure and an invalid exercise name', async () => {
    const use = useCase();
    await expect(use.service.editProgram(editor, program().id, { days: [] }))
      .resolves.toEqual({ status: 'invalid', fields: ['days'] });
    await expect(use.service.editExercise(editor, exercise().id, { name: '  ' }))
      .resolves.toEqual({ status: 'invalid', fields: ['name'] });
    await expect(use.service.editProgram(editor, program().id, { title: '  ' }))
      .resolves.toEqual({ status: 'invalid', fields: ['title'] });
  });

  it('answers denied or not_found on every remaining gate and lookup (007/FR-013)', async () => {
    const use = useCase();
    const missing = '00000000-0000-4000-8000-0000000000ff';
    const outsider: OperatorContext = { ...editor, roles: ['affiliate finance'] };
    await expect(use.service.exercises(outsider)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.retireProgram(support, program().id))
      .resolves.toEqual({ status: 'denied' });
    await expect(use.service.confirmProgramFields(support, program().id, ['title']))
      .resolves.toEqual({ status: 'denied' });
    await expect(use.service.editExercise(support, exercise().id, { name: 'X' }))
      .resolves.toEqual({ status: 'denied' });
    await expect(use.service.retireExercise(support, exercise().id))
      .resolves.toEqual({ status: 'denied' });
    await expect(use.service.retireProgram(editor, missing))
      .resolves.toEqual({ status: 'not_found' });
    await expect(use.service.confirmProgramFields(editor, missing, ['title']))
      .resolves.toEqual({ status: 'not_found' });
    await expect(use.service.editExercise(editor, missing, { name: 'X' }))
      .resolves.toEqual({ status: 'not_found' });
  });
});
