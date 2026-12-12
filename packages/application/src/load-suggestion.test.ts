import { describe, expect, it } from 'bun:test';

import SuggestionBox from './suggestion-box';
import TrainingSessions from './training-sessions';
import {
  FakeExerciseStore,
  FakePreferencesStore,
  FakeRoutineStore,
  FakeSessionStore,
  fixedClock,
  fixedIds,
} from './training-fakes';
import type { RoutineRecord } from './training-ports';

const member = '00000000-0000-4000-8000-0000000000a1';
const lineId = '00000000-0000-4000-8000-0000000000d1';
const dayId = '00000000-0000-4000-8000-0000000000c1';

function routine(overrides: Partial<RoutineRecord> = {}): RoutineRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000b1',
    memberId: member,
    title: 'Starter Strength',
    createdAt: new Date('2026-12-07T09:00:00Z'),
    days: [{
      id: dayId,
      label: 'Day 1',
      lines: [{
        id: lineId,
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 6,
        repHigh: 8,
        restSeconds: 180,
        targetLoadKg: null,
      }],
    }],
    ...overrides,
  };
}

function useCase() {
  const sessions = new FakeSessionStore();
  const routines = new FakeRoutineStore();
  const preferences = new FakePreferencesStore();
  const logger = new TrainingSessions(sessions, routines, new FakeExerciseStore(), fixedClock, fixedIds(), () => '2026-12-07');
  const box = new SuggestionBox(sessions, routines, preferences);
  return {
    sessions, routines, preferences, logger, box,
  };
}

async function completeWithSets(
  use: ReturnType<typeof useCase>,
  sets: { loadKg: number; reps: number }[],
  fromRoutineDay = true,
): Promise<string> {
  const opened = await use.logger.openDraft(member, fromRoutineDay ? { routineDayId: dayId } : {});
  if (opened.status !== 'ok') throw new Error('expected a draft');
  await sets.reduce<Promise<void>>(
    (prev, set) => prev.then(async () => {
      await use.logger.logSet(member, opened.value.id, {
        exerciseName: 'Squat', kind: 'work', ...set,
      });
    }),
    Promise.resolve(),
  );
  await use.logger.complete(member, opened.value.id);
  return opened.value.id;
}

describe('SuggestionBox (007/T-007, FR-005)', () => {
  it('suggests 102.5 kg when every work set reaches the high end of the range (AC-005.1)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [
      { loadKg: 97.5, reps: 8 },
      { loadKg: 100, reps: 8 },
      { loadKg: 100, reps: 9 },
    ]);
    const suggestions = await use.box.forSession(member, sessionId);
    expect(suggestions).toEqual([{
      exerciseName: 'Squat', lineId, suggestedLoadKg: 102.5, label: 'suggestion',
    }]);
  });

  it('suggests the session’s highest work-set load when one set falls below the high end (AC-005.2)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [
      { loadKg: 100, reps: 8 },
      { loadKg: 100, reps: 7 },
    ]);
    const suggestions = await use.box.forSession(member, sessionId);
    expect(suggestions).toEqual([{
      exerciseName: 'Squat', lineId, suggestedLoadKg: 100, label: 'suggestion',
    }]);
  });

  it('accepting writes the routine line’s target load and the next session’s sets start empty (AC-005.3)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    const accepted = await use.box.accept(member, sessionId, 'Squat');
    expect(accepted).toEqual({ status: 'ok', value: { lineId, targetLoadKg: 102.5 } });
    const reopened = await use.routines.find(member, '00000000-0000-4000-8000-0000000000b1');
    expect(reopened?.days[0]?.lines[0]?.targetLoadKg).toBe(102.5);
    const next = await use.logger.openDraft(member, { routineDayId: dayId });
    if (next.status !== 'ok') throw new Error('expected a draft');
    expect(next.value.sets).toEqual([]);
  });

  it('answers not_found when the routine line vanished before the accept', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    await use.routines.deleteAll(member);
    await expect(use.box.accept(member, sessionId, 'Squat'))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('dismissing leaves the target load unchanged (AC-005.4)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    await use.box.dismiss(member, sessionId, 'Squat');
    const reopened = await use.routines.find(member, '00000000-0000-4000-8000-0000000000b1');
    expect(reopened?.days[0]?.lines[0]?.targetLoadKg).toBeNull();
  });

  it('applying on completion writes the history-backed target without a separate accept (XNU-130)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    await use.box.apply(member, sessionId);
    const reopened = await use.routines.find(member, '00000000-0000-4000-8000-0000000000b1');
    expect(reopened?.days[0]?.lines[0]?.targetLoadKg).toBe(102.5);
  });

  it('does not invent a target when the session has no work set (XNU-130)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const opened = await use.logger.openDraft(member, { routineDayId: dayId });
    if (opened.status !== 'ok') throw new Error('expected a draft');
    await use.logger.logSet(member, opened.value.id, {
      exerciseName: 'Squat', kind: 'warm-up', loadKg: 20, reps: 5,
    });
    await use.logger.complete(member, opened.value.id);
    const applied = await use.box.apply(member, opened.value.id);
    expect(applied).toEqual([]);
    const reopened = await use.routines.find(member, '00000000-0000-4000-8000-0000000000b1');
    expect(reopened?.days[0]?.lines[0]?.targetLoadKg).toBeNull();
  });

  it('refuses to accept a free session into a routine, but lets it be dismissed (FR-005)', async () => {
    const use = useCase();
    const sessionId = await completeWithSets(use, [{ loadKg: 60, reps: 10 }], false);
    const suggestions = await use.box.forSession(member, sessionId);
    expect(suggestions).toEqual([{
      exerciseName: 'Squat', lineId: null, suggestedLoadKg: 60, label: 'suggestion',
    }]);
    await expect(use.box.accept(member, sessionId, 'Squat')).resolves.toEqual({ status: 'not_found' });
    await expect(use.box.dismiss(member, sessionId, 'Squat')).resolves.toEqual({ status: 'ok' });
  });

  it('uses the member’s own load step when it was changed (FR-005)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    await use.preferences.save({
      memberId: member, barKg: 10, loadStepKg: 5, shareWithOwner: false, followCode: null,
    });
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    const suggestions = await use.box.forSession(member, sessionId);
    expect(suggestions[0]?.suggestedLoadKg).toBe(105);
  });

  it('shows no suggestion for an exercise with no work set (FR-005)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const opened = await use.logger.openDraft(member, { routineDayId: dayId });
    if (opened.status !== 'ok') throw new Error('expected a draft');
    await use.logger.logSet(member, opened.value.id, {
      exerciseName: 'Squat', loadKg: 40, reps: 12, kind: 'warm-up',
    });
    await use.logger.complete(member, opened.value.id);
    await expect(use.box.forSession(member, opened.value.id)).resolves.toEqual([]);
  });

  it('refuses accept when the routine line was removed (XNU-130)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 40, reps: 8 }]);
    await use.routines.deleteAll(member);
    await expect(use.box.accept(member, sessionId, 'Squat')).resolves.toEqual({ status: 'not_found' });
  });

  it('reads no suggestion from another member’s session or a draft (FR-005)', async () => {
    const use = useCase();
    await use.routines.save(routine());
    const sessionId = await completeWithSets(use, [{ loadKg: 100, reps: 8 }]);
    await expect(use.box.forSession('00000000-0000-4000-8000-0000000000a2', sessionId)).resolves.toEqual([]);
    const draft = await use.logger.openDraft(member, { routineDayId: dayId });
    if (draft.status !== 'ok') throw new Error('expected a draft');
    await use.logger.logSet(member, draft.value.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 8, kind: 'work',
    });
    await expect(use.box.forSession(member, draft.value.id)).resolves.toEqual([]);
  });
});
