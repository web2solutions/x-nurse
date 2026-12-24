import { LabBook, type CustomerContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import FileGrantIssuer from './file-grant-issuer';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFileStore from './postgres-file-store';
import PostgresLabStore from './postgres-lab-store';
import UuidSource from './uuid-source';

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
const dependent: CustomerContext = {
  ...home,
  memberId: '00000000-0000-4000-8000-0000000000b3',
  role: 'dependent',
};

const vault = () => new HealthFieldVault({ k1: Buffer.alloc(32, 9) });
const pdf = { contentType: 'application/pdf', dataBase64: Buffer.from('%PDF-1.4 demo').toString('base64') };

describe('lab results on Postgres (012/FR-020, FR-021)', () => {
  let database: Sequelize;
  let book: LabBook;

  const fileCount = async (groupId: string) => withGroup(database, groupId, async (transaction) => {
    const [rows] = await database.query(
      'SELECT id FROM group_files',
      { transaction },
    );
    return rows.length;
  });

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
    await database.query(
      'INSERT INTO members (id, group_id, name, role) VALUES (:memberId, :groupId, \'Theo\', \'dependent\')',
      { replacements: dependent },
    );
    const clock = { now: () => new Date('2026-12-08T02:30:00Z') };
    book = new LabBook(
      new PostgresLabStore(database, vault()),
      new PostgresFileStore(database, vault()),
      new FileGrantIssuer('test-secret', clock),
      new UuidSource(),
      clock,
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-013.1 a linked member lists, reads, and deletes only their own results', async () => {
    // An owner cannot import a result or confirm a proposal into another group.
    const foreign = {
      memberId: other.memberId, collectedOn: '2026-12-01', source: 'pdf' as const, values: [],
    };
    expect(await book.list(home, foreign.memberId)).toEqual({ status: 'not_found' });
    expect(await book.add(home, { ...foreign, file: pdf })).toEqual({ status: 'not_found' });
    expect(await book.addFromProposal(home, { ...foreign, fileId: new UuidSource().next() }))
      .toEqual({ status: 'not_found' });
    expect(await fileCount(home.groupId)).toBe(0);
    const ownerResult = await book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-12-01',
      source: 'typed',
      values: [{ analyte: 'Testosterona total', value: '612', unit: 'ng/dL' }],
    });
    if (ownerResult.status !== 'ok') throw new Error('expected the owner result');
    // Even asking for the owner, the dependent's add lands on their own member (012/NFR-002).
    const ownResult = await book.add(dependent, {
      memberId: home.memberId,
      collectedOn: '2026-12-02',
      source: 'typed',
      values: [{ analyte: 'Estradiol', value: '28', unit: 'pg/mL' }],
    });
    if (ownResult.status !== 'ok') throw new Error('expected the dependent result');
    expect(ownResult.value.memberId).toBe(dependent.memberId);

    const listed = await book.list(dependent, home.memberId);
    if (listed.status !== 'ok') throw new Error('expected the list');
    expect(listed.value.memberId).toBe(dependent.memberId);
    expect(listed.value.results.map((row) => row.id)).toEqual([ownResult.value.id]);

    // The owner's result is a not_found for the dependent, for reading and deleting alike.
    await expect(book.one(dependent, ownerResult.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(book.remove(dependent, ownerResult.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(book.remove(dependent, ownResult.value.id)).resolves.toEqual({ status: 'ok', value: null });
    await expect(book.one(home, ownerResult.value.id)).resolves.toMatchObject({ status: 'ok' });
  });

  it('AC-020.1 AC-020.2 adds typed and file results, checks the testosterone unit, and edits', async () => {
    const typed = await book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-12-01',
      source: 'typed',
      values: [
        { analyte: 'Testosterona total', value: '612', unit: 'ng/dL' },
        { analyte: 'Estradiol', value: '28', unit: 'pg/mL' },
      ],
    });
    expect(typed.status).toBe('ok');
    if (typed.status !== 'ok') throw new Error('expected the result');
    expect(typed.value.values).toEqual([
      { analyte: 'Testosterona total', value: '612', unit: 'ng/dL' },
      { analyte: 'Estradiol', value: '28', unit: 'pg/mL' },
    ]);
    expect(typed.value.file).toBeNull();

    // Testosterone is only accepted in the units the conversion table knows (012/AC-020.2).
    await expect(book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-12-01',
      source: 'typed',
      values: [{ analyte: 'Testosterona total', value: '6', unit: 'mg/dL' }],
    })).resolves.toEqual({ status: 'refused', code: 'unit_not_allowed' });

    expect(await book.edit(home, typed.value.id, {
      values: [{ analyte: 'Testosterona total', value: '6', unit: 'mg/dL' }],
    })).toEqual({ status: 'refused', code: 'unit_not_allowed' });
    expect(await book.one(home, typed.value.id)).toEqual(typed);

    // A file result needs its file, of the declared kind.
    expect(await book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-11-13',
      source: 'pdf',
      values: [],
      file: { ...pdf, dataBase64: '' },
    })).toEqual({ status: 'refused', code: 'file_too_large' });
    await expect(book.add(home, {
      memberId: home.memberId, collectedOn: '2026-11-13', source: 'pdf', values: [],
    })).resolves.toEqual({ status: 'refused', code: 'file_type' });
    await expect(book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-11-13',
      source: 'pdf',
      values: [],
      file: { contentType: 'image/png', dataBase64: pdf.dataBase64 },
    })).resolves.toEqual({ status: 'refused', code: 'file_type' });
    const scanned = await book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-11-13',
      source: 'pdf',
      values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
      file: pdf,
    });
    expect(scanned.status).toBe('ok');
    if (scanned.status !== 'ok') throw new Error('expected the file result');
    expect(scanned.value.file?.url).toContain('/v1/app/files/');

    const edited = await book.edit(home, typed.value.id, {
      values: [{ analyte: 'Testosterona total', value: '648', unit: 'ng/dL' }],
    });
    expect(edited.status).toBe('ok');
    if (edited.status !== 'ok') throw new Error('expected the edit');
    expect(edited.value.values).toEqual([
      { analyte: 'Testosterona total', value: '648', unit: 'ng/dL' },
    ]);

    const listed = await book.list(home);
    if (listed.status !== 'ok') throw new Error('expected the list');
    expect(listed.value.results.map((row) => row.collectedOn)).toEqual(['2026-12-01', '2026-11-13']);
    await expect(book.list(other)).resolves.toMatchObject({ status: 'ok', value: { results: [] } });
    await expect(book.one(other, typed.value.id)).resolves.toEqual({ status: 'not_found' });
  });

  it('AC-020.3 deleting removes the result, its analytes, and its file', async () => {
    const scanned = await book.add(home, {
      memberId: home.memberId,
      collectedOn: '2026-11-13',
      source: 'pdf',
      values: [{ analyte: 'HDL', value: '52', unit: 'mg/dL' }],
      file: pdf,
    });
    if (scanned.status !== 'ok') throw new Error('expected the file result');
    await expect(fileCount(home.groupId)).resolves.toBe(1);

    await expect(book.remove(other, scanned.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(book.remove(home, scanned.value.id)).resolves.toEqual({ status: 'ok', value: null });
    await expect(book.one(home, scanned.value.id)).resolves.toEqual({ status: 'not_found' });
    await expect(fileCount(home.groupId)).resolves.toBe(0);
    const values = await withGroup(database, home.groupId, async (transaction) => {
      const [rows] = await database.query(
        'SELECT id FROM lab_result_values',
        { transaction },
      );
      return rows;
    });
    expect(values).toHaveLength(0);
  });
});
