import {
  CloseAccount, type CustomerContext, MemberDirectory, type Profile, ProfileBook,
} from '@x-nurse/application';
import {
  access, mkdir, mkdtemp, readFile, rm, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import HealthFieldVault from './health-field-vault';
import LocalCustomerCustody from './local-customer-custody';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuthStore from './postgres-auth-store';
import PostgresCoachStore from './postgres-coach-store';
import PostgresMemberProfileStore from './postgres-member-profile-store';
import PostgresMemberStore from './postgres-member-store';
import PostgresProfileStore from './postgres-profile-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const ids = {
  owner: ['00000000-0000-4000-8000-0000000000c1', '10000000-0000-4000-8000-0000000000c1', '20000000-0000-4000-8000-0000000000c1'],
  joiner: ['00000000-0000-4000-8000-0000000000c2', '10000000-0000-4000-8000-0000000000c2', '20000000-0000-4000-8000-0000000000c2'],
} as const;

const firstKey = Buffer.alloc(32, 7);
const secondKey = Buffer.alloc(32, 8);

const full: Profile = {
  name: '  Ana Lima ',
  contactEmail: ' ana@contato.com ',
  mobilePhone: '+55 11 99999-0000',
  weightKg: 72.5,
  heightCm: 168,
  biologicalSex: 'female',
  dateOfBirth: '1990-04-30',
  activityLevel: 'active',
  trainingType: 'weight_training',
  goals: 'Ganhar massa magra',
  healthNotes: 'Alergia a dipirona',
};

describe('the member profile on Postgres (XNU-98, 001/FR-002, AC-002.1, NFR-001, decision 0012)', () => {
  let database: Sequelize;
  let auth: PostgresAuthStore;
  let book: ProfileBook;
  let directory: MemberDirectory;
  let now: Date;

  const account = async (key: keyof typeof ids, email: string): Promise<CustomerContext> => {
    const [id, groupId, memberId] = ids[key];
    await auth.createAccount({
      id, groupId, memberId, email, timeZone: 'America/Sao_Paulo', passwordHash: 'h',
    }, { hash: `${key}-token`, kind: 'confirmation', expiresAt: now });
    const found = await auth.findAccountById(id);
    if (!found?.memberId || !found.memberRole) throw new Error('expected an owner member');
    return {
      accountId: id,
      groupId: found.groupId,
      timeZone: found.timeZone,
      confirmationMode: found.confirmationMode,
      memberId: found.memberId,
      role: found.memberRole,
    };
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T12:00:00Z');
    auth = new PostgresAuthStore(database);
    const clock = { now: () => now };
    book = new ProfileBook(
      new PostgresMemberProfileStore(database, new HealthFieldVault({ k1: firstKey })),
      clock,
    );
    const members = new PostgresMemberStore(database);
    directory = new MemberDirectory(members, members, new RandomTokens(), clock, new UuidSource());
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('001/AC-002.1 001/NFR-001 saves and authenticates the sealed profile (XNU-146)', async () => {
    const ana = await account('owner', 'ana@example.com');
    await expect(book.read(ana)).resolves.toEqual({
      status: 'ok',
      value: {
        name: 'ana',
        contactEmail: null,
        mobilePhone: null,
        weightKg: null,
        heightCm: null,
        biologicalSex: null,
        dateOfBirth: null,
        activityLevel: null,
        trainingType: null,
        goals: '',
        healthNotes: '',
      },
    });
    const expected = {
      ...full, name: 'Ana Lima', contactEmail: 'ana@contato.com',
    };
    await expect(book.save(ana, full)).resolves.toEqual({ status: 'ok', value: expected });
    await expect(book.read(ana)).resolves.toEqual({ status: 'ok', value: expected });
    await expect(directory.members(ana)).resolves.toMatchObject([{ name: 'Ana Lima' }]);

    // Authenticate the persisted envelope instead of matching random ciphertext substrings.
    const [rows] = await database.query('SELECT sealed FROM profiles');
    const [row] = rows as { sealed: string }[];
    expect(row!.sealed).toMatch(/^v1\.k1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u);
    const opened = new HealthFieldVault({ k1: firstKey }).open(row!.sealed);
    expect(JSON.parse(opened)).toEqual({
      weightKg: 72.5,
      heightCm: 168,
      biologicalSex: 'female',
      dateOfBirth: '1990-04-30',
      goals: 'Ganhar massa magra',
      healthNotes: 'Alergia a dipirona',
    });
    expect(() => new HealthFieldVault({ k1: secondKey }).open(row!.sealed)).toThrow();

    // After a key rotation the old value still opens, and the next save seals with the new key.
    const ring = new HealthFieldVault({ k1: firstKey, k2: secondKey });
    const rotated = new ProfileBook(
      new PostgresMemberProfileStore(database, ring),
      { now: () => now },
    );
    await expect(rotated.read(ana)).resolves.toEqual({ status: 'ok', value: expected });
    const cleared = {
      ...expected, weightKg: null, dateOfBirth: null, healthNotes: '', mobilePhone: ' ',
    };
    await expect(rotated.save(ana, cleared)).resolves.toMatchObject({ status: 'ok' });
    const [again] = await database.query('SELECT sealed FROM profiles');
    expect((again as { sealed: string }[])[0]!.sealed).toMatch(/^v1\.k2\./u);
    await expect(rotated.read(ana)).resolves.toMatchObject({
      value: {
        weightKg: null, dateOfBirth: null, healthNotes: '', mobilePhone: null, heightCm: 168,
      },
    });
    // A ring without the key that sealed the value fails closed instead of reading garbage.
    const lost = new ProfileBook(
      new PostgresMemberProfileStore(database, new HealthFieldVault({ k1: firstKey })),
      { now: () => now },
    );
    await expect(lost.read(ana)).rejects.toThrow('not in the ring');
  });

  it('nutrition reads and writes the same sealed profile and keeps the rest (decision 0012)', async () => {
    const ana = await account('owner', 'ana@example.com');
    await book.save(ana, full);
    const nutrition = new PostgresProfileStore(
      database,
      new HealthFieldVault({ k1: firstKey }),
      { now: () => now },
    );
    await expect(nutrition.read(ana.accountId)).resolves.toEqual({
      biologicalSex: 'female', birthDay: '1990-04-30', heightCm: 168, activity: 'active',
    });
    await nutrition.save(ana.accountId, {
      biologicalSex: 'other', birthDay: '1991-05-01', heightCm: 170, activity: 'athlete',
    });
    await expect(book.read(ana)).resolves.toEqual({
      status: 'ok',
      value: {
        ...full,
        name: 'Ana Lima',
        contactEmail: 'ana@contato.com',
        biologicalSex: 'other',
        dateOfBirth: '1991-05-01',
        heightCm: 170,
        activityLevel: 'athlete',
      },
    });
  });

  it('AC-002.1 NFR-005 refuses every out-of-range field and stores nothing', async () => {
    const ana = await account('owner', 'ana@example.com');
    await expect(book.save(ana, {
      ...full,
      name: ' ',
      contactEmail: 'not-an-address',
      mobilePhone: '9'.repeat(31),
      weightKg: 700.1,
      heightCm: 0,
      dateOfBirth: '2026-12-08',
      goals: 'g'.repeat(501),
      healthNotes: 'n'.repeat(1001),
    })).resolves.toEqual({
      status: 'invalid',
      fields: ['name', 'contactEmail', 'mobilePhone', 'weightKg', 'heightCm', 'dateOfBirth', 'goals', 'healthNotes'],
    });
    await expect(book.save(ana, { ...full, dateOfBirth: '1990-02-30' }))
      .resolves.toEqual({ status: 'invalid', fields: ['dateOfBirth'] });
    await expect(book.save(ana, { ...full, dateOfBirth: '1899-12-31', weightKg: Number.NaN }))
      .resolves.toEqual({ status: 'invalid', fields: ['weightKg', 'dateOfBirth'] });
    const [rows] = await database.query('SELECT 1 FROM profiles');
    expect(rows).toHaveLength(0);

    // The limits themselves are accepted; today in the group's zone is a valid birth day.
    await expect(book.save(ana, {
      ...full, weightKg: 700, heightCm: 300, dateOfBirth: '2026-12-07', goals: 'g'.repeat(500), healthNotes: 'n'.repeat(1000),
    })).resolves.toMatchObject({ status: 'ok' });
  });

  it('keeps each group to its own profiles and moves the profile with an accepted invitation', async () => {
    const ana = await account('owner', 'ana@example.com');
    const bia = await account('joiner', 'bia@example.com');
    await book.save(bia, { ...full, name: 'Bia', goals: 'Correr 10 km' });

    // Another group's member, or an id that is not a member, reads and saves nothing.
    const stranger = { ...ana, memberId: bia.memberId };
    await expect(book.read(stranger)).resolves.toEqual({ status: 'not_found' });
    await expect(book.save(stranger, full)).resolves.toEqual({ status: 'not_found' });
    await expect(book.read({ ...ana, memberId: 'missing' })).resolves.toEqual({ status: 'not_found' });
    await expect(book.save({ ...ana, memberId: 'missing' }, full)).resolves.toEqual({ status: 'not_found' });

    const added = await directory.add(ana, { name: 'Theo', role: 'dependent' });
    if (added.status !== 'ok') throw new Error('expected a member');
    const invitation = await directory.invite(ana, added.value.id);
    if (invitation.status !== 'ok') throw new Error('expected an invitation');
    await expect(directory.accept(bia.accountId, invitation.value.token))
      .resolves.toEqual({ status: 'ok', value: null });

    // The profile now belongs to Theo in Ana's group; the member keeps the name Ana gave.
    const theo = { ...bia, groupId: ana.groupId, memberId: added.value.id };
    await expect(book.read(theo)).resolves.toMatchObject({
      value: { name: 'Theo', goals: 'Correr 10 km', weightKg: 72.5 },
    });
    const [rows] = await database.query('SELECT member_id, group_id FROM profiles');
    expect(rows).toEqual([{ member_id: added.value.id, group_id: ana.groupId }]);
    // The profile is private to its account: Ana, owner of the same group, reads no row.
    await expect(withAccount(database, ana.accountId, async (transaction) => {
      const [visible] = await database.query('SELECT member_id FROM profiles', { transaction });
      return visible;
    })).resolves.toEqual([]);
  });

  it('an invitation accepted by an account without a profile leaves the member as it was', async () => {
    const ana = await account('owner', 'ana@example.com');
    const bia = await account('joiner', 'bia@example.com');
    const added = await directory.add(ana, { name: 'Theo', role: 'dependent' });
    if (added.status !== 'ok') throw new Error('expected a member');
    const invitation = await directory.invite(ana, added.value.id);
    if (invitation.status !== 'ok') throw new Error('expected an invitation');
    await directory.accept(bia.accountId, invitation.value.token);
    await expect(book.read({ ...bia, groupId: ana.groupId, memberId: added.value.id }))
      .resolves.toMatchObject({ value: { name: 'Theo', goals: '', weightKg: null } });
  });

  it('034/T-009 FR-012 releases a late withdrawal after the account is already gone', async () => {
    const ana = await account('owner', 'ana@example.com');
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-late-profile-custody-'));
    const root = join(base, 'private');
    const custody = new LocalCustomerCustody(root);
    const configured = new PostgresMemberProfileStore(
      database,
      new HealthFieldVault({ k1: firstKey }),
      custody,
    );
    const closer = new CloseAccount(new PostgresCoachStore(database, custody));
    try {
      await expect(configured.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: true,
      }, now)).resolves.toBe(true);
      await expect(closer.close(ana.accountId, ana.accountId)).resolves.toEqual({
        status: 'ok', deletedGroup: true, ownerAccountId: null,
      });
      await expect(configured.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: false,
      }, now)).resolves.toBe(false);
      const authority = JSON.parse(
        await readFile(join(root, 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(authority.blocked).toBe(false);
      await expect(closer.close(ana.accountId, ana.accountId)).resolves.toEqual({ status: 'not_found' });
      await expect(configured.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: false,
      }, now)).resolves.toBe(false);
      const retried = JSON.parse(
        await readFile(join(root, 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(retried.blocked).toBe(false);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-009 FR-012 binds a consent that is older than the custody at the next save', async () => {
    const ana = await account('owner', 'ana@example.com');
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-earlier-consent-'));
    const root = join(base, 'private');
    const custody = new LocalCustomerCustody(root);
    const configured = new PostgresMemberProfileStore(
      database,
      new HealthFieldVault({ k1: firstKey }),
      custody,
    );
    const bound = async () => {
      const [rows] = await database.query('SELECT identity::text AS identity FROM lake_customer_custody');
      return (rows as { identity: string }[]).map(({ identity }) => identity);
    };
    const save = (profile: Profile) => configured.save(ana.accountId, ana.memberId, profile, now);
    try {
      // Without a consent, a save touches neither the binding nor the private root.
      await expect(save(full)).resolves.toBe(true);
      expect(await bound()).toEqual([]);
      await expect(access(root)).rejects.toThrow();

      await expect(book.save(ana, { ...full, lakeConsent: true })).resolves.toMatchObject({ status: 'ok' });
      expect(await bound()).toEqual([]);

      // Another private operation holds the lease: the profile is saved, and the binding waits.
      await custody.withLease(async () => {
        await expect(save({ ...full, goals: 'Correr' })).resolves.toBe(true);
      }, { initialize: true });
      expect(await bound()).toEqual([]);
      await expect(book.read(ana)).resolves.toMatchObject({ value: { goals: 'Correr', lakeConsent: true } });

      await expect(save(full)).resolves.toBe(true);
      const authority = JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
        identity: string; blocked: boolean;
      };
      expect(await bound()).toEqual([authority.identity]);
      expect(authority.blocked).toBe(false);
      await expect(save(full)).resolves.toBe(true);
      expect(await bound()).toEqual([authority.identity]);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-010 FR-012 keeps the custody open when an earlier consent cannot be bound', async () => {
    const ana = await account('owner', 'ana@example.com');
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-earlier-failure-'));
    const root = join(base, 'private');
    const vault = new HealthFieldVault({ k1: firstKey });
    const kept: unknown[] = [];
    const store = new PostgresMemberProfileStore(
      database,
      vault,
      new LocalCustomerCustody(root),
      (error) => kept.push(error),
    );
    const save = () => store.save(ana.accountId, ana.memberId, full, now);
    const count = async () => {
      const [rows] = await database.query('SELECT 1 FROM lake_customer_custody');
      return rows.length;
    };
    const blocked = async () => (JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as { blocked: boolean }).blocked;
    try {
      await expect(book.save(ana, { ...full, lakeConsent: true })).resolves.toMatchObject({ status: 'ok' });
      await database.query("ALTER TABLE lake_customer_custody ADD CONSTRAINT refuses_all CHECK (identity::text = '') NOT VALID");
      try {
        await expect(save()).resolves.toBe(true);
        expect(await count()).toBe(0);
        expect(await blocked()).toBe(false);
        // The profile answers ok, so only the report tells that the binding failed.
        expect(kept).toHaveLength(1);
        expect(String(kept[0])).toContain('refuses_all');
      } finally {
        await database.query('ALTER TABLE lake_customer_custody DROP CONSTRAINT refuses_all');
      }

      // The consent leaves after the first look, and before the lease.
      class Late extends LocalCustomerCustody {
        override async withLease<T>(...asked: Parameters<LocalCustomerCustody['withLease']>): Promise<T> {
          await expect(book.save(ana, { ...full, lakeConsent: false })).resolves.toMatchObject({ status: 'ok' });
          return super.withLease(...asked) as Promise<T>;
        }
      }
      const late = new PostgresMemberProfileStore(database, vault, new Late(root));
      await expect(late.save(ana.accountId, ana.memberId, full, now)).resolves.toBe(true);
      expect(await count()).toBe(0);
      expect(await blocked()).toBe(false);

      await expect(book.save(ana, { ...full, lakeConsent: true })).resolves.toMatchObject({ status: 'ok' });
      await expect(save()).resolves.toBe(true);
      expect(await count()).toBe(1);
      expect(kept).toHaveLength(1);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-010 FR-012 keeps a saved profile when the private root cannot be used', async () => {
    const ana = await account('owner', 'ana@example.com');
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-earlier-unusable-'));
    const file = join(base, 'file');
    await writeFile(file, 'not a directory');
    const kept: unknown[] = [];
    const store = new PostgresMemberProfileStore(
      database,
      new HealthFieldVault({ k1: firstKey }),
      new LocalCustomerCustody(join(file, 'private')),
      (error) => kept.push(error),
    );
    try {
      await expect(book.save(ana, { ...full, lakeConsent: true })).resolves.toMatchObject({ status: 'ok' });
      await expect(store.save(ana.accountId, ana.memberId, { ...full, goals: 'Correr' }, now)).resolves.toBe(true);
      await expect(book.read(ana)).resolves.toMatchObject({ value: { goals: 'Correr', lakeConsent: true } });
      const [rows] = await database.query('SELECT 1 FROM lake_customer_custody');
      expect(rows).toHaveLength(0);
      expect(kept).toHaveLength(1);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-009 FR-012 rolls back a mismatched erasure and keeps custody blocked', async () => {
    const ana = await account('owner', 'ana@example.com');
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-profile-custody-'));
    const root = join(base, 'right');
    const wrong = join(base, 'wrong');
    const vault = new HealthFieldVault({ k1: firstKey });
    const configured = new PostgresMemberProfileStore(
      database,
      vault,
      new LocalCustomerCustody(root),
    );
    try {
      await expect(configured.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: true,
      }, now)).resolves.toBe(true);
      await Promise.all([root, wrong].map(async (directoryPath) => {
        const exportDirectory = join(directoryPath, 'exports', 'export-legacy');
        await mkdir(exportDirectory, { recursive: true });
        await writeFile(join(exportDirectory, 'customer.sealed'), 'sealed');
      }));
      const mismatched = new PostgresMemberProfileStore(
        database,
        vault,
        new LocalCustomerCustody(wrong),
      );
      await expect(mismatched.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: false,
      }, now)).rejects.toThrow('binding is missing or different');
      await expect(access(join(wrong, 'exports', 'export-legacy', 'customer.sealed')))
        .rejects.toThrow();
      const authority = JSON.parse(
        await readFile(join(wrong, 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(authority.blocked).toBe(true);
      await expect(book.read(ana)).resolves.toMatchObject({ value: { lakeConsent: true } });

      // Omitting the configured root cannot silently turn a bound database back into SQL-only.
      await expect(book.save(ana, { ...full, lakeConsent: false })).rejects.toThrow(
        'LAKE_CUSTOMER_ROOT is required',
      );
      await expect(configured.save(ana.accountId, ana.memberId, {
        ...full, lakeConsent: false,
      }, now)).resolves.toBe(true);
      await expect(access(join(root, 'exports', 'export-legacy', 'customer.sealed')))
        .rejects.toThrow();
      const after = await book.read(ana);
      expect(after.status).toBe('ok');
      if (after.status === 'ok') expect('lakeConsent' in after.value).toBe(false);

      await expect(configured.save(ana.accountId, '00000000-0000-4000-8000-000000000099', {
        ...full, lakeConsent: false,
      }, now)).resolves.toBe(false);
      const absent = JSON.parse(
        await readFile(join(root, 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(absent.blocked).toBe(false);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});
