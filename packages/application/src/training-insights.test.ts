import { describe, expect, it } from 'bun:test';

import TrainingInsights from './training-insights';
import { FakeSessionStore } from './training-fakes';
import type { TrainingSessionRecord, SetRecord } from './training-ports';

const member = '00000000-0000-4000-8000-0000000000a1';

function set(overrides: Partial<SetRecord>): SetRecord {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    sessionId: '00000000-0000-4000-8000-0000000000f1',
    position: 1,
    exerciseName: 'Squat',
    primaryMuscle: 'quadriceps',
    loadKg: 100,
    reps: 6,
    kind: 'work',
    rpe: null,
    supersetGroup: null,
    restSeconds: null,
    plates: null,
    ...overrides,
  };
}

function session(
  sets: SetRecord[],
  overrides: Partial<TrainingSessionRecord> = {},
): TrainingSessionRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000f1',
    memberId: member,
    status: 'completed',
    localDay: '2026-12-06',
    routineId: null,
    routineDayId: null,
    routineTitle: null,
    updatedAt: new Date('2026-12-06T10:00:00Z'),
    completedAt: new Date('2026-12-06T10:00:00Z'),
    sets,
    ...overrides,
  };
}

describe('TrainingInsights (007/T-005, FR-004)', () => {
  it('shows the latest completed set for the exercise, labeled history, never filling inputs (AC-004.1)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ loadKg: 80, reps: 5 })]));
    const previous = await insights.previousSet(member, 'Squat');
    expect(previous).toEqual({
      loadKg: 80, reps: 5, kind: 'work', label: 'history',
    });
  });

  it('counts completed work sets per muscle, skipping warm-up, drop, and failure (AC-004.2)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([
      set({ id: '00000000-0000-4000-8000-000000000001', primaryMuscle: 'quadriceps' }),
      set({ id: '00000000-0000-4000-8000-000000000002', primaryMuscle: 'quadriceps', position: 2 }),
      set({
        id: '00000000-0000-4000-8000-000000000003', primaryMuscle: 'quadriceps', position: 3, kind: 'warm-up',
      }),
      set({
        id: '00000000-0000-4000-8000-000000000004', primaryMuscle: 'quadriceps', position: 4, kind: 'drop',
      }),
      set({
        id: '00000000-0000-4000-8000-000000000005', primaryMuscle: 'quadriceps', position: 5, kind: 'failure',
      }),
    ]));
    await expect(insights.volume(member)).resolves.toEqual({
      volume: [{ muscle: 'quadriceps', workSets: 2 }],
      unclassifiedWorkSets: 0,
    });
  });

  it('excludes a completed work set whose exercise has no primary muscle (AC-004.3)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ primaryMuscle: null })]));
    await expect(insights.volume(member)).resolves.toEqual({
      volume: [],
      unclassifiedWorkSets: 1,
    });
  });

  it('computes the Epley estimate 120.0 for 100 kg by 6, labeled estimated, and writes no target (AC-004.4)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ loadKg: 100, reps: 6 })]));
    const records = await insights.records(member);
    expect(records).toEqual([{
      exerciseName: 'Squat',
      bestLoadKg: 100,
      bestRepsAtBestLoad: 6,
      bestEstimateKg: 120.0,
      label: 'estimated',
    }]);
  });

  it('rounds the estimate to one decimal, halves away from zero, and gives reps of 0 no estimate (FR-004)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ loadKg: 52.5, reps: 7 })]));
    await store.create(session([set({ loadKg: 60, reps: 0 })], {
      id: '00000000-0000-4000-8000-0000000000f2',
      localDay: '2026-12-07',
    }));
    const records = await insights.records(member);
    // 52.5 * (1 + 7/30) = 64.75 -> 64.8 (half away from zero), better than no estimate at 0 reps.
    expect(records[0]?.bestEstimateKg).toBe(64.8);
    const zero = await TrainingInsights.estimate(60, 0);
    expect(zero).toBeNull();
  });

  it('keeps a warm-up out of the best load: 200 kg warm-up, 100 kg work, best is 100 kg (AC-004.5)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([
      set({
        id: '00000000-0000-4000-8000-000000000001', loadKg: 200, reps: 3, kind: 'warm-up',
      }),
      set({
        id: '00000000-0000-4000-8000-000000000002', position: 2, loadKg: 100, reps: 6,
      }),
    ]));
    const records = await insights.records(member);
    expect(records[0]?.bestLoadKg).toBe(100);
    // The estimate also ignores the warm-up: 100 * (1 + 6/30) = 120.0.
    expect(records[0]?.bestEstimateKg).toBe(120.0);
  });

  it('reads nothing from drafts (AC-003.4)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ loadKg: 80, reps: 5 })], { status: 'draft', completedAt: null }));
    await expect(insights.previousSet(member, 'Squat')).resolves.toBeNull();
    await expect(insights.volume(member)).resolves.toEqual({ volume: [], unclassifiedWorkSets: 0 });
    await expect(insights.records(member)).resolves.toEqual([]);
  });

  it('picks the latest completed set across sessions for the previous display (AC-004.1)', async () => {
    const store = new FakeSessionStore();
    const insights = new TrainingInsights(store);
    await store.create(session([set({ loadKg: 80, reps: 5 })], { localDay: '2026-12-05' }));
    await store.create(session([set({ loadKg: 85, reps: 4 })], {
      id: '00000000-0000-4000-8000-0000000000f2',
      localDay: '2026-12-06',
      completedAt: new Date('2026-12-06T18:00:00Z'),
    }));
    await expect(insights.previousSet(member, ' squat ')).resolves.toEqual({
      loadKg: 85, reps: 4, kind: 'work', label: 'history',
    });
    await expect(insights.previousSet(member, 'Row')).resolves.toBeNull();
  });
});
