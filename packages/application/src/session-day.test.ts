import { LocalCalendar } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import TrainingSessions from './training-sessions';
import {
  FakeExerciseStore,
  FakeRoutineStore,
  FakeSessionStore,
  fixedIds,
} from './training-fakes';

const member = '00000000-0000-4000-8000-0000000000a1';

function loggerAt(instant: string, timeZone: string) {
  const sessions = new FakeSessionStore();
  const calendar = new LocalCalendar(timeZone);
  const logger = new TrainingSessions(
    sessions,
    new FakeRoutineStore(),
    new FakeExerciseStore(),
    { now: () => new Date(instant) },
    fixedIds(),
    (now) => calendar.dayOf(now),
  );
  return { sessions, logger };
}

describe('Session day from the group time zone (007/T-021, T-022, FR-012)', () => {
  it('keeps a 02:30 UTC session on the ending local day when local midnight is 03:00 UTC (AC-012.1)', async () => {
    // America/Sao_Paulo is UTC-3, so local midnight is 03:00 UTC; 02:30 UTC is 23:30 local.
    const { sessions, logger } = loggerAt('2026-12-08T02:30:00Z', 'America/Sao_Paulo');
    const opened = await logger.openDraft(member, {});
    if (opened.status !== 'ok') throw new Error('expected a draft');
    expect(opened.value.localDay).toBe('2026-12-07');
    expect(opened.value.localDay).not.toBe('2026-12-08');
    await logger.complete(member, opened.value.id);
    const stored = await sessions.find(member, opened.value.id);
    expect(stored?.localDay).toBe('2026-12-07');
  });

  it('starts the new local day only once local midnight passes (FR-012)', async () => {
    const { logger } = loggerAt('2026-12-08T03:30:00Z', 'America/Sao_Paulo');
    const opened = await logger.openDraft(member, {});
    if (opened.status !== 'ok') throw new Error('expected a draft');
    expect(opened.value.localDay).toBe('2026-12-08');
  });
});
