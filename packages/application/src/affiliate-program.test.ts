import {
  describe, expect, it,
} from 'bun:test';
import AffiliateProgram, {
  type AffiliateProgramStore, type OwnAffiliate,
} from './affiliate-program';

const now = new Date('2026-12-12T10:00:00Z');
const account = '00000000-0000-4000-8000-0000000000a1';
const other = '00000000-0000-4000-8000-0000000000a2';

/** In-memory own-side store: one affiliate per account, clicks and movements in arrays. */
class MemoryProgram implements AffiliateProgramStore {
  readonly affiliates = new Map<string, OwnAffiliate & { accountId: string }>();

  async own(accountId: string): Promise<OwnAffiliate | null> {
    return this.affiliates.get(accountId) ?? null;
  }

  async activate(accountId: string, code: string): Promise<'ok' | 'taken' | 'exists'> {
    if (this.affiliates.has(accountId)) {
      return 'exists';
    }
    if ([...this.affiliates.values()].some((row) => row.code === code)) {
      return 'taken';
    }
    this.affiliates.set(accountId, {
      accountId, code, createdAt: now, clicks: 0, commissions: [], payouts: [],
    });
    return 'ok';
  }

  async requestPayout(accountId: string, request: {
    id: string; amountCents: number; at: Date;
  }): Promise<'ok' | 'no_affiliate' | 'over_balance'> {
    const own = this.affiliates.get(accountId);
    if (!own) {
      return 'no_affiliate';
    }
    const earned = own.commissions
      .filter((row) => row.state === 'approved' || row.state === 'paid')
      .reduce((total, row) => total + row.amountCents, 0);
    const committed = own.payouts
      .filter((row) => row.state !== 'rejected')
      .reduce((total, row) => total + row.amountCents, 0);
    if (request.amountCents > earned - committed) {
      return 'over_balance';
    }
    own.payouts.push({
      id: request.id,
      amountCents: request.amountCents,
      requestedAt: request.at,
      state: 'requested',
      rejectionReason: null,
      paidAt: null,
    });
    return 'ok';
  }

  async recordClick(code: string): Promise<boolean> {
    const own = [...this.affiliates.values()].find((row) => row.code === code);
    if (!own) {
      return false;
    }
    own.clicks += 1;
    return true;
  }
}

function program(store = new MemoryProgram()) {
  let sequence = 0;
  const next = () => {
    sequence += 1;
    return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
  };
  return new AffiliateProgram({ store, ids: { next }, clock: { now: () => now } });
}

describe('affiliate program (001/FR-037, 002/FR-020)', () => {
  it('answers null before activation and activates a normalized code', async () => {
    const useCase = program();
    await expect(useCase.view(account)).resolves.toEqual({ status: 'ok', affiliate: null });
    await expect(useCase.activate(account, '  Parceira-01 ')).resolves.toMatchObject({
      status: 'ok', affiliate: { code: 'parceira-01', clicks: 0, signUps: 0 },
    });
  });

  it('refuses bad codes, a taken code, and a second activation', async () => {
    const useCase = program();
    await expect(useCase.activate(account, 'x')).resolves.toEqual({
      status: 'invalid', fields: ['code'],
    });
    await expect(useCase.activate(account, 'código!')).resolves.toEqual({
      status: 'invalid', fields: ['code'],
    });
    await useCase.activate(account, 'parceira');
    await expect(useCase.activate(other, 'parceira')).resolves.toEqual({
      status: 'conflict', code: 'code_taken',
    });
    await expect(useCase.activate(account, 'outro-codigo')).resolves.toEqual({
      status: 'conflict', code: 'already_affiliate',
    });
  });

  it('summarizes pending, available and paid amounts without counting money twice', async () => {
    const store = new MemoryProgram();
    const useCase = program(store);
    await useCase.activate(account, 'parceira');
    const own = store.affiliates.get(account)!;
    own.clicks = 3;
    own.commissions.push(
      {
        id: 'c1', amountCents: 2000, createdAt: now, state: 'pending', rejectionReason: null,
      },
      {
        id: 'c2', amountCents: 2000, createdAt: now, state: 'approved', rejectionReason: null,
      },
      {
        id: 'c3', amountCents: 2000, createdAt: now, state: 'rejected', rejectionReason: 'Fraude',
      },
    );
    own.payouts.push({
      id: 'p1',
      amountCents: 500,
      requestedAt: now,
      state: 'rejected',
      rejectionReason: 'Conta divergente',
      paidAt: null,
    });
    const view = await useCase.view(account);
    expect(view.status === 'ok' && view.affiliate).toMatchObject({
      clicks: 3, signUps: 3, pendingCents: 2000, availableCents: 2000, paidCents: 0,
    });
    // A rejected payout never blocks the balance; a requested one does.
    await expect(useCase.requestPayout(account, 2001)).resolves.toEqual({
      status: 'conflict', code: 'over_balance',
    });
    await expect(useCase.requestPayout(account, 1500)).resolves.toMatchObject({
      status: 'ok', affiliate: { availableCents: 500 },
    });
  });

  it('validates the payout amount and answers not_found without an affiliate', async () => {
    const useCase = program();
    await expect(useCase.requestPayout(account, 99)).resolves.toEqual({
      status: 'invalid', fields: ['amountCents'],
    });
    await expect(useCase.requestPayout(account, 10.5)).resolves.toEqual({
      status: 'invalid', fields: ['amountCents'],
    });
    await expect(useCase.requestPayout(account, 1000)).resolves.toEqual({ status: 'not_found' });
  });

  it('records a click on a known code and ignores the rest (001/AC-037.1)', async () => {
    const store = new MemoryProgram();
    const useCase = program(store);
    await useCase.activate(account, 'parceira');
    await useCase.recordClick(' Parceira ');
    await useCase.recordClick('desconhecido');
    await useCase.recordClick('..');
    await expect(useCase.view(account)).resolves.toMatchObject({
      status: 'ok', affiliate: { clicks: 1 },
    });
  });
});
