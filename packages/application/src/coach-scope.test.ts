import { describe, expect, it } from 'bun:test';
import type { CitationDraft, OwnedMember } from '@x-nurse/domain';
import OperatorPermission, {
  CloseAccount,
  ExerciseVideo,
  MemberWriting,
  RecordCitations,
  SaveCycleEstimate,
  TrainingRank,
  type AccountDirectory,
  type MemberPost,
  type RankRow,
  type StoredEstimate,
  type VideoRecord,
} from './coach-scope';

const hash = 'ab'.repeat(32);

describe('x-coach pulled-in scope', () => {
  it('XNU-129 ranks from the rows the store counted', async () => {
    const rows: RankRow[] = [
      {
        accountId: 'a', displayName: 'Ana', completedSessions: 2, reactionCount: 0,
      },
      {
        accountId: 'b', displayName: 'Bia', completedSessions: 4, reactionCount: 1,
      },
    ];
    await expect(new TrainingRank({ rows: async () => rows }).list()).resolves.toEqual(rows);
  });

  it('XNU-114 stores an estimate and writes nothing when a price is missing', async () => {
    const saved: StoredEstimate[] = [];
    const use = new SaveCycleEstimate({ save: async (row) => { saved.push(row); } });
    const estimated = await use.run('account-1', {
      doseText: '500 mcg',
      frequencyText: 'daily',
      durationText: '28 days',
      vialText: '10 mg',
      priceUsd: 50,
    }, null);
    expect(estimated.status).toBe('estimated');
    expect(saved).toHaveLength(1);
    expect(saved[0]?.lowAmountMg).toBe('14');
    const omitted = await use.run('account-1', {
      doseText: '500 mcg',
      frequencyText: 'daily',
      durationText: '28 days',
      vialText: '10 mg',
    }, null);
    expect(omitted).toEqual({ status: 'omitted', reason: 'missing-price' });
    expect(saved).toHaveLength(1);
  });

  it('XNU-115 refuses a citation with no chemical key and stores one that has it', async () => {
    const stored: CitationDraft[] = [];
    const citations = new RecordCitations({
      save: async (_productId, citation) => { stored.push(citation); },
      list: async () => [],
    });
    const result = await citations.record('product-1', [
      {
        chemicalKey: null,
        citationClass: 'pubmed',
        title: '',
        year: null,
        journal: null,
        publicId: null,
        fact: 'a measured fact',
        pubchemCid: null,
      },
      {
        chemicalKey: 'CID-1',
        citationClass: 'community',
        title: 'A report',
        year: null,
        journal: null,
        publicId: null,
        fact: 'someone wrote this',
        pubchemCid: null,
      },
    ]);
    expect(result.refused).toEqual([{ reason: 'missing-chemical-key' }]);
    expect(stored).toHaveLength(1);
    expect(result.stored[0]?.labeledCommunity).toBe(true);
    const emptyFact = await citations.record('product-1', [{
      chemicalKey: 'CID-2',
      citationClass: 'publication',
      title: '',
      year: null,
      journal: null,
      publicId: null,
      fact: '   ',
      pubchemCid: null,
    }]);
    expect(emptyFact.refused).toEqual([{ reason: 'empty-fact' }]);
    const incomplete = await citations.record('product-1', [{
      chemicalKey: 'CID-3',
      citationClass: 'publication',
      title: 'A paper',
      year: null,
      journal: 'A journal',
      publicId: 'pmid',
      fact: 'a measured fact',
      pubchemCid: null,
    }]);
    expect(incomplete.refused).toEqual([{ reason: 'incomplete-publication' }]);
    await expect(citations.list('product-1')).resolves.toEqual([]);
  });

  it('XNU-128 reports the missing file and refuses a hash that does not match the bytes', async () => {
    const videos = new Map<string, VideoRecord>();
    const library = new ExerciseVideo({
      find: async (id) => videos.get(id) ?? null,
      save: async (id, video) => { videos.set(id, video); },
    }, (body) => (body[0] === 1 ? hash : 'cd'.repeat(32)));
    await expect(library.read('squat')).resolves.toEqual({
      available: false,
      reason: 'no-rights-cleared-file',
    });
    const body = new Uint8Array([1]);
    expect(await library.store('squat', {
      contentType: 'video/webm', byteLength: 1, sha256: hash, body,
    })).toEqual({ status: 'ok' });
    expect(await library.store('squat', {
      contentType: 'video/webm', byteLength: 0, sha256: hash, body: new Uint8Array(),
    })).toEqual({ status: 'refused', reason: 'empty' });
    expect(await library.store('squat', {
      contentType: 'video/webm', byteLength: 1, sha256: hash, body: new Uint8Array([2]),
    })).toEqual({ status: 'refused', reason: 'hash' });
    await expect(library.read('squat')).resolves.toMatchObject({ available: true, byteLength: 1 });
  });

  it('XNU-132 stores a member post and refuses an empty one', async () => {
    const posts: MemberPost[] = [];
    const writing = new MemberWriting({
      nextId: () => 'post-1',
      save: async (post) => { posts.push(post); },
      list: async (area) => posts.filter((post) => post.area === area),
      find: async (id) => posts.find((post) => post.id === id) ?? null,
      replace: async (post) => {
        const index = posts.findIndex((row) => row.id === post.id);
        if (index >= 0) posts[index] = post;
      },
      remove: async (accountId, id) => {
        const index = posts.findIndex((post) => post.id === id && post.accountId === accountId);
        if (index >= 0) posts.splice(index, 1);
      },
    }, () => new Date('2026-12-08T12:00:00Z'));
    expect(await writing.write('account-1', 'blog', '  ', 'text')).toEqual({ status: 'refused', reason: 'empty' });
    const written = await writing.write('account-1', 'looksmaxxing', 'Nota', 'Sem vendedor.');
    expect(written.status).toBe('ok');
    const listed = await writing.list('looksmaxxing');
    expect(listed[0]?.title).toBe('Nota');
    expect(JSON.stringify(listed[0])).not.toMatch(/affiliate|vendor|offer/iu);
    const revised = await writing.revise('account-1', 'post-1', 'Nota nova', 'Ainda sem vendedor.');
    expect(revised).toMatchObject({ status: 'ok', post: { title: 'Nota nova', createdAt: listed[0]?.createdAt } });
    expect(await writing.revise('other', 'post-1', 'Não', 'Não')).toEqual({ status: 'not_found' });
    expect(await writing.remove('other', 'post-1')).toEqual({ status: 'not_found' });
    expect(await writing.remove('account-1', 'post-1')).toEqual({ status: 'ok' });
    await expect(writing.list('looksmaxxing')).resolves.toEqual([]);
  });

  it('XNU-118 hands the group to the oldest remaining account', async () => {
    const members: OwnedMember[] = [
      { memberId: 'm-old', accountId: 'old', createdAt: new Date('2026-01-01T00:00:00Z') },
      { memberId: 'm-new', accountId: 'new', createdAt: new Date('2026-06-01T00:00:00Z') },
    ];
    const applied: { ownerAccountId: string | null; deletedGroup: boolean }[] = [];
    const directory: AccountDirectory = {
      membersOfAccount: async () => ({ groupId: 'group-1', members }),
      apply: async (input) => {
        applied.push({ ownerAccountId: input.ownerAccountId, deletedGroup: input.deletedGroup });
        return 'ok';
      },
    };
    const closed = await new CloseAccount(directory).close('new', 'new');
    expect(closed).toEqual({ status: 'ok', deletedGroup: false, ownerAccountId: 'old' });
    expect(applied).toEqual([{ ownerAccountId: 'old', deletedGroup: false }]);
    const newer = members[1];
    if (!newer) {
      throw new Error('missing member');
    }
    const sole: AccountDirectory = {
      membersOfAccount: async () => ({
        groupId: 'group-1',
        members: [newer],
      }),
      apply: async () => 'ok',
    };
    await expect(new CloseAccount(sole).close('new', 'support-1')).resolves.toMatchObject({
      deletedGroup: true,
      ownerAccountId: null,
    });
    const missing: AccountDirectory = {
      membersOfAccount: async () => null,
      apply: async () => 'ok',
    };
    await expect(new CloseAccount(missing).close('gone', 'gone')).resolves.toEqual({
      status: 'not_found',
    });
    const raced: AccountDirectory = {
      membersOfAccount: async () => ({ groupId: 'group-1', members: [newer] }),
      apply: async () => 'conflict',
    };
    await expect(new CloseAccount(raced).close('new', 'new')).resolves.toEqual({
      status: 'refused', reason: 'conflict',
    });
  });

  it('lets a catalog editor write the catalog and refuses an unknown role', () => {
    expect(OperatorPermission.allows(['catalog editor'], 'catalog:write')).toBe(true);
    expect(OperatorPermission.allows(['support'], 'deletion:write')).toBe(true);
    expect(OperatorPermission.allows(['visitor'], 'catalog:write')).toBe(false);
  });
});
