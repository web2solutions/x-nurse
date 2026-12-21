import { createHash, randomUUID } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import { describe, expect, it } from 'bun:test';
import { CloseAccount, SaveCycleEstimate } from '@x-nurse/application';
import { deleteAccount } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCoachStore from './postgres-coach-store';

const groupId = '11111111-1111-4111-8111-111111111111';
const older = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const newer = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const productId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const categoryId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const exerciseId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

async function seed(database: Sequelize): Promise<void> {
  await database.query(
    'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, \'UTC\')',
    { replacements: { groupId } },
  );
  await database.query(
    `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at, created_at) VALUES
       (:older, :groupId, 'older@example.com', 'UTC', now(), '2026-01-01'),
       (:newer, :groupId, 'newer@example.com', 'UTC', now(), '2026-06-01')`,
    { replacements: { older, newer, groupId } },
  );
  await database.query(
    `INSERT INTO members (id, group_id, name, role, account_id, created_at) VALUES
       (:olderMember, :groupId, 'Ana', 'owner', :older, '2026-01-01'),
       (:newerMember, :groupId, 'Bia', 'partner', :newer, '2026-06-01')`,
    {
      replacements: {
        olderMember: randomUUID(), newerMember: randomUUID(), groupId, older, newer,
      },
    },
  );
  await database.query(
    'INSERT INTO product_categories (id, slug, name_en, name_pt) VALUES (:id, \'pep\', \'Peptides\', \'Peptídeos\')',
    { replacements: { id: categoryId } },
  );
  await database.query(
    `INSERT INTO products (id, slug, name, type, category_id, lifecycle)
     VALUES (:id, 'sample', 'Sample', 'peptide', :categoryId, 'published')`,
    { replacements: { id: productId, categoryId } },
  );
  // The spec 016 catalog already holds this name; the test row takes its place.
  await database.query("DELETE FROM library_exercises WHERE normalized_name = 'agachamento'");
  await database.query(
    'INSERT INTO library_exercises (id, name, normalized_name) VALUES (:id, \'Agachamento\', \'agachamento\')',
    { replacements: { id: exerciseId } },
  );
  await database.query(
    `INSERT INTO training_sessions (id, account_id, status, local_day, completed_at)
     VALUES (:id, :older, 'completed', '2026-12-08', now())`,
    { replacements: { id: randomUUID(), older } },
  );
}

describe('coach rows on Postgres (XNU-114, XNU-115, XNU-118, XNU-128, XNU-129, XNU-132)', () => {
  it('stores the estimate, the citation, the video, the post, the rank, and the account hand-over', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seed(database);
    const store = new PostgresCoachStore(database);

    const estimated = await new SaveCycleEstimate({
      save: (row) => store.saveEstimate(row),
    }).run(older, {
      doseText: '500 mcg',
      frequencyText: 'daily',
      durationText: '28 days',
      vialText: '10 mg',
      priceUsd: 50,
    }, null);
    expect(estimated.status).toBe('estimated');
    expect(await store.listEstimates(older)).toHaveLength(1);
    expect(await store.listEstimates(newer)).toHaveLength(0);
    const [memberRows] = await database.query(
      'SELECT id FROM members WHERE account_id = :older',
      { replacements: { older } },
    );
    const memberId = (memberRows as { id: string }[])[0]?.id;
    if (!memberId) throw new Error('expected a member');
    const board = await store.board(older, memberId);
    expect(board.compounds.some((row) => row.slug === 'sample')).toBe(true);

    await store.saveCitation(productId, {
      chemicalKey: 'CID-1',
      citationClass: 'community',
      title: 'A report',
      journal: null,
      year: null,
      publicId: null,
      fact: 'someone wrote this',
      pubchemCid: null,
      labeledCommunity: true,
    });
    const visible = await store.listPublicCitations(productId);
    expect(visible[0]?.labeledCommunity).toBe(true);

    await expect(store.videoByName('Agachamento')).resolves.toEqual({
      available: false,
      reason: 'no-rights-cleared-file',
    });
    await expect(store.find(exerciseId)).resolves.toBeNull();
    const body = new Uint8Array([1]);
    const sha256 = createHash('sha256').update(body).digest('hex');
    await store.saveVideo(exerciseId, {
      contentType: 'video/webm', byteLength: 1, sha256, body,
    });
    await expect(store.videoByName('Agachamento')).resolves.toMatchObject({ available: true, byteLength: 1 });

    await store.savePost({
      id: randomUUID(),
      accountId: older,
      area: 'blog',
      title: 'Nota',
      body: 'Sem vendedor.',
      createdAt: new Date('2026-12-08T12:00:00Z'),
    });
    const posts = await store.listPosts('blog');
    expect(posts[0]?.title).toBe('Nota');
    const saved = posts[0];
    if (!saved) throw new Error('expected a post');
    await store.replacePost({ ...saved, title: 'Nota nova' });
    expect((await store.findPost(saved.id))?.title).toBe('Nota nova');
    const found = await store.findPost(saved.id);
    expect(found?.createdAt.toISOString()).toBe(saved.createdAt.toISOString());
    await store.removePost(older, saved.id);
    await expect(store.findPost(saved.id)).resolves.toBeNull();

    const rank = await store.rows();
    const olderRank = rank.find((row) => row.accountId === older);
    expect(olderRank?.completedSessions).toBe(1);
    expect(olderRank?.reactionCount).toBe(0);

    const closed = await new CloseAccount(store).close(newer, older);
    expect(closed).toEqual({ status: 'ok', deletedGroup: false, ownerAccountId: older });
    const [remaining] = await database.query(
      'SELECT id FROM accounts WHERE id = :newer',
      { replacements: { newer } },
    );
    expect(remaining).toEqual([]);
    const [owner] = await database.query(
      'SELECT role FROM members WHERE account_id = :older',
      { replacements: { older } },
    );
    expect(owner).toEqual([{ role: 'owner' }]);
  });

  it('counts a reaction on the author and ignores the account that reacted (XNU-129)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seed(database);
    const store = new PostgresCoachStore(database);
    const authorPost = randomUUID();
    const otherPost = randomUUID();
    await database.query(
      `INSERT INTO session_posts (id, author_id, session_id, local_day, lines)
       VALUES (:authorPost, :older, :sessionId, '2026-12-08', '[]'::jsonb),
              (:otherPost, :newer, :sessionId, '2026-12-08', '[]'::jsonb)`,
      {
        replacements: {
          authorPost, otherPost, older, newer, sessionId: randomUUID(),
        },
      },
    );
    await database.query(
      `INSERT INTO session_reactions (id, post_id, member_id, kind)
       VALUES (:given, :authorPost, :newer, 'clap'),
              (:returned, :otherPost, :older, 'clap')`,
      {
        replacements: {
          given: randomUUID(), returned: randomUUID(), authorPost, otherPost, older, newer,
        },
      },
    );
    const rank = await store.rows();
    expect(rank.find((row) => row.accountId === older)).toMatchObject({
      completedSessions: 1,
      reactionCount: 1,
    });
    expect(rank.find((row) => row.accountId === newer)).toMatchObject({
      completedSessions: 0,
      reactionCount: 1,
    });
  });

  it('the later close loses when both plans were taken before either commit (XNU-118)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seed(database);
    const store = new PostgresCoachStore(database);
    const loaded = await store.membersOfAccount(newer);
    if (!loaded) {
      throw new Error('expected the group');
    }
    const closingNewer = deleteAccount({ accountId: newer, members: loaded.members, files: [] });
    const closingOlder = deleteAccount({ accountId: older, members: loaded.members, files: [] });
    const plan = (
      accountId: string,
      decision: { ownerId: string | null; deletedGroup: boolean },
    ) => store.apply({
      groupId: loaded.groupId,
      accountId,
      ownerAccountId: decision.ownerId,
      deletedGroup: decision.deletedGroup,
      actorId: accountId,
    });
    // Both plans are taken before either close. The second apply is the loser of that
    // race: the lock recomputes the membership and refuses the stale plan.
    const winner = await plan(newer, closingNewer);
    const loser = await plan(older, closingOlder);
    expect(winner).toBe('ok');
    expect(loser).toBe('conflict');
    const [accounts] = await database.query(
      'SELECT id FROM accounts WHERE group_id = :groupId',
      { replacements: { groupId } },
    );
    expect(accounts).toHaveLength(1);
  });

  it('lists the saved compound name and joins a stack member only by a unique name', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seed(database);
    const store = new PostgresCoachStore(database);
    const estimated = await new SaveCycleEstimate({
      save: (row) => store.saveEstimate(row),
    }).run(older, {
      doseText: '500 mcg',
      frequencyText: 'daily',
      durationText: '28 days',
      vialText: '10 mg',
      priceUsd: 50,
    }, productId);
    expect(estimated.status).toBe('estimated');
    const listed = await store.listEstimates(older);
    expect(listed[0]?.product_name).toBe('Sample');

    const twinA = randomUUID();
    const twinB = randomUUID();
    const uniqueId = randomUUID();
    await database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, visibility) VALUES
         (:twinA, 'twin-a', 'Twin', 'peptide', :categoryId, 'published', 'public'),
         (:twinB, 'twin-b', 'Twin', 'peptide', :categoryId, 'published', 'public'),
         (:uniqueId, 'unique-name', 'Unique Name', 'peptide', :categoryId, 'published', 'public')`,
      {
        replacements: {
          twinA, twinB, uniqueId, categoryId,
        },
      },
    );
    const stackId = randomUUID();
    await database.query(
      `INSERT INTO stacks (id, slug, name, summary, published)
       VALUES (:stackId, 'join-stack', 'Join stack', 'Join.', true)`,
      { replacements: { stackId } },
    );
    await database.query(
      `INSERT INTO stack_members (
         id, stack_id, position, compound_slug, compound_name, span, dose_min, dose_max, unit
       ) VALUES
         (:twinMember, :stackId, 0, 'missing-twin', 'Twin', 'week', 1, 1, 'mg'),
         (:uniqueMember, :stackId, 1, 'missing-unique', 'Unique Name', 'week', 1, 1, 'mg')`,
      {
        replacements: {
          twinMember: randomUUID(), uniqueMember: randomUUID(), stackId,
        },
      },
    );
    const [memberRows] = await database.query(
      'SELECT id FROM members WHERE account_id = :older',
      { replacements: { older } },
    );
    const memberId = (memberRows as { id: string }[])[0]?.id;
    if (!memberId) throw new Error('expected a member');
    const board = await store.board(older, memberId);
    const members = board.stacks.filter((row) => row.slug === 'join-stack');
    expect(members.find((row) => row.compound_name === 'Twin')?.product_slug).toBeNull();
    expect(members.find((row) => row.compound_name === 'Unique Name')?.product_slug)
      .toBe('unique-name');
  });
});
