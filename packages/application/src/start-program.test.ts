import { describe, expect, it } from 'bun:test';

import StartProgram, { routineDays } from './start-program';
import {
  FakeProgramStore, FakeRoutineStore, fixedClock, fixedIds,
} from './training-fakes';
import type { ProgramRecord } from './training-ports';

const member = '00000000-0000-4000-8000-0000000000a1';

function program(overrides: Partial<ProgramRecord> = {}): ProgramRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000b1',
    title: 'Starter Strength',
    sourceKey: 'source-a',
    externalId: 'ext-1',
    retiredAt: null,
    operatorEditedAt: null,
    confirmedFields: [],
    days: [
      {
        id: '00000000-0000-4000-8000-0000000000c1',
        label: 'Day 1',
        lines: [
          {
            id: '00000000-0000-4000-8000-0000000000d1',
            exerciseName: 'Squat',
            setCount: 3,
            repLow: 5,
            repHigh: 8,
            restSeconds: 180,
          },
          {
            id: '00000000-0000-4000-8000-0000000000d2',
            exerciseName: 'Bench Press',
            setCount: 3,
            repLow: 5,
            repHigh: 8,
            restSeconds: null,
          },
        ],
      },
      {
        id: '00000000-0000-4000-8000-0000000000c2',
        label: 'Day 2',
        lines: [
          {
            id: '00000000-0000-4000-8000-0000000000d3',
            exerciseName: 'Deadlift',
            setCount: 1,
            repLow: 5,
            repHigh: 5,
            restSeconds: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function useCase(programs: ProgramRecord[] = [program()]) {
  const catalog = new FakeProgramStore(programs);
  const routines = new FakeRoutineStore();
  const start = new StartProgram(catalog, routines, fixedClock, fixedIds());
  return { catalog, routines, start };
}

describe('StartProgram (007/T-001, FR-001, FR-002)', () => {
  it('lists the catalog without the source key or the external id (AC-001.1)', async () => {
    const { start } = useCase();
    const result = await start.catalog();
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      title: 'Starter Strength',
      days: [
        {
          label: 'Day 1',
          lines: [
            {
              exerciseName: 'Squat', setCount: 3, repLow: 5, repHigh: 8, restSeconds: 180,
            },
            {
              exerciseName: 'Bench Press', setCount: 3, repLow: 5, repHigh: 8, restSeconds: null,
            },
          ],
        },
        {
          label: 'Day 2',
          lines: [{
            exerciseName: 'Deadlift', setCount: 1, repLow: 5, repHigh: 5,
          }],
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain('source-a');
    expect(JSON.stringify(result)).not.toContain('ext-1');
  });

  it('hides a retired program from the catalog while the started copy still opens (AC-001.2)', async () => {
    const { catalog, start } = useCase();
    const started = await start.start(member, '00000000-0000-4000-8000-0000000000b1');
    if (started.status !== 'ok') throw new Error('expected a routine');
    await catalog.retire('00000000-0000-4000-8000-0000000000b1', new Date('2026-12-07T11:00:00Z'));
    await expect(start.catalog()).resolves.toEqual([]);
    await expect(start.start(member, '00000000-0000-4000-8000-0000000000b1')).resolves.toEqual({ status: 'not_found' });
    const reopened = await start.routine(member, started.value.id);
    expect(reopened).toMatchObject({ status: 'ok', value: { title: 'Starter Strength' } });
  });

  it('copies days and lines into a routine with no link back to the program (AC-002.1)', async () => {
    const { routines, start } = useCase();
    const result = await start.start(member, '00000000-0000-4000-8000-0000000000b1');
    if (result.status !== 'ok') throw new Error('expected a routine');
    const routine = result.value;
    expect(routine.memberId).toBe(member);
    expect(routine.title).toBe('Starter Strength');
    expect(routine.days.map((day) => day.label)).toEqual(['Day 1', 'Day 2']);
    expect(routine.days[0]?.lines.map((line) => line.exerciseName)).toEqual(['Squat', 'Bench Press']);
    expect(routine.days[0]?.lines[0]).toMatchObject({
      setCount: 3, repLow: 5, repHigh: 8, restSeconds: 180, targetLoadKg: null,
    });
    expect(routine).not.toHaveProperty('programId');
    expect(JSON.stringify(routine)).not.toContain('00000000-0000-4000-8000-0000000000b1');
    expect(routines.stored()).toHaveLength(1);
  });

  it('keeps the copied names when an operator renames the catalog program (AC-002.2)', async () => {
    const { catalog, start } = useCase();
    const started = await start.start(member, '00000000-0000-4000-8000-0000000000b1');
    if (started.status !== 'ok') throw new Error('expected a routine');
    await catalog.edit('00000000-0000-4000-8000-0000000000b1', {
      title: 'Renamed',
      days: [{
        label: 'Changed day',
        lines: [{
          exerciseName: 'Leg Press', setCount: 4, repLow: 10, repHigh: 12, restSeconds: null,
        }],
      }],
    }, new Date('2026-12-07T12:00:00Z'));
    const reopened = await start.routine(member, started.value.id);
    expect(reopened).toMatchObject({
      status: 'ok',
      value: { title: 'Starter Strength' },
    });
    if (reopened.status !== 'ok') throw new Error('expected the routine');
    expect(reopened.value.days[0]?.lines[0]?.exerciseName).toBe('Squat');
  });

  it('saves a hand-built routine with the days the member entered (AC-002.3)', async () => {
    const { start, routines } = useCase([]);
    const built = await start.build(member, {
      title: 'My own plan',
      days: [{
        label: 'Pull',
        lines: [
          {
            exerciseName: 'Row', setCount: 4, repLow: 6, repHigh: 10, restSeconds: 120,
          },
          {
            exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          },
        ],
      }],
    });
    if (built.status !== 'ok') throw new Error('expected a routine');
    const reopened = await start.routine(member, built.value.id);
    expect(reopened).toMatchObject({ status: 'ok', value: { title: 'My own plan' } });
    if (reopened.status !== 'ok') throw new Error('expected the routine');
    expect(reopened.value.days[0]?.lines.map((line) => line.exerciseName)).toEqual(['Row', 'Curl']);
    expect((await routines.activePlan(member))?.id).toBe(built.value.id);
  });

  it('reorders, adds, and removes lines and days of a routine (FR-002)', async () => {
    const { start } = useCase([]);
    const built = await start.build(member, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [
          {
            exerciseName: 'Row', setCount: 4, repLow: 6, repHigh: 10, restSeconds: null,
          },
          {
            exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          },
        ],
      }],
    });
    if (built.status !== 'ok') throw new Error('expected a routine');
    const edited = await start.edit(member, built.value.id, {
      title: 'Plan v2',
      days: [
        {
          label: 'B',
          lines: [{
            exerciseName: 'Pulldown', setCount: 3, repLow: 8, repHigh: 12, restSeconds: 90,
          }],
        },
        {
          label: 'A',
          lines: [{
            exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          }],
        },
      ],
    });
    expect(edited.status).toBe('ok');
    const reopened = await start.routine(member, built.value.id);
    if (reopened.status !== 'ok') throw new Error('expected the routine');
    expect(reopened.value.title).toBe('Plan v2');
    expect(reopened.value.days.map((day) => day.label)).toEqual(['B', 'A']);
    expect(reopened.value.days[1]?.lines.map((line) => line.exerciseName)).toEqual(['Curl']);
  });

  it('refuses a rep range whose low end is above the high end and an empty day (FR-001)', async () => {
    const { start } = useCase([]);
    const badRange = await start.build(member, {
      title: 'Bad',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Row', setCount: 3, repLow: 12, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    expect(badRange).toEqual({ status: 'invalid', fields: ['repLow', 'repHigh'] });
    const badSets = await start.build(member, {
      title: 'Bad',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Row', setCount: 0, repLow: 6, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    expect(badSets).toEqual({ status: 'invalid', fields: ['setCount'] });
    const emptyDay = await start.build(member, {
      title: 'Bad',
      days: [{ label: 'A', lines: [] }],
    });
    expect(emptyDay).toEqual({ status: 'invalid', fields: ['lines'] });
    const noDays = await start.build(member, { title: 'Bad', days: [] });
    expect(noDays).toEqual({ status: 'invalid', fields: ['days'] });
    const longName = await start.build(member, {
      title: 'Bad',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'x'.repeat(121), setCount: 3, repLow: 6, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    expect(longName).toEqual({ status: 'invalid', fields: ['exerciseName'] });
  });

  it('refuses to open another member’s routine', async () => {
    const { start } = useCase();
    const started = await start.start(member, '00000000-0000-4000-8000-0000000000b1');
    if (started.status !== 'ok') throw new Error('expected a routine');
    const other = '00000000-0000-4000-8000-0000000000a2';
    await expect(start.routine(other, started.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(start.edit(other, started.value.id, { title: 'x', days: [] })).resolves.toEqual({ status: 'not_found' });
    await expect(start.routines(other)).resolves.toEqual([]);
  });

  it('gives two members who start the same program two routines (FR-002)', async () => {
    const { start } = useCase();
    const first = await start.start(member, '00000000-0000-4000-8000-0000000000b1');
    const second = await start.start('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000b1');
    if (first.status !== 'ok' || second.status !== 'ok') throw new Error('expected routines');
    expect(first.value.id).not.toBe(second.value.id);
    await expect(start.routines(member)).resolves.toHaveLength(1);
  });

  it('keeps a target load when one unused line matches and clears every other line', async () => {
    const { routines, start } = useCase([]);
    const built = await start.build(member, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [
          {
            exerciseName: 'Row', setCount: 4, repLow: 6, repHigh: 10, restSeconds: null,
          },
          {
            exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          },
        ],
      }],
    });
    if (built.status !== 'ok') throw new Error('expected a routine');
    const [row, curl] = built.value.days[0]?.lines ?? [];
    if (!row || !curl) throw new Error('expected two lines');
    await routines.setTargetLoad(member, row.id, 80);
    await routines.setTargetLoad(member, curl.id, 40);
    const edited = await start.edit(member, built.value.id, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [
          {
            exerciseName: ' Row ', setCount: 4, repLow: 6, repHigh: 10, restSeconds: null,
          },
          {
            exerciseName: 'Press', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          },
          {
            exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
          },
          {
            exerciseName: 'Curl', setCount: 2, repLow: 10, repHigh: 12, restSeconds: null,
          },
        ],
      }],
    });
    if (edited.status !== 'ok') throw new Error('expected a routine');
    expect(edited.value.days[0]?.lines.map((line) => line.exerciseName)).toEqual([
      'Row', 'Press', 'Curl', 'Curl',
    ]);
    expect(edited.value.days[0]?.lines.map((line) => line.targetLoadKg)).toEqual([
      80, null, 40, null,
    ]);
    const repeated = edited.value.days[0]?.lines.filter((line) => line.exerciseName === 'Curl') ?? [];
    const [firstCurl, secondCurl] = repeated;
    if (!firstCurl || !secondCurl) throw new Error('expected two curls');
    await routines.setTargetLoad(member, firstCurl.id, 50);
    await routines.setTargetLoad(member, secondCurl.id, 60);
    const collapsed = await start.edit(member, built.value.id, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Curl', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
        }],
      }],
    });
    if (collapsed.status !== 'ok') throw new Error('expected a routine');
    expect(collapsed.value.days[0]?.lines[0]?.targetLoadKg).toBeNull();
  });

  it('refuses an edit whose rep range breaks the rules and exposes the stored days', async () => {
    const { start } = useCase();
    const built = await start.build(member, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Row', setCount: 3, repLow: 6, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    if (built.status !== 'ok') throw new Error('expected a routine');
    const edited = await start.edit(member, built.value.id, {
      title: 'Plan',
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'Row', setCount: 3, repLow: 12, repHigh: 8, restSeconds: null,
        }],
      }],
    });
    expect(edited).toEqual({ status: 'invalid', fields: ['repLow', 'repHigh'] });
    expect(routineDays(built.value).map((day) => day.label)).toEqual(['A']);
  });
});
