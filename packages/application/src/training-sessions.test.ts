import { describe, expect, it } from 'bun:test';

import TrainingSessions from './training-sessions';
import {
  FakeExerciseStore,
  FakeRoutineStore,
  FakeSessionStore,
  fixedClock,
  fixedIds,
} from './training-fakes';
import type { RoutineRecord, TrainingSessionRecord } from './training-ports';
import type { Clock } from './ports';

const member = '00000000-0000-4000-8000-0000000000a1';

function routine(): RoutineRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000b1',
    memberId: member,
    title: 'Starter Strength',
    createdAt: new Date('2026-12-07T09:00:00Z'),
    days: [{
      id: '00000000-0000-4000-8000-0000000000c1',
      label: 'Day 1',
      lines: [{
        id: '00000000-0000-4000-8000-0000000000d1',
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 5,
        repHigh: 8,
        restSeconds: 180,
        targetLoadKg: null,
      }],
    }],
  };
}

function useCase(clock: Clock = fixedClock) {
  const sessions = new FakeSessionStore();
  const routines = new FakeRoutineStore();
  const exercises = new FakeExerciseStore();
  const logger = new TrainingSessions(sessions, routines, exercises, clock, fixedIds(), () => '2026-12-07');
  return {
    sessions, routines, exercises, logger,
  };
}

async function openDraft(logger: TrainingSessions): Promise<TrainingSessionRecord> {
  const opened = await logger.openDraft(member, {});
  if (opened.status !== 'ok') throw new Error('expected a draft');
  return opened.value;
}

describe('TrainingSessions (007/T-003, FR-003)', () => {
  it('stores a work set of 100 kg for 6 reps at RPE 8 in a superset, with the exercise name (AC-003.1)', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    const logged = await logger.logSet(member, draft.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work', rpe: 8, supersetGroup: 'A',
    });
    if (logged.status !== 'ok') throw new Error('expected the set');
    expect(logged.value).toMatchObject({
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work', rpe: 8, supersetGroup: 'A', position: 1,
    });
    const reopened = await logger.session(member, draft.id);
    if (reopened.status !== 'ok') throw new Error('expected the session');
    expect(reopened.value.sets).toHaveLength(1);
    expect(reopened.value.sets[0]?.position).toBe(1);
  });

  it('refuses RPE 0 or 11, a load above 1000 kg, a fractional load beyond three decimals, and reps above 100 (AC-003.2)', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    const base = {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work' as const,
    };
    await expect(logger.logSet(member, draft.id, { ...base, rpe: 0 })).resolves.toEqual({ status: 'invalid', fields: ['rpe'] });
    await expect(logger.logSet(member, draft.id, { ...base, rpe: 11 })).resolves.toEqual({ status: 'invalid', fields: ['rpe'] });
    await expect(logger.logSet(member, draft.id, { ...base, loadKg: 1000.5 })).resolves.toEqual({ status: 'invalid', fields: ['loadKg'] });
    await expect(logger.logSet(member, draft.id, { ...base, loadKg: 1000 })).resolves.toMatchObject({ status: 'ok' });
    await expect(logger.logSet(member, draft.id, { ...base, loadKg: 20.0001 })).resolves.toEqual({ status: 'invalid', fields: ['loadKg'] });
    await expect(logger.logSet(member, draft.id, { ...base, reps: 101 })).resolves.toEqual({ status: 'invalid', fields: ['reps'] });
    await expect(logger.logSet(member, draft.id, { ...base, reps: 2.5 })).resolves.toEqual({ status: 'invalid', fields: ['reps'] });
  });

  it('refuses to complete a draft with no sets, and it stays a draft (AC-003.3)', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    await expect(logger.complete(member, draft.id)).resolves.toEqual({ status: 'invalid', fields: ['sets'] });
    const reopened = await logger.session(member, draft.id);
    expect(reopened).toMatchObject({ status: 'ok', value: { status: 'draft' } });
  });

  it('keeps drafts out of history (AC-003.4)', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    await logger.logSet(member, draft.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work',
    });
    await expect(logger.history(member)).resolves.toEqual([]);
    await logger.complete(member, draft.id);
    const history = await logger.history(member);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ status: 'completed', completedAt: fixedClock.now() });
  });

  it('starts a draft from a routine day, snapshotting the routine, or free without one (FR-003)', async () => {
    const { logger, routines } = useCase();
    await routines.save(routine());
    const fromRoutine = await logger.openDraft(member, {
      routineDayId: '00000000-0000-4000-8000-0000000000c1',
    });
    if (fromRoutine.status !== 'ok') throw new Error('expected a draft');
    expect(fromRoutine.value).toMatchObject({
      routineId: '00000000-0000-4000-8000-0000000000b1',
      routineDayId: '00000000-0000-4000-8000-0000000000c1',
      routineTitle: 'Starter Strength',
    });
    const free = await logger.openDraft(member, {});
    if (free.status !== 'ok') throw new Error('expected a draft');
    expect(free.value).toMatchObject({ routineId: null, routineDayId: null, routineTitle: null });
    const missing = await logger.openDraft(member, { routineDayId: '00000000-0000-4000-8000-000000000099' });
    expect(missing).toEqual({ status: 'not_found' });
  });

  it('snapshots the primary muscle of a library exercise onto the set (FR-003)', async () => {
    const { logger, exercises } = useCase();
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
    const draft = await openDraft(logger);
    const logged = await logger.logSet(member, draft.id, {
      exerciseName: ' squat ', loadKg: 100, reps: 6, kind: 'work',
    });
    if (logged.status !== 'ok') throw new Error('expected the set');
    expect(logged.value.primaryMuscle).toBe('quadriceps');
    const unknown = await logger.logSet(member, draft.id, {
      exerciseName: 'Made Up', loadKg: 10, reps: 6, kind: 'work',
    });
    if (unknown.status !== 'ok') throw new Error('expected the set');
    expect(unknown.value.primaryMuscle).toBeNull();
  });

  it('refuses to log into or complete another member’s session, or a completed one (FR-003)', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    const other = '00000000-0000-4000-8000-0000000000a2';
    await expect(logger.logSet(other, draft.id, {
      exerciseName: 'Squat', loadKg: 10, reps: 6, kind: 'work',
    }))
      .resolves.toEqual({ status: 'not_found' });
    await expect(logger.complete(other, draft.id)).resolves.toEqual({ status: 'not_found' });
    await logger.logSet(member, draft.id, {
      exerciseName: 'Squat', loadKg: 10, reps: 6, kind: 'work',
    });
    await logger.complete(member, draft.id);
    await expect(logger.logSet(member, draft.id, {
      exerciseName: 'Squat', loadKg: 10, reps: 6, kind: 'work',
    }))
      .resolves.toEqual({ status: 'invalid', fields: ['status'] });
  });

  it('deletes a draft last updated more than 24 hours ago and keeps it out of history (AC-003.5)', async () => {
    const clock: Clock = { now: () => new Date('2026-12-07T10:00:00Z') };
    const { sessions, logger } = useCase(clock);
    const stale = await openDraft(logger);
    await logger.logSet(member, stale.id, {
      exerciseName: 'Squat', loadKg: 10, reps: 6, kind: 'work',
    });
    const recent = await openDraft(logger);
    const done = await openDraft(logger);
    await logger.logSet(member, done.id, {
      exerciseName: 'Row', loadKg: 40, reps: 8, kind: 'work',
    });
    await logger.complete(member, done.id);
    // The stale draft and the completed session age past 24 hours; the recent draft does not.
    const staleSession = await sessions.findAny(stale.id);
    const doneSession = await sessions.findAny(done.id);
    if (!staleSession || !doneSession) throw new Error('expected sessions');
    const old = new Date('2026-12-05T09:00:00Z');
    await sessions.create({ ...staleSession, updatedAt: old });
    await sessions.create({ ...doneSession, updatedAt: old });
    const swept = await logger.sweepDrafts(new Date('2026-12-07T10:00:00Z'));
    expect(swept).toBe(1);
    await expect(logger.session(member, stale.id)).resolves.toEqual({ status: 'not_found' });
    await expect(sessions.findAny(recent.id)).resolves.not.toBeNull();
    await expect(sessions.findAny(done.id)).resolves.toMatchObject({ status: 'completed' });
    const history = await logger.history(member);
    expect(history.map((session) => session.id)).toEqual([done.id]);
  });

  it('answers ok when a completed session is completed again', async () => {
    const { logger } = useCase();
    const draft = await openDraft(logger);
    await logger.logSet(member, draft.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work',
    });
    const first = await logger.complete(member, draft.id);
    const second = await logger.complete(member, draft.id);
    expect(first.status).toBe('ok');
    expect(second.status).toBe('ok');
    if (first.status === 'ok' && second.status === 'ok') {
      expect(second.value.completedAt).toEqual(first.value.completedAt);
    }
  });
});
