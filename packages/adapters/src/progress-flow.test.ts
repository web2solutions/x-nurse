import { ProgressBook, type CustomerContext } from '@x-nurse/application';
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
import PostgresProgressStore from './postgres-progress-store';
import UuidSource from './uuid-source';

const home: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};
const dependent: CustomerContext = {
  ...home,
  memberId: '00000000-0000-4000-8000-0000000000b3',
  role: 'dependent',
};
const other: CustomerContext = {
  ...home,
  groupId: '22222222-2222-4222-8222-222222222222',
  memberId: '00000000-0000-4000-8000-0000000000b2',
};

const vault = () => new HealthFieldVault({ k1: Buffer.alloc(32, 9) });

describe('weight records and progress photos on Postgres (012/FR-010, FR-011)', () => {
  let database: Sequelize;
  let book: ProgressBook;
  let now: Date;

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
    now = new Date('2026-12-08T02:30:00Z');
    const clock = { now: () => now };
    book = new ProgressBook(
      new PostgresProgressStore(database, vault()),
      new PostgresFileStore(database, vault()),
      new FileGrantIssuer('test-secret', clock),
      new UuidSource(),
      clock,
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-010.1 saves one record per member and day, and saving again replaces it', async () => {
    // 012/FR-013. An owner cannot target a member of another group.
    const day = '2026-12-07';
    const { memberId } = other;
    const missing = { status: 'not_found' } as const;
    expect(await book.list(home, memberId)).toEqual(missing);
    expect(await book.record(home, memberId, day)).toEqual(missing);
    expect(await book.save(home, day, { memberId, weightKg: 68 })).toEqual(missing);
    expect(await book.addPhoto(home, day, {
      memberId, angle: 'front', file: { contentType: 'image/png', dataBase64: 'cG5n' },
    })).toEqual(missing);
    expect(await book.remove(home, day, memberId)).toEqual(missing);
    expect(await fileCount(home.groupId)).toBe(0);

    const saved = await book.save(home, '2026-12-07', { memberId: home.memberId, weightKg: 70.5, note: ' pós-treino ' });
    expect(saved).toEqual({ status: 'ok', value: { memberId: home.memberId, day: '2026-12-07' } });
    await book.save(home, '2026-12-06', { memberId: home.memberId, weightKg: 71 });
    const again = await book.save(home, '2026-12-07', { memberId: home.memberId, weightKg: 70.2 });
    expect(again.status).toBe('ok');

    const listed = await book.list(home);
    expect(listed).toMatchObject({ status: 'ok', value: { memberId: home.memberId } });
    if (listed.status !== 'ok') throw new Error('expected records');
    expect(listed.value.records).toHaveLength(2);
    expect(listed.value.records.map((row) => row.day)).toEqual(['2026-12-06', '2026-12-07']);
    const [, latest] = listed.value.records;
    expect(latest).toMatchObject({
      day: '2026-12-07', weightKg: 70.2, note: null, photos: [],
    });

    // A dependent only ever sees their own records, even asking for another member.
    await expect(book.list(dependent, home.memberId)).resolves.toMatchObject({
      status: 'ok', value: { memberId: dependent.memberId, records: [] },
    });
    await expect(book.list(dependent)).resolves.toMatchObject({
      status: 'ok', value: { memberId: dependent.memberId, records: [] },
    });
    await expect(book.list(other)).resolves.toMatchObject({ status: 'ok', value: { records: [] } });
  });

  it('AC-011.1 AC-010.2 a photo joins an existing record and leaves with it', async () => {
    const photo = { contentType: 'image/png', dataBase64: Buffer.from('png').toString('base64') };
    await expect(book.addPhoto(home, '2026-12-07', {
      memberId: home.memberId, angle: 'front', file: photo,
    })).resolves.toEqual({ status: 'refused', code: 'weight_missing' });
    await book.save(home, '2026-12-07', { memberId: home.memberId, weightKg: 70.5 });

    await expect(book.addPhoto(home, '2026-12-07', {
      memberId: home.memberId,
      angle: 'front',
      file: { contentType: 'text/plain', dataBase64: photo.dataBase64 },
    })).resolves.toEqual({ status: 'refused', code: 'file_type' });
    await expect(book.addPhoto(home, '2026-12-07', {
      memberId: home.memberId, angle: 'front', file: { ...photo, dataBase64: '' },
    })).resolves.toEqual({ status: 'refused', code: 'file_too_large' });
    const added = await book.addPhoto(home, '2026-12-07', {
      memberId: home.memberId, angle: 'front', note: 'semana 1', file: photo,
    });
    expect(added.status).toBe('ok');
    await book.addPhoto(home, '2026-12-07', { memberId: home.memberId, angle: 'side', file: photo });

    const record = await book.record(home, home.memberId, '2026-12-07');
    if (record.status !== 'ok') throw new Error('expected the record');
    expect(record.value.photos.map((entry) => [entry.angle, entry.note])).toEqual([
      ['front', 'semana 1'],
      ['side', null],
    ]);
    expect(record.value.photos[0]!.url).toContain('/v1/app/files/');
    expect(record.value.photos[0]!.url).toContain('grant=');
    // The note column holds the sealed envelope, never the plaintext (002/T-114).
    const sealed = await withGroup(database, home.groupId, async (transaction) => {
      const [rows] = await database.query(
        'SELECT note FROM progress_photos',
        { transaction },
      );
      return rows as { note: string | null }[];
    });
    expect(sealed[0]?.note).toMatch(/^v1\./u);
    await expect(fileCount(home.groupId)).resolves.toBe(2);

    // Replacing the same angle changes the file and discards the previous grant's target.
    expect(await book.addPhoto(home, '2026-12-07', {
      memberId: home.memberId, angle: 'front', note: 'nova', file: photo,
    })).toMatchObject({ status: 'ok' });
    const updated = await book.record(home, home.memberId, '2026-12-07');
    if (updated.status !== 'ok') throw new Error('expected the updated record');
    expect(updated.value.photos[0]!.url).not.toBe(record.value.photos[0]!.url);
    expect(updated.value.photos.map((entry) => [entry.angle, entry.note])).toEqual([
      ['front', 'nova'], ['side', null],
    ]);
    expect(await fileCount(home.groupId)).toBe(2);
    await expect(book.remove(home, '2026-12-07', home.memberId)).resolves.toEqual({ status: 'ok', value: null });
    await expect(book.record(home, home.memberId, '2026-12-07')).resolves.toEqual({ status: 'not_found' });
    await expect(book.remove(home, '2026-12-07', home.memberId)).resolves.toEqual({ status: 'not_found' });
    await expect(fileCount(home.groupId)).resolves.toBe(0);
  });

  it('AC-013.1 a linked member touches only their own records and photos', async () => {
    const photo = { contentType: 'image/png', dataBase64: Buffer.from('png').toString('base64') };
    await book.save(home, '2026-12-07', { memberId: home.memberId, weightKg: 70.5 });
    await book.addPhoto(home, '2026-12-07', { memberId: home.memberId, angle: 'front', file: photo });
    await book.save(dependent, '2026-12-07', { memberId: home.memberId, weightKg: 34.2 });
    await book.addPhoto(dependent, '2026-12-07', { memberId: home.memberId, angle: 'side', file: photo });

    // Even asking for the owner, the dependent's saves land on their own member (012/NFR-002).
    const listed = await book.list(dependent, home.memberId);
    if (listed.status !== 'ok') throw new Error('expected the list');
    expect(listed.value.memberId).toBe(dependent.memberId);
    expect(listed.value.records.map((row) => [row.day, row.weightKg, row.photos.length])).toEqual([
      ['2026-12-07', 34.2, 1],
    ]);
    const ownerList = await book.list(home);
    if (ownerList.status !== 'ok') throw new Error('expected the owner list');
    expect(ownerList.value.records.map((row) => row.photos.length)).toEqual([1]);

    // The dependent's photo id works for them; the owner's photo id is a not_found (012/NFR-002).
    const ownPhoto = listed.value.records[0]!.photos[0]!.id;
    const ownerPhoto = ownerList.value.records[0]!.photos[0]!.id;
    await expect(book.removePhoto(dependent, ownerPhoto)).resolves.toEqual({ status: 'not_found' });
    await expect(book.removePhoto(dependent, ownPhoto)).resolves.toEqual({ status: 'ok', value: null });
    const ownerRecord = await book.record(home, home.memberId, '2026-12-07');
    if (ownerRecord.status !== 'ok') throw new Error('expected the owner record');
    expect(ownerRecord.value.photos.map((entry) => entry.id)).toEqual([ownerPhoto]);
  });

  it('AC-011.1 the download grant opens only its own file, for one hour (decision 0025)', async () => {
    const clock = { now: () => now };
    const grants = new FileGrantIssuer('test-secret', clock);
    const fileId = '33333333-3333-4333-8333-333333333333';
    const token = grants.issue(home.groupId, fileId);

    expect(grants.verify(token, fileId)).toEqual({ groupId: home.groupId });
    expect(grants.verify(token, '44444444-4444-4444-8444-444444444444')).toBeNull();
    expect(grants.verify(`${token.slice(0, -2)}xx`, fileId)).toBeNull();
    expect(grants.verify('not-a-grant', fileId)).toBeNull();

    // Two hours later the ticket is expired.
    now = new Date('2026-12-08T05:00:00Z');
    expect(grants.verify(token, fileId)).toBeNull();
  });
});
