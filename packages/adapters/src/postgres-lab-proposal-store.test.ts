import {
  LabBook, LabProposals, LabReader, type CustomerContext,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import FileGrantIssuer from './file-grant-issuer';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import NodeStreamInflater from './node-stream-inflater';
import PostgresFileStore from './postgres-file-store';
import PostgresLabProposalStore from './postgres-lab-proposal-store';
import PostgresLabStore from './postgres-lab-store';
import UuidSource from './uuid-source';

// 001/FR-040, AC-040.2, AC-040.3 (XNU-176): sealed lab result proposals on a real Postgres
// engine — sealed payload, group scoping, expiry as app_job, no operator privilege.

const home: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};
const other: CustomerContext = {
  ...home,
  groupId: '22222222-2222-4222-8222-222222222222',
  memberId: '00000000-0000-4000-8000-0000000000b2',
};

const vault = () => new HealthFieldVault({ k1: Buffer.alloc(32, 9) });
const pdfBytes = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Length 1 >>\nstream\nBT (Colesterol total: 185 mg/dL) Tj ET\nendstream\nendobj\n',
  'latin1',
);
const file = { contentType: 'application/pdf', dataBase64: pdfBytes.toString('base64') };

describe('lab result proposals on Postgres (001/FR-040, decision 0019 item 19)', () => {
  let database: Sequelize;
  let store: PostgresLabProposalStore;
  let proposals: LabProposals;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await [home, other].reduce(async (previous, customer) => {
      await previous;
      await database.query(
        `INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone);
         INSERT INTO members (id, group_id, name, role) VALUES (:memberId, :groupId, 'casa', 'owner')`,
        { replacements: customer },
      );
    }, Promise.resolve());
    const clock = { now: () => new Date('2026-12-16T12:00:00Z') };
    store = new PostgresLabProposalStore(database, vault());
    const files = new PostgresFileStore(database, vault());
    proposals = new LabProposals({
      store,
      expiry: store,
      files,
      grants: new FileGrantIssuer('test-secret', clock),
      book: new LabBook(
        new PostgresLabStore(database, vault()),
        files,
        new FileGrantIssuer('test-secret', clock),
        new UuidSource(),
        clock,
      ),
      reader: new LabReader(new NodeStreamInflater()),
      ids: new UuidSource(),
      clock,
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('stores the reading sealed and confirms it with the proposal origin (AC-040.2)', async () => {
    const created = await proposals.propose(home, { memberId: home.memberId, source: 'pdf', file });
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') return;
    expect(created.value.values).toEqual([{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }]);

    // The payload at rest is ciphertext, never the analyte values.
    const [stored] = await database.query(
      'SELECT payload_sealed FROM lab_result_proposals WHERE id = :id',
      { replacements: { id: created.value.id } },
    );
    const payload = (stored as { payload_sealed: string }[])[0]?.payload_sealed ?? '';
    expect(payload).not.toContain('185');

    // Another group cannot see it.
    expect(await store.proposal(other.groupId, created.value.id)).toBeNull();

    const confirmed = await proposals.confirm(home, created.value.id, {
      collectedOn: '2026-12-10',
      values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
    });
    expect(confirmed.status).toBe('ok');
    if (confirmed.status !== 'ok') return;
    expect(confirmed.value.origin).toBe('proposal');
    expect(confirmed.value.file?.id).toBe(created.value.file.id);
    const [remaining] = await database.query(
      'SELECT id FROM lab_result_proposals WHERE id = :id',
      { replacements: { id: created.value.id } },
    );
    expect(remaining).toHaveLength(0);
  });

  it('discard removes the proposal and its file', async () => {
    const created = await proposals.propose(home, { memberId: home.memberId, source: 'pdf', file });
    if (created.status !== 'ok') return;
    expect(await proposals.discard(home, created.value.id)).toEqual({ status: 'ok', value: null });
    await withGroup(database, home.groupId, async (transaction) => {
      const [files] = await database.query('SELECT id FROM group_files', { transaction });
      expect(files).toHaveLength(0);
    });
  });

  it('the sweep deletes only expired proposals and their files, as app_job (AC-040.3)', async () => {
    const kept = await proposals.propose(home, { memberId: home.memberId, source: 'pdf', file });
    const expired = await proposals.propose(home, { memberId: home.memberId, source: 'pdf', file });
    if (kept.status !== 'ok' || expired.status !== 'ok') return;
    await database.query(
      'UPDATE lab_result_proposals SET expires_at = :past WHERE id = :id',
      { replacements: { past: new Date('2026-12-15T00:00:00Z'), id: expired.value.id } },
    );

    expect(await proposals.sweep()).toBe(1);
    const [rows] = await database.query('SELECT id FROM lab_result_proposals');
    expect(rows).toEqual([{ id: kept.value.id }]);
    const [files] = await database.query('SELECT id FROM group_files');
    expect(files).toEqual([{ id: kept.value.file.id }]);
  });

  it('an operator role has no privilege on the proposals (decision 0019 item 10)', async () => {
    const created = await proposals.propose(home, { memberId: home.memberId, source: 'pdf', file });
    if (created.status !== 'ok') return;
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await expect(database.query(
        'SELECT id FROM lab_result_proposals',
        { transaction },
      )).rejects.toThrow(/permission denied/u);
    });
  });

  it('refuses a delete whose id is not a uuid without touching the database', async () => {
    expect(await store.deleteProposal(home.groupId, 'not-a-uuid')).toBeNull();
  });
});
