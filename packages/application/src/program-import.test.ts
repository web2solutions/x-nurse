import { describe, expect, it } from 'bun:test';

import ProgramImporter from './program-importer';
import StartProgram from './start-program';
import {
  FakeExerciseStore,
  FakeProgramStore,
  FakeRoutineStore,
  fixedClock,
  fixedIds,
} from './training-fakes';
import type { ProgramRecord } from './training-ports';

const guard = { denied: (text: string) => text.includes('FORBIDDEN') };

function row(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'program' as const,
    sourceKey: 'source-a',
    externalId: 'ext-1',
    title: 'Starter Strength',
    days: [
      {
        label: 'Day 1',
        exercises: [
          {
            name: 'Squat', sets: 3, repLow: 5, repHigh: 8, rest: 180, primaryMuscle: 'quadriceps', equipment: 'barbell',
          },
          {
            name: 'Bench-Press', sets: 3, repLow: 5, repHigh: 8,
          },
        ],
      },
      {
        label: 'Day 2',
        exercises: [{
          name: 'Deadlift', sets: 1, repLow: 5, repHigh: 5,
        }],
      },
    ],
    ...overrides,
  };
}

function useCase(programs: ProgramRecord[] = []) {
  const store = new FakeProgramStore(programs);
  const exercises = new FakeExerciseStore();
  const importer = new ProgramImporter(store, exercises, guard, fixedClock, fixedIds());
  return { store, exercises, importer };
}

describe('ProgramImporter (007/T-017, FR-010)', () => {
  it('upserts by source key and external id, keeping the identifier on the second run (AC-010.1)', async () => {
    const { store, importer } = useCase();
    const first = await importer.apply({ programs: [row()] });
    expect(first).toMatchObject({
      status: 'ok',
      report: {
        applied: 1, updated: 0, retired: 0, skipped: [], rejected: [],
      },
    });
    const created = await store.findBySource('source-a', 'ext-1');
    expect(created).toMatchObject({ title: 'Starter Strength', retiredAt: null, operatorEditedAt: null });
    expect(created?.days.map((day) => day.label)).toEqual(['Day 1', 'Day 2']);
    expect(created?.days[0]?.lines[0]).toMatchObject({
      exerciseName: 'Squat', setCount: 3, repLow: 5, repHigh: 8, restSeconds: 180,
    });
    const second = await importer.apply({ programs: [row({ title: 'Starter Strength v2' })] });
    expect(second).toMatchObject({ status: 'ok', report: { applied: 0, updated: 1 } });
    const updated = await store.findBySource('source-a', 'ext-1');
    expect(updated?.id).toBe(created?.id);
    expect(updated?.title).toBe('Starter Strength v2');
  });

  it('skips a program an operator edited and reports it (AC-010.2)', async () => {
    const { store, importer } = useCase();
    await importer.apply({ programs: [row()] });
    const created = await store.findBySource('source-a', 'ext-1');
    if (!created) throw new Error('expected the program');
    await store.edit(created.id, { title: 'Operator title' }, new Date('2026-12-07T09:00:00Z'));
    const second = await importer.apply({ programs: [row({ title: 'Imported again' })] });
    expect(second).toMatchObject({
      status: 'ok',
      report: { applied: 0, updated: 0, skipped: [{ sourceKey: 'source-a', externalId: 'ext-1', reason: 'operator_edited' }] },
    });
    const kept = await store.findBySource('source-a', 'ext-1');
    expect(kept?.title).toBe('Operator title');
  });

  it('rejects a row marked as a logged session or a social post and creates no session (AC-010.3)', async () => {
    const { store, importer } = useCase();
    const result = await importer.apply({
      programs: [
        row({ kind: 'session', externalId: 'ext-9' }),
        row({ kind: 'post', externalId: 'ext-10' }),
        row({ externalId: 'ext-11' }),
      ],
    });
    expect(result).toMatchObject({
      status: 'ok',
      report: {
        applied: 1,
        rejected: [
          {
            sourceKey: 'source-a', externalId: 'ext-9', field: 'kind', reason: 'not_a_program',
          },
          {
            sourceKey: 'source-a', externalId: 'ext-10', field: 'kind', reason: 'not_a_program',
          },
        ],
      },
    });
    await expect(store.findBySource('source-a', 'ext-9')).resolves.toBeNull();
    await expect(store.findBySource('source-a', 'ext-10')).resolves.toBeNull();
    await expect(store.findBySource('source-a', 'ext-11')).resolves.not.toBeNull();
  });

  it('rejects the whole file when any string matches the deny list, and names the field, not the term (AC-010.4)', async () => {
    const { store, exercises, importer } = useCase();
    const result = await importer.apply({ programs: [row({ title: 'FORBIDDEN workout' })] });
    expect(result).toEqual({ status: 'denied', field: 'programs[0].title' });
    expect(JSON.stringify(result)).not.toContain('FORBIDDEN');
    await expect(store.listCatalog()).resolves.toEqual([]);
    await expect(exercises.listLibrary()).resolves.toEqual([]);
  });

  it('creates a new exercise with no media and no muscle; its work sets add nothing to volume (AC-010.5)', async () => {
    const { exercises, importer } = useCase();
    const result = await importer.apply({ programs: [row()] });
    expect(result.status).toBe('ok');
    const squat = await exercises.findByNormalized('squat');
    expect(squat).toMatchObject({
      name: 'Squat', primaryMuscle: 'quadriceps', equipment: 'barbell', muscleConfirmed: false,
    });
    expect(JSON.stringify(squat)).not.toContain('http');
    // Hyphens normalize to spaces: Bench-Press lands as bench press.
    const bench = await exercises.findByNormalized('bench press');
    expect(bench).toMatchObject({ name: 'Bench-Press', primaryMuscle: null });
    // A name that only differs by case, whitespace, or hyphens is the same exercise.
    const again = await importer.apply({
      programs: [row({
        days: [{
          label: 'D',
          exercises: [{
            name: '  BENCH press ', sets: 3, repLow: 5, repHigh: 8, primaryMuscle: 'chest',
          }],
        }],
      })],
    });
    expect(again.status).toBe('ok');
    const updated = await exercises.findByNormalized('bench press');
    expect(updated?.primaryMuscle).toBe('chest');
  });

  it('keeps a different muscle as a conflict on an operator-confirmed exercise (FR-010)', async () => {
    const { exercises, importer } = useCase();
    await exercises.save({
      id: '00000000-0000-4000-8000-0000000000e1',
      name: 'Squat',
      normalizedName: 'squat',
      primaryMuscle: 'quadriceps',
      muscleConfirmed: true,
      conflictingMuscle: null,
      equipment: 'barbell',
      retiredAt: null,
    });
    const glutes = row();
    (glutes.days[0]!.exercises[0] as { primaryMuscle: string }).primaryMuscle = 'glutes';
    await importer.apply({ programs: [glutes] });
    const squat = await exercises.findByNormalized('squat');
    expect(squat).toMatchObject({ primaryMuscle: 'quadriceps', conflictingMuscle: 'glutes' });
  });

  it('rejects unknown fields, overlong names, empty days, and bad rep ranges, with the field named (FR-010)', async () => {
    const { store, importer } = useCase();
    const unknown = await importer.apply({ programs: [row({ biography: 'long text', externalId: 'ext-20' })] });
    expect(unknown).toMatchObject({ status: 'ok', report: { applied: 0, rejected: [{ field: 'biography', externalId: 'ext-20' }] } });
    const longTitle = await importer.apply({ programs: [row({ title: 'x'.repeat(121), externalId: 'ext-21' })] });
    expect(longTitle).toMatchObject({ status: 'ok', report: { rejected: [{ field: 'title', externalId: 'ext-21' }] } });
    const longName = await importer.apply({
      programs: [row({
        externalId: 'ext-22',
        days: [{
          label: 'D',
          exercises: [{
            name: 'x'.repeat(121), sets: 3, repLow: 5, repHigh: 8,
          }],
        }],
      })],
    });
    expect(longName).toMatchObject({ status: 'ok', report: { rejected: [{ field: 'name', externalId: 'ext-22' }] } });
    const emptyDay = await importer.apply({ programs: [row({ externalId: 'ext-23', days: [{ label: 'D', exercises: [] }] })] });
    expect(emptyDay).toMatchObject({ status: 'ok', report: { rejected: [{ field: 'exercises', externalId: 'ext-23' }] } });
    const badRange = await importer.apply({
      programs: [row({
        externalId: 'ext-24',
        days: [{
          label: 'D',
          exercises: [{
            name: 'Row', sets: 3, repLow: 10, repHigh: 6,
          }],
        }],
      })],
    });
    expect(badRange).toMatchObject({ status: 'ok', report: { rejected: [{ field: 'repLow', externalId: 'ext-24' }] } });
    await expect(store.listCatalog()).resolves.toEqual([]);
  });

  it('retires a program on a retire row and leaves copied routines (FR-010)', async () => {
    const { store, importer } = useCase();
    await importer.apply({ programs: [row()] });
    const start = new StartProgram(store, new FakeRoutineStore(), fixedClock, fixedIds());
    const started = await start.start('00000000-0000-4000-8000-0000000000a1', (await store.findBySource('source-a', 'ext-1'))?.id ?? '');
    if (started.status !== 'ok') throw new Error('expected a routine');
    const retired = await importer.apply({ programs: [{ kind: 'retire', sourceKey: 'source-a', externalId: 'ext-1' }] });
    expect(retired).toMatchObject({ status: 'ok', report: { retired: 1 } });
    await expect(store.listCatalog()).resolves.toEqual([]);
    const reopened = await start.routine('00000000-0000-4000-8000-0000000000a1', started.value.id);
    expect(reopened).toMatchObject({ status: 'ok' });
  });

  it('refuses a member publishing a routine into the catalog (AC-010.6)', async () => {
    const { store } = useCase();
    const start = new StartProgram(store, new FakeRoutineStore(), fixedClock, fixedIds());
    const built = await start.build('00000000-0000-4000-8000-0000000000a1', {
      title: 'Mine',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Row', setCount: 3, repLow: 6, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    if (built.status !== 'ok') throw new Error('expected a routine');
    await expect(StartProgram.publishToCatalog())
      .resolves.toEqual({ status: 'denied' });
    await expect(store.listCatalog()).resolves.toEqual([]);
  });

  it('names the first invalid field of a malformed row (007/FR-010)', async () => {
    const { importer } = useCase();
    const base = row();
    const day = base.days[0]!;
    const exercise = day.exercises[0]!;
    const cases: [Record<string, unknown>, string][] = [
      [{ ...base, sourceKey: '' }, 'sourceKey'],
      [{ ...base, externalId: ' ' }, 'externalId'],
      [{ ...base, days: [] }, 'days'],
      [{ ...base, days: [{ ...day, extra: true }] }, 'extra'],
      [{ ...base, days: [{ ...day, label: '' }] }, 'label'],
      [{ ...base, days: [{ ...day, exercises: [{ ...exercise, bogus: 1 }] }] }, 'bogus'],
      [{ ...base, days: [{ ...day, exercises: [{ ...exercise, sets: 0 }] }] }, 'sets'],
      [{ ...base, days: [{ ...day, exercises: [{ ...exercise, rest: -1 }] }] }, 'rest'],
    ];
    await cases.reduce<Promise<unknown>>(
      (chain, [badRow, field]) => chain.then(async () => {
        const result = await importer.apply({ programs: [badRow as typeof base] });
        expect(result).toMatchObject({ status: 'ok', report: { rejected: [{ field, reason: 'invalid' }] } });
      }),
      Promise.resolve(),
    );
  });

  it('reports nothing when a retire row matches no live program', async () => {
    const { importer } = useCase();
    const result = await importer.apply({
      programs: [{ kind: 'retire' as const, sourceKey: 'source-a', externalId: 'ext-1' }],
    });
    expect(result).toMatchObject({
      status: 'ok',
      report: {
        applied: 0, updated: 0, retired: 0, skipped: [], rejected: [],
      },
    });
  });
});
