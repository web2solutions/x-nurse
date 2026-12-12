import { randomUUID } from 'node:crypto';
import { AffiliateDesk, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAffiliateStore from './postgres-affiliate-store';
import PostgresAuditStore from './postgres-audit-store';

const finance: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000f1', roles: ['affiliate finance'], origin: 'test',
};

// 003/FR-016, FR-017 (T-114, AC-017.1) on a real Postgres engine: the list with clicks,
// commissions and balance; each decision and its required fields; transitions only from the
// right state; the database refusing a rejected row without a reason.
describe('affiliate finance on Postgres (003/FR-016, FR-017)', () => {
  let database: Sequelize;
  let desk: AffiliateDesk;
  let affiliateId: string;
  let commission: string;
  let second: string;
  let payout: string;
  const now = new Date('2026-12-11T10:00:00Z');

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const groupId = randomUUID();
    const accountId = randomUUID();
    affiliateId = randomUUID();
    commission = randomUUID();
    second = randomUUID();
    payout = randomUUID();
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:finance, 'finance@example.com', 'x', ARRAY['affiliate finance']);
       INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId);
       INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:accountId, :groupId, 'parceira@example.com', 'UTC');
       INSERT INTO affiliates (id, account_id, code, created_at)
         VALUES (:affiliateId, :accountId, 'parceira', :now);
       INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
         VALUES (:k1, :affiliateId, :now), (:k2, :affiliateId, :now);
       INSERT INTO affiliate_commissions (id, affiliate_id, amount_cents, created_at)
         VALUES (:commission, :affiliateId, 1500, :now), (:second, :affiliateId, 2500, :now);
       INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at)
         VALUES (:payout, :affiliateId, 1500, :now)`,
      {
        replacements: {
          finance: finance.operatorId,
          groupId,
          accountId,
          affiliateId,
          k1: randomUUID(),
          k2: randomUUID(),
          commission,
          second,
          payout,
          now,
        },
      },
    );
    const audit = new PostgresAuditStore(database);
    desk = new AffiliateDesk({
      store: new PostgresAffiliateStore(database),
      clock: { now: () => now },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('lists the balance and decides commissions and payouts with their required fields (AC-017.1)', async () => {
    const listed = await desk.list(finance);
    expect(listed.status === 'ok' && listed.affiliates).toEqual([expect.objectContaining({
      code: 'parceira',
      accountEmail: 'parceira@example.com',
      clicks: 2,
      signUps: 2,
      pendingCents: 4000,
      balanceCents: 0,
      paidCents: 0,
      openPayouts: 1,
    })]);

    await expect(desk.decidePayout(finance, affiliateId, payout, { action: 'reject', reason: ' ' }))
      .resolves.toEqual({ status: 'invalid', fields: ['reason'] });
    const rejected = await desk.decidePayout(finance, affiliateId, payout, {
      action: 'reject', reason: 'Conta bancária divergente',
    });
    expect(rejected.status === 'ok' && rejected.affiliate.payouts[0]).toMatchObject({
      state: 'rejected', rejectionReason: 'Conta bancária divergente', decidedByEmail: 'finance@example.com',
    });
    await expect(desk.decidePayout(finance, affiliateId, payout, { action: 'approve' }))
      .resolves.toEqual({ status: 'conflict', code: 'invalid_transition' });

    await desk.decideCommission(finance, affiliateId, commission, { action: 'approve' });
    await desk.decideCommission(finance, affiliateId, second, { action: 'reject', reason: 'Cadastro duplicado' });
    const detail = await desk.detail(finance, affiliateId);
    expect(detail.status === 'ok' && [detail.affiliate.balanceCents, detail.affiliate.pendingCents])
      .toEqual([1500, 0]);
    await expect(desk.decideCommission(finance, affiliateId, commission, {
      action: 'pay', paidAt: new Date('2027-01-01T00:00:00Z'),
    })).resolves.toEqual({ status: 'invalid', fields: ['paidAt'] });
    const paid = await desk.decideCommission(finance, affiliateId, commission, {
      action: 'pay', paidAt: new Date('2026-12-11T12:00:00Z'),
    });
    expect(paid.status === 'ok' && paid.affiliate.balanceCents).toBe(0);

    const another = randomUUID();
    await database.query(
      `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at)
       VALUES (:another, :affiliateId, 1500, :now)`,
      { replacements: { another, affiliateId, now } },
    );
    await expect(desk.decidePayout(finance, affiliateId, another, {
      action: 'pay', paidAt: new Date('2026-12-10T00:00:00Z'), externalReference: 'PIX-1',
    })).resolves.toEqual({ status: 'conflict', code: 'invalid_transition' });
    await desk.decidePayout(finance, affiliateId, another, { action: 'approve' });
    await expect(desk.decidePayout(finance, affiliateId, another, {
      action: 'pay', paidAt: new Date('2026-12-10T00:00:00Z'), externalReference: 'x',
    })).resolves.toEqual({ status: 'invalid', fields: ['externalReference'] });
    const done = await desk.decidePayout(finance, affiliateId, another, {
      action: 'pay', paidAt: new Date('2026-12-10T00:00:00Z'), externalReference: 'PIX-2026-12-10-01',
    });
    expect(done.status === 'ok' && [done.affiliate.paidCents, done.affiliate.openPayouts])
      .toEqual([1500, 0]);
    await expect(desk.decidePayout(finance, randomUUID(), another, { action: 'approve' }))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('sets the commission per sign-up and lists it back (002/FR-020)', async () => {
    await expect(desk.setCommission(finance, -1)).resolves.toEqual({
      status: 'invalid', fields: ['commissionCents'],
    });
    await expect(desk.setCommission(finance, 100_001)).resolves.toEqual({
      status: 'invalid', fields: ['commissionCents'],
    });
    await expect(desk.setCommission({ ...finance, roles: ['catalog editor'] }, 2000))
      .resolves.toEqual({ status: 'denied' });
    const saved = await desk.setCommission(finance, 2000);
    expect(saved.status === 'ok' && saved.commissionCents).toBe(2000);
    const listed = await desk.list(finance);
    expect(listed.status === 'ok' && listed.commissionCents).toBe(2000);
  });

  it('refuses other roles, unknown affiliates, and rows without their required fields', async () => {
    const editor = { ...finance, roles: ['catalog editor'] };
    await expect(desk.list(editor)).resolves.toEqual({ status: 'denied' });
    await expect(desk.detail(editor, affiliateId)).resolves.toEqual({ status: 'denied' });
    await expect(desk.decideCommission(editor, affiliateId, commission, { action: 'approve' }))
      .resolves.toEqual({ status: 'denied' });
    await expect(desk.decidePayout(editor, affiliateId, payout, { action: 'approve' }))
      .resolves.toEqual({ status: 'denied' });
    await expect(desk.detail(finance, randomUUID())).resolves.toEqual({ status: 'not_found' });
    await expect(database.query(
      "UPDATE affiliate_payouts SET state = 'paid', paid_at = now() WHERE id = :payout",
      { replacements: { payout } },
    )).rejects.toThrow(/check constraint/u);
    await expect(database.query(
      "UPDATE affiliate_commissions SET state = 'rejected' WHERE id = :commission",
      { replacements: { commission } },
    )).rejects.toThrow(/check constraint/u);
  });
});
