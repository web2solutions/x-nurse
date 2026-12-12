import { describe, expect, it } from 'bun:test';

import FakeAttemptStore from './fake-attempt-store';
import FakeFeedStore from './fake-feed-store';
import FakeProgramStore from './fake-program-store';
import FakeSessionStore from './fake-session-store';
import { fixedClock } from './helpers';

const member = '00000000-0000-4000-8000-0000000000a1';

describe('training fakes (007)', () => {
  it('attempt store records keys and reports a reached limit', async () => {
    const store = new FakeAttemptStore();
    const now = fixedClock.now();
    await store.record(['follow:a'], now);
    await expect(store.reached([{ key: 'follow:a', limit: 1 }], new Date(0))).resolves.toBe(true);
    await expect(store.reached([{ key: 'follow:b', limit: 1 }], new Date(0))).resolves.toBe(false);
  });

  it('session store throws when the session is missing', async () => {
    const store = new FakeSessionStore();
    const now = fixedClock.now();
    await expect(store.addSet({
      id: 's1',
      sessionId: 'missing',
      position: 1,
      exerciseName: 'Squat',
      primaryMuscle: null,
      loadKg: 100,
      reps: 6,
      kind: 'work',
      rpe: null,
      supersetGroup: null,
      restSeconds: null,
      plates: null,
    }, now)).rejects.toThrow('session missing');
    await expect(store.complete(member, 'missing', now)).rejects.toThrow('session missing');
  });

  it('program store ignores an edit of an unknown program', async () => {
    const store = new FakeProgramStore();
    await store.edit('missing', { title: 'X' }, fixedClock.now());
    await expect(store.listCatalog()).resolves.toEqual([]);
  });

  it('feed store deletes one reaction and scrubs reactions with the member', async () => {
    const store = new FakeFeedStore();
    const now = fixedClock.now();
    await store.savePost({
      id: 'p1',
      authorId: member,
      sessionId: 's1',
      localDay: '2026-12-07',
      routineTitle: null,
      lines: [],
      publishedAt: now,
      withdrawnAt: null,
    });
    const reaction = {
      id: 'r1', postId: 'p1', memberId: member, kind: 'clap', createdAt: now,
    };
    await store.saveReaction(reaction);
    await store.deleteReaction('p1', member);
    await expect(store.reaction('p1', member)).resolves.toBeNull();
    await store.saveReaction(reaction);
    await store.deleteMember(member);
    await expect(store.reaction('p1', member)).resolves.toBeNull();
    await expect(store.postsOf(member)).resolves.toEqual([]);
  });
});
