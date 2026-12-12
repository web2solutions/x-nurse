import { LogRedaction } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import AttemptLimits from './attempt-limits';
import TrainingFeed from './training-feed';
import TrainingPrivacy from './training-privacy';
import TrainingSessions from './training-sessions';
import {
  FakeAttemptStore,
  FakeExerciseStore,
  FakeFeedStore,
  FakePreferencesStore,
  FakeRoutineStore,
  FakeSessionStore,
  fixedClock,
  fixedIds,
} from './training-fakes';
import { defaultPreferences } from './training-preferences';

const memberA = '00000000-0000-4000-8000-0000000000a1';
const memberB = '00000000-0000-4000-8000-0000000000a2';

function useCase() {
  const routines = new FakeRoutineStore();
  const sessions = new FakeSessionStore();
  const preferences = new FakePreferencesStore();
  const feed = new FakeFeedStore();
  const logger = new TrainingSessions(sessions, routines, new FakeExerciseStore(), fixedClock, fixedIds(), () => '2026-12-07');
  const service = new TrainingFeed(feed, sessions, preferences, new AttemptLimits(new FakeAttemptStore(), fixedClock), fixedClock, fixedIds(), () => 'code-1');
  const privacy = new TrainingPrivacy(routines, sessions, preferences, feed);
  return {
    routines, sessions, preferences, feed, logger, service, privacy,
  };
}

async function sessionWithSet(use: ReturnType<typeof useCase>, member = memberA): Promise<string> {
  const opened = await use.logger.openDraft(member, {});
  if (opened.status !== 'ok') throw new Error('expected a draft');
  await use.logger.logSet(member, opened.value.id, {
    exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work', restSeconds: 90,
  });
  await use.logger.complete(member, opened.value.id);
  return opened.value.id;
}

describe('TrainingPrivacy (007/T-019, FR-011)', () => {
  it('denies member B every read of member A’s session and returns no load (AC-011.1)', async () => {
    const use = useCase();
    const sessionId = await sessionWithSet(use);
    await expect(use.logger.session(memberB, sessionId)).resolves.toEqual({ status: 'not_found' });
    await expect(use.privacy.ownerSessions(memberB, memberA)).resolves.toEqual({ status: 'denied' });
    await expect(use.privacy.memberSessions(memberA)).resolves.toHaveLength(1);
  });

  it('denies the group owner while sharing is off, with no values and no count (AC-011.2)', async () => {
    const use = useCase();
    await sessionWithSet(use);
    const read = await use.privacy.ownerSessions('owner-of-group', memberA);
    expect(read).toEqual({ status: 'denied' });
    expect(JSON.stringify(read)).not.toContain('100');
    expect(JSON.stringify(read)).not.toContain('count');
  });

  it('lets the owner read sessions with loads while sharing is on, and denies again when off (AC-011.3)', async () => {
    const use = useCase();
    const sessionId = await sessionWithSet(use);
    await use.privacy.setShare(memberA, true);
    const on = await use.privacy.ownerSessions('owner-of-group', memberA);
    if (on.status !== 'ok') throw new Error('expected sessions');
    expect(on.value[0]?.sets[0]).toMatchObject({ loadKg: 100, restSeconds: 90 });
    expect(on.value[0]?.id).toBe(sessionId);
    await use.privacy.setShare(memberA, false);
    await expect(use.privacy.ownerSessions('owner-of-group', memberA)).resolves.toEqual({ status: 'denied' });
    // Only the member turns the flag; the owner cannot.
    await expect(use.privacy.setShare('owner-of-group', true, memberA)).resolves.toEqual({ status: 'denied' });
    await expect(use.preferences.read(memberA)).resolves.toMatchObject({ shareWithOwner: false });
  });

  it('refuses a log for a member without an account and stores no row (AC-011.4)', async () => {
    const use = useCase();
    await expect(TrainingPrivacy.createForDependent())
      .resolves.toEqual({ status: 'denied' });
    await expect(use.privacy.memberSessions(memberA)).resolves.toEqual([]);
  });

  it('exports every training record of the member (AC-011.5)', async () => {
    const use = useCase();
    const sessionId = await sessionWithSet(use);
    await use.service.publish(memberA, sessionId);
    const exported = await use.privacy.exportData(memberA);
    expect(exported.sessions).toHaveLength(1);
    expect(exported.posts).toHaveLength(1);
    expect(exported.preferences).toBeNull();
    expect(JSON.stringify(exported)).toContain('Squat');
  });

  it('deletes one member’s rows while the other member and the group remain (AC-011.5, AC-011.7)', async () => {
    const use = useCase();
    const sessionA = await sessionWithSet(use, memberA);
    await use.service.publish(memberA, sessionA);
    const code = await use.service.issueCode(memberA);
    const requested = await use.service.request(memberB, code);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await use.service.answer(memberA, requested.value.id, 'accepted');
    const post = await use.feed.postBySession(sessionA);
    if (!post) throw new Error('expected a post');
    await use.service.comment(memberB, post.id, 'nice');
    await sessionWithSet(use, memberB);
    await use.preferences.save({ ...defaultPreferences(memberA), shareWithOwner: true });
    await use.privacy.deleteMemberData(memberA);
    await expect(use.privacy.memberSessions(memberA)).resolves.toEqual([]);
    await expect(use.routines.list(memberA)).resolves.toEqual([]);
    await expect(use.preferences.read(memberA)).resolves.toBeNull();
    await expect(use.feed.followsOf(memberA)).resolves.toEqual([]);
    await expect(use.feed.postBySession(sessionA)).resolves.toBeNull();
    await expect(use.feed.comments(post.id)).resolves.toEqual([]);
    await expect(use.privacy.memberSessions(memberB)).resolves.toHaveLength(1);
  });

  it('keeps loads, reps, rest, and plates out of the application log (AC-011.6)', () => {
    const redaction = new LogRedaction();
    const entry = redaction.redact({
      action: 'training.set.logged',
      sessionId: '00000000-0000-4000-8000-0000000000f1',
      body: {
        exerciseName: 'Squat',
        loadKg: 100,
        reps: 6,
        restSeconds: 90,
        rpe: 8,
        plates: { barKg: 10, platesKg: [25], remainderKg: 0 },
      },
    });
    const text = JSON.stringify(entry);
    expect(text).toContain('training.set.logged');
    expect(text).not.toContain('100');
    expect(text).not.toContain('90');
    expect(text).not.toContain('loadKg');
    expect(text).not.toContain('restSeconds');
    expect(text).not.toContain('plates');
    expect(text).not.toContain('rpe');
  });
});
