import { randomUUID } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAffiliateProgramStore from './postgres-affiliate-program-store';
import PostgresAuthStore from './postgres-auth-store';

// 001/FR-037, 002/FR-020 (XNU-157) on a real Postgres engine: the account activates its code
// through row-level security, a click is recorded as the public role, the balance fits one
// payout under the advisory lock, and one account never reads another account's affiliate.
describe('affiliate program store on Postgres (001/FR-037, 002/FR-020)', () => {
  let database: Sequelize;
  let store: PostgresAffiliateProgramStore;
  let account: string;
  let stranger: string;
  const now = new Date('2026-12-12T10:00:00Z');

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    account = randomUUID();
    stranger = randomUUID();
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES (:account, :account), (:stranger, :stranger);
       INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:account, :account, 'dona@example.com', 'UTC'),
                (:stranger, :stranger, 'outra@example.com', 'UTC')`,
      { replacements: { account, stranger } },
    );
    store = new PostgresAffiliateProgramStore(database);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('activates one code per account and keeps each code unique', async () => {
    await expect(store.activate(account, 'Parceira'.toLowerCase(), randomUUID(), now))
      .resolves.toBe('ok');
    await expect(store.activate(account, 'outro-codigo', randomUUID(), now)).resolves.toBe('exists');
    await expect(store.activate(stranger, 'parceira', randomUUID(), now)).resolves.toBe('taken');
    const own = await store.own(account);
    expect(own).toMatchObject({
      code: 'parceira', clicks: 0, commissions: [], payouts: [],
    });
  });

  it('records clicks as the public role and shows them only to the owner (AC-037.1)', async () => {
    await store.activate(account, 'parceira', randomUUID(), now);
    await store.activate(stranger, 'colega', randomUUID(), now);
    await expect(store.recordClick('desconhecido', randomUUID(), now)).resolves.toBe(false);
    await expect(store.recordClick('parceira', randomUUID(), now)).resolves.toBe(true);
    await expect(store.recordClick('parceira', randomUUID(), now)).resolves.toBe(true);
    // Row-level security: the stranger's own view never lists the partner's rows.
    await expect(store.own(stranger)).resolves.toMatchObject({ code: 'colega', clicks: 0 });
    await expect(store.own(account)).resolves.toMatchObject({ code: 'parceira', clicks: 2 });
    await expect(store.own(randomUUID())).resolves.toBeNull();
  });

  it('fits a payout into the available balance and refuses the rest', async () => {
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 500, at: now }))
      .resolves.toBe('no_affiliate');
    await store.activate(account, 'parceira', randomUUID(), now);
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 500, at: now }))
      .resolves.toBe('over_balance');
    const [rows] = await database.query(
      'SELECT id FROM affiliates WHERE code = \'parceira\'',
    ) as unknown as [{ id: string }[], unknown];
    const affiliateId = rows[0]!.id;
    await database.query(
      `INSERT INTO affiliate_commissions (id, affiliate_id, amount_cents, created_at, state)
         VALUES (:approved, :affiliateId, 2000, :now, 'approved'),
                (:pending, :affiliateId, 2000, :now, 'pending')`,
      {
        replacements: {
          approved: randomUUID(), pending: randomUUID(), affiliateId, now,
        },
      },
    );
    // Only the approved commission is available; the pending one is not.
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 2001, at: now }))
      .resolves.toBe('over_balance');
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 1500, at: now }))
      .resolves.toBe('ok');
    // The requested payout commits the balance: the rest no longer fits.
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 501, at: now }))
      .resolves.toBe('over_balance');
    await expect(store.requestPayout(account, { id: randomUUID(), amountCents: 500, at: now }))
      .resolves.toBe('ok');
    const own = await store.own(account);
    expect(own?.payouts.map((row) => row.amountCents).sort((a, b) => a - b)).toEqual([500, 1500]);
    expect(own?.commissions.map((row) => row.state).sort()).toEqual(['approved', 'pending']);
  });

  it('creates the pending commission when the sign-up comes through the link (002/FR-020)', async () => {
    await store.activate(account, 'parceira', randomUUID(), now);
    // Finance turns the commission on; the sign-up runs as app_auth, which reads only the
    // amount column of the settings row.
    await database.query('UPDATE backoffice_settings SET affiliate_commission_cents = 2000 WHERE id = 1');
    const auth = new PostgresAuthStore(database);
    const invited = randomUUID();
    const created = await auth.createAccount({
      id: invited,
      groupId: invited,
      memberId: randomUUID(),
      email: 'convidada@example.com',
      timeZone: 'UTC',
      passwordHash: 'x',
      referralCode: 'parceira',
    }, { hash: 'h', kind: 'confirmation', expiresAt: now });
    expect(created).toBe('created');
    const own = await store.own(account);
    expect(own?.commissions).toHaveLength(1);
    expect(own?.commissions[0]).toMatchObject({ amountCents: 2000, state: 'pending' });

    // An unknown code and a zero amount create no commission and never block the sign-up.
    await database.query('UPDATE backoffice_settings SET affiliate_commission_cents = 0 WHERE id = 1');
    const second = randomUUID();
    const withoutCode = await auth.createAccount({
      id: second,
      groupId: second,
      memberId: randomUUID(),
      email: 'sem-codigo@example.com',
      timeZone: 'UTC',
      passwordHash: 'x',
      referralCode: 'desconhecido',
    }, { hash: 'h2', kind: 'confirmation', expiresAt: now });
    expect(withoutCode).toBe('created');
    expect((await store.own(account))?.commissions).toHaveLength(1);
  });
});
