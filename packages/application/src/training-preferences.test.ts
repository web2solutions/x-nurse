import { describe, expect, it } from 'bun:test';

import TrainingPreferences from './training-preferences';
import TrainingSessions from './training-sessions';
import {
  FakeExerciseStore,
  FakePreferencesStore,
  FakeRoutineStore,
  FakeSessionStore,
  fixedClock,
  fixedIds,
} from './training-fakes';

const member = '00000000-0000-4000-8000-0000000000a1';

function useCase() {
  const preferences = new FakePreferencesStore();
  const prefs = new TrainingPreferences(preferences);
  const sessions = new FakeSessionStore();
  const logger = new TrainingSessions(sessions, new FakeRoutineStore(), new FakeExerciseStore(), fixedClock, fixedIds(), () => '2026-12-07');
  return {
    preferences, prefs, sessions, logger,
  };
}

describe('TrainingPreferences (007/T-009, FR-006)', () => {
  it('starts the bar at 10 kg and the step at 2.5 kg (AC-006.1)', async () => {
    const { prefs } = useCase();
    await expect(prefs.read(member)).resolves.toEqual({
      memberId: member, barKg: 10, loadStepKg: 2.5, shareWithOwner: false, followCode: null,
    });
  });

  it('stores a bar of 15 kg and a step of 5 kg on the server (AC-006.2)', async () => {
    const { prefs, preferences } = useCase();
    const saved = await prefs.update(member, { barKg: 15, loadStepKg: 5 });
    expect(saved.status).toBe('ok');
    await expect(preferences.read(member)).resolves.toMatchObject({ barKg: 15, loadStepKg: 5 });
    await expect(prefs.read(member)).resolves.toMatchObject({ barKg: 15, loadStepKg: 5 });
  });

  it('refuses a bar above 1000 kg, a negative bar, and a step of 0 or less (FR-006)', async () => {
    const { prefs } = useCase();
    await expect(prefs.update(member, { barKg: 1000.5 })).resolves.toEqual({ status: 'invalid', fields: ['barKg'] });
    await expect(prefs.update(member, { barKg: -1 })).resolves.toEqual({ status: 'invalid', fields: ['barKg'] });
    await expect(prefs.update(member, { barKg: 1000 })).resolves.toMatchObject({ status: 'ok' });
    await expect(prefs.update(member, { loadStepKg: 0 })).resolves.toEqual({ status: 'invalid', fields: ['loadStepKg'] });
    await expect(prefs.update(member, { loadStepKg: -2.5 })).resolves.toEqual({ status: 'invalid', fields: ['loadStepKg'] });
  });

  it('writes the measured rest onto the set and reads it back (AC-006.3)', async () => {
    const { logger } = useCase();
    const opened = await logger.openDraft(member, {});
    if (opened.status !== 'ok') throw new Error('expected a draft');
    const logged = await logger.logSet(member, opened.value.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work', restSeconds: 90,
    });
    if (logged.status !== 'ok') throw new Error('expected the set');
    expect(logged.value.restSeconds).toBe(90);
    const reopened = await logger.session(member, opened.value.id);
    if (reopened.status !== 'ok') throw new Error('expected the session');
    expect(reopened.value.sets[0]?.restSeconds).toBe(90);
    const noTimer = await logger.logSet(member, opened.value.id, {
      exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work',
    });
    if (noTimer.status !== 'ok') throw new Error('expected the set');
    expect(noTimer.value.restSeconds).toBeNull();
  });

  it('breaks 60 kg on a 10 kg bar into one 25 kg plate per side, stored on the set (AC-006.4)', async () => {
    const { prefs, logger } = useCase();
    const breakdown = await prefs.plates(member, 60);
    expect(breakdown).toEqual({ barKg: 10, platesKg: [25], remainderKg: 0 });
    const opened = await logger.openDraft(member, {});
    if (opened.status !== 'ok') throw new Error('expected a draft');
    const logged = await logger.logSet(member, opened.value.id, {
      exerciseName: 'Squat', loadKg: 60, reps: 6, kind: 'work', plates: breakdown,
    });
    if (logged.status !== 'ok') throw new Error('expected the set');
    expect(logged.value.plates).toEqual({ barKg: 10, platesKg: [25], remainderKg: 0 });
    const reopened = await logger.session(member, opened.value.id);
    if (reopened.status !== 'ok') throw new Error('expected the session');
    expect(reopened.value.sets[0]?.plates).toEqual({ barKg: 10, platesKg: [25], remainderKg: 0 });
  });

  it('invents no plate smaller than 1.25 kg: 61 kg keeps a 0.5 kg remainder (AC-006.4)', async () => {
    const { prefs } = useCase();
    await expect(prefs.plates(member, 61))
      .resolves.toEqual({ barKg: 10, platesKg: [25], remainderKg: 0.5 });
  });

  it('invents no plate when the load is below the bar or the difference cannot split (FR-006)', async () => {
    const { prefs } = useCase();
    // Below the bar: the whole difference is the remainder, no plate.
    await expect(prefs.plates(member, 7.5))
      .resolves.toEqual({ barKg: 10, platesKg: [], remainderKg: 2.5 });
    // 10.001 kg over the bar does not split into two equal gram amounts.
    await expect(prefs.plates(member, 10.001))
      .resolves.toEqual({ barKg: 10, platesKg: [], remainderKg: 0.001 });
    // Several plates, heaviest first: 142.5 kg per side is 25×5 + 15 + 2.5.
    await expect(prefs.plates(member, 295)).resolves.toEqual({
      barKg: 10, platesKg: [25, 25, 25, 25, 25, 15, 2.5], remainderKg: 0,
    });
  });

  it('uses the member’s own bar weight for the breakdown (FR-006)', async () => {
    const { prefs } = useCase();
    await prefs.update(member, { barKg: 20 });
    await expect(prefs.plates(member, 60))
      .resolves.toEqual({ barKg: 20, platesKg: [20], remainderKg: 0 });
  });

  it('refuses a breakdown for a load that fails the set rules (FR-006)', async () => {
    const { prefs } = useCase();
    await expect(prefs.plates(member, 1001)).resolves.toBeNull();
    await expect(prefs.plates(member, -1)).resolves.toBeNull();
  });
});
