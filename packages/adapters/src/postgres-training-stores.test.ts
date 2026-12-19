import type {
  FollowRecord,
  PostRecord,
  ProgramRecord,
  RoutineRecord,
  TrainingPreferencesRecord,
  TrainingSessionRecord,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresExerciseCatalogStore from './postgres-exercise-catalog-store';
import PostgresExerciseStore from './postgres-exercise-store';
import PostgresFeedStore from './postgres-feed-store';
import PostgresLaunchStore from './postgres-launch-store';
import PostgresPreferencesStore from './postgres-preferences-store';
import PostgresProgramStore from './postgres-program-store';
import PostgresRoutineStore from './postgres-routine-store';
import PostgresSessionStore from './postgres-session-store';
import PostgresWeightStore from './postgres-weight-store';

const groupA = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const now = new Date('2026-12-07T10:00:00Z');

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

function program(): ProgramRecord {
  return {
    id: id('1'),
    title: 'Base strength',
    sourceKey: 'source',
    externalId: 'p-1',
    retiredAt: null,
    operatorEditedAt: null,
    confirmedFields: ['title'],
    days: [{
      id: id('2'),
      label: 'A',
      lines: [{
        id: id('3'),
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 6,
        repHigh: 8,
        restSeconds: 120,
      }],
    }],
  };
}

function routine(): RoutineRecord {
  return {
    id: id('10'),
    memberId: memberA,
    title: 'My routine',
    createdAt: now,
    days: [{
      id: id('11'),
      label: 'A',
      lines: [{
        id: id('12'),
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 6,
        repHigh: 8,
        restSeconds: null,
        targetLoadKg: null,
      }],
    }],
  };
}

function session(status: 'draft' | 'completed'): TrainingSessionRecord {
  return {
    id: id('20'),
    memberId: memberA,
    status,
    localDay: '2026-12-07',
    routineId: null,
    routineDayId: null,
    routineTitle: null,
    updatedAt: now,
    completedAt: status === 'completed' ? now : null,
    sets: [],
  };
}

describe('training stores on Postgres (007/T-102, FR-001..FR-008, FR-011)', () => {
  let database: Sequelize;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      'INSERT INTO groups (id, group_id) VALUES (:groupA, :groupA)',
      { replacements: { groupA } },
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
       VALUES
         (:memberA, :groupA, 'a@example.com', 'America/Sao_Paulo', now()),
         (:memberB, :groupA, 'b@example.com', 'America/Sao_Paulo', now())`,
      { replacements: { memberA, memberB, groupA } },
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('saves and reads a program through the catalog and the operator roles', async () => {
    const store = new PostgresProgramStore(database);
    await store.save(program());
    await expect(store.listCatalog()).resolves.toHaveLength(1);
    await expect(store.findBySource('source', 'p-1')).resolves.toMatchObject({
      title: 'Base strength', confirmedFields: ['title'],
    });
    await store.edit(id('1'), { title: 'Edited' }, now);
    await expect(store.find(id('1'))).resolves.toMatchObject({
      title: 'Edited', operatorEditedAt: now,
    });
    // A days patch replaces the program days (007/AC-003.1).
    await store.edit(id('1'), {
      days: [{
        label: 'B',
        lines: [{
          exerciseName: 'Row', setCount: 3, repLow: 8, repHigh: 10, restSeconds: 90,
        }],
      }],
    }, now);
    await expect(store.find(id('1'))).resolves.toMatchObject({
      days: [{ label: 'B', lines: [{ exerciseName: 'Row', setCount: 3 }] }],
    });
    await store.retire(id('1'), now);
    await expect(store.listCatalog()).resolves.toEqual([]);
    // The backoffice review list keeps the retired row (AC-013.2); the member catalog hides it.
    await expect(store.listForBackoffice()).resolves.toHaveLength(1);
  });

  it('reads a program that has no days yet (007/FR-009 regression: empty IN list)', async () => {
    const store = new PostgresProgramStore(database);
    await store.save({
      ...program(), id: id('4'), externalId: 'p-2', days: [],
    });
    await expect(store.find(id('4'))).resolves.toMatchObject({ title: 'Base strength', days: [] });
  });

  it('saves a routine with days and lines and writes the target load', async () => {
    const store = new PostgresRoutineStore(database);
    await store.save(routine());
    const found = await store.find(memberA, id('10'));
    expect(found).toMatchObject({
      title: 'My routine',
      days: [{ lines: [{ exerciseName: 'Squat', targetLoadKg: null }] }],
    });
    await expect(store.list(memberB)).resolves.toEqual([]);
    await expect(store.setTargetLoad(memberA, id('12'), 100)).resolves.toBe(true);
    const reloaded = await store.find(memberA, id('10'));
    expect(reloaded?.days[0]?.lines[0]?.targetLoadKg).toBe(100);
  });

  it('keeps one active plan, switches, archives, and records each stretch (016/FR-008, FR-020)', async () => {
    const store = new PostgresRoutineStore(database);
    const answers = {
      goal: 'strength', daysPerWeek: 3, sessionMinutes: 60, equipment: 'gym', level: 'beginner',
    } as const;
    await store.save(routine());
    await expect(store.activePlan(memberA)).resolves.toBeNull();
    const day = (dayId: string, lineId: string) => ({
      ...routine().days[0]!,
      id: id(dayId),
      lines: [{ ...routine().days[0]!.lines[0]!, id: id(lineId) }],
    });
    await store.replacePlan({
      ...routine(), id: id('13'), plan: answers, origin: 'wizard', days: [day('16', '17')],
    }, now);
    await expect(store.activePlan(memberA)).resolves.toMatchObject({
      id: id('13'),
      plan: answers,
      origin: 'wizard',
      weekdays: null,
      archivedAt: null,
      days: [{ lines: [{ exerciseName: 'Squat' }] }],
    });
    const later = new Date('2026-12-08T10:00:00Z');
    const next = {
      ...routine(),
      id: id('14'),
      plan: { ...answers, goal: 'health' } as const,
      origin: 'wizard' as const,
      days: [day('15', '18')],
    };
    await store.replacePlan(next, later);
    await expect(store.activePlan(memberA)).resolves.toMatchObject({ id: id('14') });
    await expect(store.find(memberA, id('10'))).resolves.toMatchObject({ plan: null, origin: 'own' });
    await expect(store.activePlan(memberB)).resolves.toBeNull();

    const third = new Date('2026-12-10T10:00:00Z');
    await expect(store.activate(memberA, id('13'), third)).resolves.toBe(true);
    await expect(store.activate(memberB, id('13'), third)).resolves.toBe(false);
    await expect(store.activePlan(memberA)).resolves.toMatchObject({ id: id('13') });
    await expect(store.setWeekdays(memberA, id('13'), [2, 4])).resolves.toBe(true);
    await expect(store.setWeekdays(memberB, id('13'), [2])).resolves.toBe(false);
    await expect(store.find(memberA, id('13'))).resolves.toMatchObject({ weekdays: [2, 4] });
    await expect(store.setWeekdays(memberA, id('13'), null)).resolves.toBe(true);
    const fourth = new Date('2026-12-12T10:00:00Z');
    await expect(store.archive(memberA, id('13'), fourth)).resolves.toBe(true);
    await expect(store.archive(memberB, id('13'), fourth)).resolves.toBe(false);
    await expect(store.activePlan(memberA)).resolves.toBeNull();
    await expect(store.find(memberA, id('13'))).resolves.toMatchObject({ archivedAt: fourth, weekdays: null });
    await expect(store.activations(memberA)).resolves.toEqual([
      { routineId: id('13'), startedAt: now, endedAt: later },
      { routineId: id('14'), startedAt: later, endedAt: third },
      { routineId: id('13'), startedAt: third, endedAt: fourth },
    ]);
    await expect(store.activations(memberB)).resolves.toEqual([]);
    await store.deleteAll(memberA);
    await expect(store.activations(memberA)).resolves.toEqual([]);
  });

  it('reads the exercise catalog with its texts and drawings (016/FR-001)', async () => {
    const catalog = await new PostgresExerciseCatalogStore(database).catalog();
    expect(catalog.length).toBeGreaterThanOrEqual(150);
    const bench = catalog.find((entry) => entry.slug === 'supino-reto');
    expect(bench).toMatchObject({
      name: 'Supino reto',
      nameEn: 'Barbell bench press',
      pattern: 'horizontal-push',
      primaryMuscle: 'chest',
      secondaryMuscles: ['arms', 'shoulders'],
      equipment: 'barbell',
      movement: 'bench-press',
      load: 'hands',
    });
    expect(bench?.steps).toHaveLength(3);
    expect(bench?.steps[1]).toContain(',');
    expect(bench?.alternatives).toContain('supino-reto-halteres');
    expect(catalog.find((entry) => entry.slug === 'dead-bug')?.secondaryMuscles).toEqual([]);
  });

  it('leaves out a catalog row whose muscle was confirmed outside the vocabulary', async () => {
    await database.query("UPDATE library_exercises SET primary_muscle = 'peito' WHERE slug = 'prancha'");
    try {
      const catalog = await new PostgresExerciseCatalogStore(database).catalog();
      expect(catalog.some((entry) => entry.slug === 'prancha')).toBe(false);
      expect(catalog.some((entry) => entry.slug === 'supino-reto')).toBe(true);
    } finally {
      await database.query("UPDATE library_exercises SET primary_muscle = 'core' WHERE slug = 'prancha'");
    }
  });

  it('logs sets, completes the session, and sweeps stale drafts', async () => {
    const store = new PostgresSessionStore(database, memberA);
    await store.create(session('draft'));
    await store.addSet({
      id: id('21'),
      sessionId: id('20'),
      position: 0,
      exerciseName: 'Squat',
      primaryMuscle: 'quadriceps',
      loadKg: 100.5,
      reps: 8,
      kind: 'work',
      rpe: 9,
      supersetGroup: null,
      restSeconds: 150,
      plates: { barKg: 20, platesKg: [20, 20], remainderKg: 0.25 },
    }, now);
    await store.complete(memberA, id('20'), now);
    const found = await store.find(memberA, id('20'));
    expect(found).toMatchObject({
      status: 'completed',
      sets: [{
        exerciseName: 'Squat',
        loadKg: 100.5,
        reps: 8,
        rpe: 9,
        plates: { barKg: 20, platesKg: [20, 20], remainderKg: 0.25 },
      }],
    });
    await expect(store.completedSessions(memberA)).resolves.toHaveLength(1);

    await store.create({ ...session('draft'), id: id('22'), updatedAt: new Date('2026-12-01T10:00:00Z') });
    await expect(store.deleteStaleDrafts(new Date('2026-12-06T10:00:00Z'))).resolves.toBe(1);
    await expect(store.allSessions(memberA)).resolves.toHaveLength(1);
  });

  it('reads and writes preferences and resolves the follow code', async () => {
    const store = new PostgresPreferencesStore(database);
    await expect(store.read(memberA)).resolves.toBeNull();
    const record: TrainingPreferencesRecord = {
      memberId: memberA,
      barKg: 20,
      loadStepKg: 2.5,
      shareWithOwner: true,
      followCode: 'code-1',
    };
    await store.save(record);
    await expect(store.read(memberA)).resolves.toEqual(record);
    await expect(store.memberByFollowCode('code-1')).resolves.toBe(memberA);
    await expect(store.memberByFollowCode('nope')).resolves.toBeNull();
    await store.delete(memberA);
    await expect(store.read(memberA)).resolves.toBeNull();
  });

  it('upserts the weight row of the local day', async () => {
    const store = new PostgresWeightStore(database);
    await store.upsert(memberA, '2026-12-07', 82.5, now);
    await store.upsert(memberA, '2026-12-07', 83, now);
    await expect(store.read(memberA, '2026-12-07')).resolves.toBe(83);
    await expect(store.read(memberB, '2026-12-07')).resolves.toBeNull();
  });

  it('runs the follow-only feed with comments, reactions, and member deletion', async () => {
    const feedA = new PostgresFeedStore(database, memberA);
    const feedB = new PostgresFeedStore(database, memberB);
    const follow: FollowRecord = {
      id: id('30'),
      authorId: memberA,
      followerId: memberB,
      status: 'accepted',
      blockedAt: null,
      createdAt: now,
    };
    await feedB.saveFollow(follow);
    await expect(feedB.follow(memberA, memberB)).resolves.toMatchObject({ status: 'accepted' });
    await expect(feedA.followsOf(memberA)).resolves.toHaveLength(1);
    // The member list covers both directions: the follower sees the same row as the author.
    await expect(feedB.followsOfMember(memberB)).resolves.toHaveLength(1);
    await expect(feedB.followsOf(memberB)).resolves.toEqual([]);

    const post: PostRecord = {
      id: id('31'),
      authorId: memberA,
      sessionId: id('20'),
      localDay: '2026-12-07',
      routineTitle: 'Base',
      lines: [{ exerciseName: 'Squat', setCount: 3, reps: [8, 8, 8] }],
      publishedAt: now,
      withdrawnAt: null,
    };
    await feedA.savePost(post);
    await expect(feedB.post(id('31'))).resolves.toMatchObject({ authorId: memberA });
    await expect(feedA.postBySession(id('20'))).resolves.toMatchObject({ id: id('31') });
    await expect(feedA.postsOf(memberA)).resolves.toHaveLength(1);

    await feedB.saveComment({
      id: id('32'), postId: id('31'), authorId: memberB, body: 'Nice!', createdAt: now,
    });
    await expect(feedB.comments(id('31'))).resolves.toHaveLength(1);
    await feedB.saveReaction({
      id: id('33'), postId: id('31'), memberId: memberB, kind: 'clap', createdAt: now,
    });
    await expect(feedB.reaction(id('31'), memberB)).resolves.toMatchObject({ kind: 'clap' });

    await feedA.deleteMember(memberA);
    await expect(feedA.postsOf(memberA)).resolves.toEqual([]);
    await expect(feedB.post(id('31'))).resolves.toBeNull();
  });

  it('saves library exercises and the launch switch', async () => {
    const exercises = new PostgresExerciseStore(database);
    await exercises.save({
      id: id('40'),
      name: 'Squat',
      normalizedName: 'squat',
      primaryMuscle: 'quadriceps',
      muscleConfirmed: true,
      conflictingMuscle: null,
      equipment: 'barbell',
      retiredAt: null,
    });
    await expect(exercises.findByNormalized('squat')).resolves.toMatchObject({
      muscleConfirmed: true, equipment: 'barbell',
    });
    // The library also holds the spec 016 catalog that the migration loads.
    const library = await exercises.listLibrary();
    expect(library.filter((exercise) => exercise.name === 'Squat')).toHaveLength(1);

    const launch = new PostgresLaunchStore(database);
    await expect(launch.read()).resolves.toMatchObject({ launched: false });
    await launch.write({ launched: true, changedAt: now });
    await expect(launch.read()).resolves.toMatchObject({ launched: true });
  });
});
