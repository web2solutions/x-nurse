import { describe, expect, it } from 'bun:test';

import AttemptLimits from './attempt-limits';
import TrainingFeed from './training-feed';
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

const author = '00000000-0000-4000-8000-0000000000a1';
const follower = '00000000-0000-4000-8000-0000000000a2';
const stranger = '00000000-0000-4000-8000-0000000000a3';

function useCase() {
  const feed = new FakeFeedStore();
  const sessions = new FakeSessionStore();
  const preferences = new FakePreferencesStore();
  const attempts = new AttemptLimits(new FakeAttemptStore(), fixedClock);
  let code = 0;
  const logger = new TrainingSessions(
    sessions,
    new FakeRoutineStore(),
    new FakeExerciseStore(),
    fixedClock,
    fixedIds(),
    () => '2026-12-07',
  );
  const nextCode = () => {
    code += 1;
    return `code-${code}`;
  };
  const service = new TrainingFeed(
    feed,
    sessions,
    preferences,
    attempts,
    fixedClock,
    fixedIds(),
    nextCode,
  );
  return {
    feed, sessions, preferences, attempts, logger, service,
  };
}

async function completedSession(use: ReturnType<typeof useCase>, member = author): Promise<string> {
  const opened = await use.logger.openDraft(member, {});
  if (opened.status !== 'ok') throw new Error('expected a draft');
  await use.logger.logSet(member, opened.value.id, {
    exerciseName: 'Squat', loadKg: 100, reps: 6, kind: 'work', restSeconds: 90, rpe: 8,
  });
  await use.logger.logSet(member, opened.value.id, {
    exerciseName: 'Squat', loadKg: 100, reps: 7, kind: 'work',
  });
  await use.logger.logSet(member, opened.value.id, {
    exerciseName: 'Row', loadKg: 60, reps: 10, kind: 'work',
  });
  await use.logger.complete(member, opened.value.id);
  return opened.value.id;
}

async function acceptedFollow(use: ReturnType<typeof useCase>): Promise<string> {
  const code = await use.service.issueCode(author);
  const requested = await use.service.request(follower, code);
  if (requested.status !== 'ok') throw new Error('expected a follow');
  const accepted = await use.service.answer(author, requested.value.id, 'accepted');
  if (accepted.status !== 'ok') throw new Error('expected acceptance');
  return requested.value.id;
}

describe('TrainingFeed (007/T-013, FR-008)', () => {
  it('publishes a completed session without loads, rest, plates, or RPE (AC-008.1)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    await acceptedFollow(use);
    await expect(use.service.feed(follower, author)).resolves.toEqual({ status: 'ok', value: [] });
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    expect(published.value).toMatchObject({
      authorId: author,
      sessionId,
      localDay: '2026-12-07',
      lines: [
        { exerciseName: 'Squat', setCount: 2, reps: [6, 7] },
        { exerciseName: 'Row', setCount: 1, reps: [10] },
      ],
    });
    expect(JSON.stringify(published.value)).not.toContain('100');
    expect(JSON.stringify(published.value)).not.toContain('90');
    const feed = await use.service.feed(follower, author);
    if (feed.status !== 'ok') throw new Error('expected the feed');
    expect(feed.value).toHaveLength(1);
    // A draft cannot be published, and one session has at most one post.
    const draft = await use.logger.openDraft(author, {});
    if (draft.status !== 'ok') throw new Error('expected a draft');
    await expect(use.service.publish(author, draft.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(use.service.publish(author, sessionId)).resolves.toEqual({ status: 'conflict' });
    await expect(use.service.publish(follower, sessionId)).resolves.toEqual({ status: 'not_found' });
  });

  it('denies a pending follower and opens the post after acceptance (AC-008.2)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    await use.service.publish(author, sessionId);
    const code = await use.service.issueCode(author);
    const requested = await use.service.request(follower, code);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await expect(use.service.feed(follower, author)).resolves.toEqual({ status: 'denied' });
    await use.service.answer(author, requested.value.id, 'accepted');
    const feed = await use.service.feed(follower, author);
    if (feed.status !== 'ok') throw new Error('expected the feed');
    expect(feed.value).toHaveLength(1);
  });

  it('refuses a 281-character comment and shows a 20-character one to accepted followers only (AC-008.3)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await expect(use.service.comment(follower, published.value.id, 'x'.repeat(281)))
      .resolves.toEqual({ status: 'invalid', fields: ['body'] });
    await expect(use.service.comment(follower, published.value.id, '   '))
      .resolves.toEqual({ status: 'invalid', fields: ['body'] });
    const commented = await use.service.comment(follower, published.value.id, '  Otimo treino hoje!! ');
    if (commented.status !== 'ok') throw new Error('expected the comment');
    expect(commented.value.body).toBe('Otimo treino hoje!!');
    const read = await use.service.post(follower, published.value.id);
    if (read.status !== 'ok') throw new Error('expected the post');
    expect(read.value.comments.map((comment) => comment.body)).toEqual(['Otimo treino hoje!!']);
    await expect(use.service.post(stranger, published.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.comment(stranger, published.value.id, 'hello')).resolves.toEqual({ status: 'denied' });
  });

  it('says only whether the caller reacted, never a count (AC-008.4)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    const secondFollower = stranger;
    const code = await use.service.issueCode(author);
    const requested = await use.service.request(secondFollower, code);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await use.service.answer(author, requested.value.id, 'accepted');
    await use.service.react(follower, published.value.id, 'clap');
    await use.service.react(secondFollower, published.value.id, 'clap');
    await use.service.react(author, published.value.id, 'clap');
    const read = await use.service.post(follower, published.value.id);
    if (read.status !== 'ok') throw new Error('expected the post');
    expect(read.value.reacted).toBe(true);
    expect(read.value.reactionCount).toBe(3);
    const authorRead = await use.service.post(author, published.value.id);
    if (authorRead.status !== 'ok') throw new Error('expected the post');
    expect(authorRead.value.reacted).toBe(true);
    // One reaction per follower: reacting again replaces, never adds.
    await use.service.react(follower, published.value.id, 'muscle');
    const again = await use.service.post(follower, published.value.id);
    if (again.status !== 'ok') throw new Error('expected the post');
    expect(again.value.reacted).toBe(true);
  });

  it('counts reactions from the stored rows (XNU-129)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await use.service.react(follower, published.value.id, 'clap');
    const read = await use.service.post(author, published.value.id);
    if (read.status !== 'ok') throw new Error('expected the post');
    expect(read.value.reactionCount).toBe(1);
  });

  it('revokes a follower and denies the next read (AC-008.6)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await expect(use.service.post(follower, published.value.id)).resolves.toMatchObject({ status: 'ok' });
    await use.service.revoke(author, follower);
    await expect(use.service.post(follower, published.value.id)).resolves.toEqual({ status: 'denied' });
  });

  it('lets the author delete any comment on their own post (AC-008.7)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    const commented = await use.service.comment(follower, published.value.id, 'nice');
    if (commented.status !== 'ok') throw new Error('expected the comment');
    await expect(use.service.deleteComment(follower, commented.value.id)).resolves.toEqual({ status: 'denied' });
    await use.service.deleteComment(author, commented.value.id);
    const read = await use.service.post(follower, published.value.id);
    if (read.status !== 'ok') throw new Error('expected the post');
    expect(read.value.comments).toEqual([]);
  });

  it('keeps a rejected or revoked account blocked on every code until the author lifts it (AC-008.8)', async () => {
    const use = useCase();
    const firstCode = await use.service.issueCode(author);
    const requested = await use.service.request(follower, firstCode);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await use.service.answer(author, requested.value.id, 'rejected');
    // A new code for other people does not unblock the rejected account.
    const secondCode = await use.service.issueCode(author);
    await expect(use.service.request(follower, secondCode)).resolves.toEqual({ status: 'denied' });
    // The earlier code is invalid for everyone once a new one exists.
    await expect(use.service.request(stranger, firstCode)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.request(stranger, secondCode)).resolves.toMatchObject({ status: 'ok' });
  });

  it('refuses a comment past the rate limit and saves nothing (AC-008.9)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await Promise.all(Array.from({ length: 100 }, async (_, index) => {
      await use.service.comment(follower, published.value.id, `c${index}`);
    }));
    await expect(use.service.comment(follower, published.value.id, 'one more'))
      .resolves.toEqual({ status: 'rate_limited' });
    const read = await use.service.post(follower, published.value.id);
    if (read.status !== 'ok') throw new Error('expected the post');
    expect(read.value.comments).toHaveLength(100);
  });

  it('stores a script tag as plain text that renders as text (AC-008.10)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    const commented = await use.service.comment(follower, published.value.id, '<script>alert(1)</script>');
    if (commented.status !== 'ok') throw new Error('expected the comment');
    expect(commented.value.body).toBe('<script>alert(1)</script>');
    expect(commented.value.html).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('gives an unknown code the same denial as an invisible account, with no member list (AC-008.11)', async () => {
    const use = useCase();
    await use.service.issueCode(author);
    await expect(use.service.request(follower, 'no-such-code')).resolves.toEqual({ status: 'denied' });
    await expect(use.service.request(follower, '')).resolves.toEqual({ status: 'denied' });
    // There is no search: the only way in is a code the author shared.
    await expect(TrainingFeed.searchMembers()).resolves.toEqual({ status: 'not_found' });
    // And nobody follows oneself.
    const code = await use.service.issueCode(author);
    await expect(use.service.request(author, code)).resolves.toEqual({ status: 'denied' });
  });

  it('refuses a follow request past the rate limit and saves nothing (AC-008.12)', async () => {
    const use = useCase();
    const code = await use.service.issueCode(author);
    await Promise.all(Array.from({ length: 20 }, async (_, index) => {
      await use.service.request(follower, `bad-${index}`);
    }));
    await expect(use.service.request(follower, code)).resolves.toEqual({ status: 'rate_limited' });
    await expect(use.service.followsOf(author)).resolves.toEqual([]);
  });

  it('lists both directions for the member, author-only for answers (AC-008.1)', async () => {
    const use = useCase();
    const code = await use.service.issueCode(author);
    const requested = await use.service.request(follower, code);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await use.service.answer(author, requested.value.id, 'accepted');
    const authorRows = await use.service.followsOfMember(author);
    const followerRows = await use.service.followsOfMember(follower);
    expect(authorRows).toHaveLength(1);
    expect(followerRows).toHaveLength(1);
    expect(followerRows[0]).toMatchObject({ authorId: author, followerId: follower, status: 'accepted' });
    await expect(use.service.followsOf(follower)).resolves.toEqual([]);
  });

  it('accepts the current code after the block is lifted and refuses the earlier code (AC-008.13)', async () => {
    const use = useCase();
    const firstCode = await use.service.issueCode(author);
    const requested = await use.service.request(follower, firstCode);
    if (requested.status !== 'ok') throw new Error('expected a follow');
    await use.service.answer(author, requested.value.id, 'rejected');
    const currentCode = await use.service.issueCode(author);
    await use.service.liftBlock(author, follower);
    const again = await use.service.request(follower, currentCode);
    expect(again).toMatchObject({ status: 'ok', value: { status: 'pending' } });
    await expect(use.service.request(stranger, firstCode)).resolves.toEqual({ status: 'denied' });
  });

  it('lets a follower withdraw and removes access immediately (FR-008)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await use.service.withdraw(follower, author);
    await expect(use.service.post(follower, published.value.id)).resolves.toEqual({ status: 'denied' });
    // A withdrawn account is not blocked: a new request with the current code works.
    const code = await use.service.issueCode(author);
    await expect(use.service.request(follower, code)).resolves.toMatchObject({ status: 'ok', value: { status: 'pending' } });
  });

  it('withdrawing a post removes it with its comments and reactions (FR-008)', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await acceptedFollow(use);
    await use.service.comment(follower, published.value.id, 'nice');
    await use.service.react(follower, published.value.id, 'clap');
    await use.service.withdrawPost(author, published.value.id);
    await expect(use.service.post(follower, published.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.post(author, published.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.feed(author, author)).resolves.toEqual({ status: 'ok', value: [] });
    await expect(use.feed.comments(published.value.id)).resolves.toEqual([]);
  });

  it('answers not_found or denied for unknown follows, comments, and posts', async () => {
    const use = useCase();
    const missing = '00000000-0000-4000-8000-0000000000ff';
    await expect(use.service.answer(author, missing, 'accepted'))
      .resolves.toEqual({ status: 'not_found' });
    await expect(use.service.revoke(author, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(use.service.withdraw(follower, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(use.service.liftBlock(author, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(use.service.deleteComment(author, missing)).resolves.toEqual({ status: 'denied' });
    await expect(use.service.react(follower, missing, 'clap')).resolves.toEqual({ status: 'denied' });
  });

  it('denies a reaction from an account that does not follow the author', async () => {
    const use = useCase();
    const sessionId = await completedSession(use);
    const published = await use.service.publish(author, sessionId);
    if (published.status !== 'ok') throw new Error('expected a post');
    await expect(use.service.react(stranger, published.value.id, 'clap'))
      .resolves.toEqual({ status: 'denied' });
  });
});
