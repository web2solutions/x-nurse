import { describe, expect, it } from 'bun:test';
import type { CustomerContext } from './inventory-ports';
import type {
  AnalyteInput, LabFileStore, LabRow, LabSource, LabStore, LabValue,
} from './lab-book';
import LabBook from './lab-book';
import LabProposals, { labProposalLifetimeMs } from './lab-proposals';
import type {
  LabProposalExpiryStore, LabProposalRecord, LabProposalSource, LabProposalStore,
} from './lab-proposals';
import type { LabReaderPort } from './lab-reader';

// 001/FR-040, AC-040.2, AC-040.3 (XNU-176): the sealed proposal lifecycle — kept, confirmed
// with its origin recorded, discarded, expired.

const owner: CustomerContext = {
  accountId: 'acc-1',
  groupId: 'grp-1',
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: 'mem-1',
  role: 'owner',
};
const member: CustomerContext = { ...owner, memberId: 'mem-2', role: 'partner' };

const proposed: AnalyteInput[] = [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }];

type FakeLabStore = LabStore & { stored: (LabRow & { values: LabValue[] })[] };

const fakeLabStore = (): FakeLabStore => {
  const store: FakeLabStore = {
    stored: [],
    memberExists: () => Promise.resolve(true),
    insertResult: (
      _groupId: string,
      row: {
        id: string; memberId: string; collectedOn: string; source: LabSource;
        origin: 'typed' | 'proposal'; fileId: string | null; createdAt: Date;
      },
      inserted: LabValue[],
    ) => {
      store.stored.push({
        ...row, memberName: 'Maria', fileContentType: null, values: inserted,
      });
      return Promise.resolve();
    },
    results: () => Promise.resolve([]),
    result: (_groupId: string, id: string) => Promise.resolve(
      store.stored.find((row) => row.id === id) ?? null,
    ),
    values: (_groupId: string, resultIds: string[]) => Promise.resolve(store.stored
      .filter((row) => resultIds.includes(row.id))
      .flatMap((row) => row.values.map((value) => ({ ...value, resultId: row.id })))),
    replaceValues: () => Promise.resolve(true),
    deleteResult: () => Promise.resolve(null),
  };
  return store;
};

type FakeProposalStore = LabProposalStore & LabProposalExpiryStore & {
  rows: (LabProposalRecord & { values: AnalyteInput[] })[];
  deletedExpired: Date | null;
};

const fakeProposalStore = (): FakeProposalStore => {
  const store: FakeProposalStore = {
    rows: [],
    deletedExpired: null,
    memberExists: () => Promise.resolve(true),
    insertProposal: (
      _groupId: string,
      row: {
        id: string; memberId: string; source: LabProposalSource; fileId: string;
        collectedOn: string | null; createdAt: Date; expiresAt: Date;
      },
      read: AnalyteInput[],
    ) => {
      store.rows.push({
        ...row, memberName: 'Maria', fileContentType: 'application/pdf', values: read,
      });
      return Promise.resolve();
    },
    proposals: (_groupId: string, memberId: string) => Promise.resolve(
      store.rows.filter((row) => row.memberId === memberId),
    ),
    proposalValues: (_groupId: string, proposalIds: string[]) => Promise.resolve(store.rows
      .filter((row) => proposalIds.includes(row.id))
      .map((row) => ({ proposalId: row.id, values: row.values }))),
    proposal: (_groupId: string, id: string) => Promise.resolve(
      store.rows.find((row) => row.id === id) ?? null,
    ),
    deleteProposal: (_groupId: string, id: string) => {
      const index = store.rows.findIndex((row) => row.id === id);
      const [removed] = index >= 0 ? store.rows.splice(index, 1) : [];
      return Promise.resolve(removed?.fileId ?? null);
    },
    deleteExpired: (at: Date) => {
      store.deletedExpired = at;
      return Promise.resolve(2);
    },
  };
  return store;
};

type FakeFiles = LabFileStore & { saved: string[]; deleted: string[] };

const fakeFiles = (): FakeFiles => {
  const files: FakeFiles = {
    saved: [],
    deleted: [],
    saveFile: (_groupId: string, file: { id: string }) => {
      files.saved.push(file.id);
      return Promise.resolve();
    },
    deleteFiles: (_groupId: string, ids: string[]) => {
      files.deleted.push(...ids);
      return Promise.resolve();
    },
  };
  return files;
};

const fixedClock = { now: () => new Date('2026-12-16T12:00:00Z') };
const ids = () => {
  let sequence = 0;
  return {
    next: () => {
      sequence += 1;
      return `id-${sequence}`;
    },
  };
};

const build = (readValues = proposed) => {
  const labStore = fakeLabStore();
  const store = fakeProposalStore();
  const files = fakeFiles();
  const reader: LabReaderPort = {
    read: () => ({ collectedOn: '2026-12-10', values: readValues }),
  };
  const idSource = ids();
  const book = new LabBook(labStore, files, { issue: () => 'grant' }, idSource, fixedClock);
  const proposals = new LabProposals({
    store,
    expiry: store,
    files,
    grants: { issue: () => 'grant' },
    book,
    reader,
    ids: idSource,
    clock: fixedClock,
  });
  return {
    labStore, store, files, proposals,
  };
};

const file = {
  contentType: 'application/pdf',
  dataBase64: Buffer.from('%PDF-1.4 x').toString('base64'),
};

describe('LabProposals (001/FR-040, decision 0019 item 19)', () => {
  it('keeps the reading sealed for 5 days without creating a result (AC-040.1, AC-040.2)', async () => {
    const {
      labStore, store, files, proposals,
    } = build();
    const created = await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file });
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;
    expect(created.value.values).toEqual(proposed);
    expect(created.value.collectedOn).toBe('2026-12-10');
    expect(created.value.expiresAt.getTime() - created.value.createdAt.getTime())
      .toBe(labProposalLifetimeMs);
    expect(created.value.file.url).toContain('grant=');
    expect(files.saved).toHaveLength(1);
    expect(labStore.stored).toHaveLength(0);

    const listed = await proposals.list(owner);
    expect(listed.status === 'ok' && listed.value.proposals).toHaveLength(1);
    expect(store.rows[0]?.values).toEqual(proposed);
  });

  it('confirm stores the result with the proposal origin and deletes the proposal', async () => {
    const {
      labStore, store, files, proposals,
    } = build();
    const created = await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file });
    if (created.status !== 'ok') return;
    const confirmed = await proposals.confirm(owner, created.value.id, {
      collectedOn: '2026-12-10', values: proposed,
    });
    expect(confirmed.status).toBe('ok');
    expect(labStore.stored).toHaveLength(1);
    expect(labStore.stored[0]).toMatchObject({ origin: 'proposal', source: 'pdf' });
    // The file moved to the result: it is not deleted with the proposal.
    expect(files.deleted).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
  });

  it('applies the testosterone unit rule on confirm', async () => {
    const { proposals } = build();
    const created = await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file });
    if (created.status !== 'ok') return;
    const refused = await proposals.confirm(owner, created.value.id, {
      collectedOn: '2026-12-10',
      values: [{ analyte: 'Testosterona total', value: '6', unit: 'mg/dL' }],
    });
    expect(refused).toEqual({ status: 'refused', code: 'unit_not_allowed' });
  });

  it('discard deletes the proposal and its file, creating no result', async () => {
    const {
      labStore, store, files, proposals,
    } = build();
    const created = await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file });
    if (created.status !== 'ok') return;
    expect(await proposals.discard(owner, created.value.id)).toEqual({ status: 'ok', value: null });
    expect(store.rows).toHaveLength(0);
    expect(files.deleted).toHaveLength(1);
    expect(labStore.stored).toHaveLength(0);
  });

  it('a linked member does not see another member proposal', async () => {
    const { proposals } = build();
    const created = await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file });
    if (created.status !== 'ok') return;
    expect(await proposals.confirm(member, created.value.id, { collectedOn: '2026-12-10', values: proposed }))
      .toEqual({ status: 'not_found' });
    expect(await proposals.discard(member, created.value.id)).toEqual({ status: 'not_found' });
    const ownList = await proposals.list(member);
    expect(ownList.status === 'ok' && ownList.value.proposals).toHaveLength(0);
  });

  it('the sweep expires proposals through the app_job side (AC-040.3)', async () => {
    const { store, proposals } = build();
    expect(await proposals.sweep()).toBe(2);
    expect(store.deletedExpired).toEqual(new Date('2026-12-16T12:00:00Z'));
  });

  it('refuses unknown members, bad files, and missing proposals', async () => {
    const { store, proposals } = build();
    store.memberExists = () => Promise.resolve(false);
    expect(await proposals.list(owner, 'mem-9')).toEqual({ status: 'not_found' });
    expect(await proposals.propose(owner, { memberId: 'mem-9', source: 'pdf', file }))
      .toEqual({ status: 'not_found' });
    store.memberExists = () => Promise.resolve(true);
    expect(await proposals.confirm(owner, 'missing', {
      collectedOn: '2026-12-10', values: proposed,
    })).toEqual({ status: 'not_found' });
    expect(await proposals.discard(owner, 'missing')).toEqual({ status: 'not_found' });
    // A PDF proposal accepts only a PDF file, and an empty file is refused (012/FR-001).
    expect(await proposals.propose(owner, {
      memberId: 'mem-1',
      source: 'pdf',
      file: { contentType: 'image/png', dataBase64: file.dataBase64 },
    })).toEqual({ status: 'refused', code: 'file_type' });
    expect(await proposals.propose(owner, {
      memberId: 'mem-1',
      source: 'photo',
      file: { contentType: 'image/png', dataBase64: '' },
    })).toEqual({ status: 'refused', code: 'file_too_large' });
  });

  it('answers not_found when the saved proposal cannot be read back', async () => {
    const { store, proposals } = build();
    store.proposal = () => Promise.resolve(null);
    expect(await proposals.propose(owner, { memberId: 'mem-1', source: 'pdf', file }))
      .toEqual({ status: 'not_found' });
  });
});
