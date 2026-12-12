import { describe, expect, it } from 'bun:test';
import { ruleErrorMessage, validationErrorMessage } from '@x-nurse/i18n';
import {
  acceptInvitation,
  acceptQuantity,
  applyCoupon,
  attachProgressPhoto,
  changeMemberResource,
  confirmWithStock,
  discardItem,
  editLinkedItem,
  openCheckout,
  openSharedLink,
  publishNews,
  recordInventoryItem,
  reconstituteDiluent,
  rejectPendingDose,
  saveProfile,
  saveProposal,
  scheduleFrequency,
  scheduleItem,
  setRemaining,
  CycleGuard,
  undoConfirmation,
  type OpenCycle,
  type RuleResult,
  type Save,
} from './rules';

class Memory<T> {
  rows: T[] = [];

  save: Save<T> = async (row) => {
    this.rows.push(row);
  };
}

function refused<T>(result: RuleResult<T>, code: string, fields: string[]): void {
  expect(result.status).toBe('rejected');
  if (result.status === 'rejected') {
    expect(result.error.code).toBe(code);
    expect(result.error.fields).toEqual(fields);
  }
}

const cycle = {
  substanceId: 'semaglutide',
  memberId: 'member-1',
  path: 'protocol' as const,
};

describe('direct rule calls', () => {
  it('refuses a second open cycle on every path and saves nothing', async () => {
    const existing: OpenCycle = { ...cycle, state: 'active' };
    await Promise.all(['protocol', 'ad-hoc', 'duplicate'].map(async (path) => {
      const store = new Memory<OpenCycle>();
      const result = await new CycleGuard(store.save).start(
        existing,
        { ...cycle, path: path as OpenCycle['path'] },
        'en',
      );
      refused(result, 'cycle_already_open', ['substanceId']);
      expect(store.rows).toEqual([]);
      if (result.status === 'rejected') {
        expect(result.error.message).toBe(ruleErrorMessage('en', 'cycle_already_open'));
      }
    }));
  });

  it('starts a cycle when the previous one is completed or the member differs', async () => {
    const store = new Memory<OpenCycle>();
    const completed = await new CycleGuard(store.save).start(
      { ...cycle, state: 'completed' },
      cycle,
      'pt',
    );
    const otherMember = await new CycleGuard(store.save).start(
      { ...cycle, state: 'active' },
      { ...cycle, memberId: 'member-2' },
      'pt',
    );
    expect(completed.status).toBe('accepted');
    expect(otherMember.status).toBe('accepted');
    expect(store.rows).toHaveLength(2);
    expect(ruleErrorMessage('pt', 'cycle_already_open')).toBe(
      'Esta substância já tem um ciclo aberto para este membro.',
    );
  });

  it('does not schedule a weekly frequency without a weekday', async () => {
    const store = new Memory<{ frequency: string; weekdays: string[] }>();
    const weekly = await scheduleFrequency(
      { frequency: 'weekly', weekdays: [] },
      store.save,
      'en',
    );
    const twice = await scheduleFrequency(
      { frequency: 'every two weeks', weekdays: [] },
      store.save,
      'en',
    );
    const several = await scheduleFrequency(
      { frequency: '3 times per week', weekdays: [] },
      store.save,
      'en',
    );
    const alternate = await scheduleFrequency(
      { frequency: 'alternate days', weekdays: [] },
      store.save,
      'en',
    );
    refused(weekly, 'weekday_required', ['weekdays']);
    refused(twice, 'weekday_required', ['weekdays']);
    refused(several, 'weekday_required', ['weekdays']);
    expect(alternate.status).toBe('accepted');
    expect(store.rows).toEqual([{ frequency: 'alternate days', weekdays: [] }]);
  });

  it('does not schedule an empty, discarded, expired, or sealed item', async () => {
    const blocked = ['empty', 'discarded', 'expired', 'sealed'];
    await Promise.all(blocked.map(async (state) => {
      const store = new Memory<{ itemId: string }>();
      const result = await scheduleItem({ itemId: 'item-1', state }, store.save, 'en');
      refused(result, 'item_not_dispensable', ['itemId']);
      expect(store.rows).toEqual([]);
    }));
    const store = new Memory<{ itemId: string }>();
    const ready = await scheduleItem({ itemId: 'item-1', state: 'in use' }, store.save, 'en');
    expect(ready.status).toBe('accepted');
    expect(store.rows).toEqual([{ itemId: 'item-1' }]);
  });

  it('refuses a confirmation the remaining amount cannot cover', async () => {
    const store = new Memory<{ doseId: string; quantity: number }>();
    const short = await confirmWithStock(
      { doseId: 'dose-1', remaining: 0.2, quantity: 0.5 },
      store.save,
      'en',
    );
    refused(short, 'insufficient_stock', ['quantity']);
    expect(store.rows).toEqual([]);
    const negative = await confirmWithStock(
      { doseId: 'dose-1', remaining: 0.5, quantity: -1 },
      store.save,
      'en',
    );
    refused(negative, 'validation_failed', ['quantity']);
    const covered = await confirmWithStock(
      { doseId: 'dose-1', remaining: 0.5, quantity: 0.5 },
      store.save,
      'en',
    );
    expect(covered.status).toBe('accepted');
    expect(store.rows).toEqual([{ doseId: 'dose-1', quantity: 0.5 }]);
  });

  it('refuses undoing a confirmation that has no entry', async () => {
    const store = new Memory<{ doseId: string; state: 'pending' }>();
    const missing = await undoConfirmation(null, store.save, 'en');
    refused(missing, 'missing_entry', ['doseId']);
    expect(store.rows).toEqual([]);
    const undone = await undoConfirmation({ doseId: 'dose-1' }, store.save, 'en');
    expect(undone).toEqual({
      status: 'accepted',
      value: { doseId: 'dose-1', state: 'pending' },
    });
  });

  it('does not link a used or revoked invitation', async () => {
    const member = { memberId: 'member-1', accountId: 'account-1' };
    await Promise.all(['used', 'revoked'].map(async (status) => {
      const store = new Memory<{ invitationId: string; memberId: string; accountId: string }>();
      const result = await acceptInvitation(
        { id: 'invite-1', status },
        member,
        store.save,
        'en',
      );
      refused(result, 'invitation_closed', ['invitationId']);
      expect(store.rows).toEqual([]);
    }));
    const store = new Memory<{ invitationId: string; memberId: string; accountId: string }>();
    const linked = await acceptInvitation({ id: 'invite-1', status: 'open' }, member, store.save, 'en');
    expect(linked.status).toBe('accepted');
    expect(store.rows).toHaveLength(1);
  });

  it('does not open a revoked link and hides stock, notes, and progress', () => {
    const closed = openSharedLink({
      revoked: true,
      name: 'Cut',
      substances: ['semaglutide'],
      doses: ['0.5 mg'],
      times: ['08:00'],
      stock: 3,
      healthNotes: 'private',
      progress: ['photo'],
    }, 'en');
    refused(closed, 'link_revoked', ['token']);
    const opened = openSharedLink({
      revoked: false,
      name: 'Cut',
      substances: ['semaglutide'],
      doses: ['0.5 mg'],
      times: ['08:00'],
      stock: 3,
      healthNotes: 'private',
      progress: ['photo'],
    }, 'en');
    expect(opened).toEqual({
      status: 'accepted',
      value: {
        name: 'Cut',
        substances: ['semaglutide'],
        doses: ['0.5 mg'],
        times: ['08:00'],
      },
    });
  });

  it('refuses a profile that breaks the weight, goals, or notes limit', async () => {
    const ok = { weight: 80, goals: 'a', healthNotes: 'b' };
    const store = new Memory<typeof ok>();
    const heavy = await saveProfile({ ...ok, weight: 700.1 }, store.save, 'en');
    const goals = await saveProfile({ ...ok, goals: 'a'.repeat(501) }, store.save, 'en');
    const notes = await saveProfile({ ...ok, healthNotes: 'b'.repeat(1001) }, store.save, 'en');
    refused(heavy, 'validation_failed', ['weight']);
    refused(goals, 'validation_failed', ['goals']);
    refused(notes, 'validation_failed', ['healthNotes']);
    expect(store.rows).toEqual([]);
    if (heavy.status === 'rejected') {
      expect(heavy.error.message).toBe(validationErrorMessage('en'));
    }
    const boundary = await saveProfile({
      weight: 700,
      goals: 'a'.repeat(500),
      healthNotes: 'b'.repeat(1000),
    }, store.save, 'en');
    expect(boundary.status).toBe('accepted');
    expect(store.rows).toHaveLength(1);
  });

  it('refuses a diluent volume that is zero or negative', async () => {
    const store = new Memory<{ itemId: string; volume: number }>();
    const zero = await reconstituteDiluent({ itemId: 'item-1', volume: 0 }, store.save, 'en');
    const negative = await reconstituteDiluent({ itemId: 'item-1', volume: -1 }, store.save, 'en');
    refused(zero, 'validation_failed', ['diluentVolume']);
    refused(negative, 'validation_failed', ['diluentVolume']);
    expect(store.rows).toEqual([]);
    const saved = await reconstituteDiluent({ itemId: 'item-1', volume: 2 }, store.save, 'en');
    expect(saved.status).toBe('accepted');
  });

  it('refuses a negative dose and keeps a decimal comma', () => {
    const negative = acceptQuantity('-1', 'en');
    refused(negative, 'validation_failed', ['dose']);
    expect(acceptQuantity('1,5', 'en')).toEqual({ status: 'accepted', value: 1.5 });
  });

  it('refuses a hand-written remaining quantity', async () => {
    const store = new Memory<{ name: string }>();
    const written = await recordInventoryItem(
      { name: 'Vial', remaining: 9 },
      store.save,
      'en',
    );
    refused(written, 'remaining_is_derived', ['remaining']);
    expect(setRemaining('en').status).toBe('rejected');
    expect(store.rows).toEqual([]);
    await Promise.all([...Array(20).keys()].map(async (index) => {
      await recordInventoryItem({ name: `item-${index}` }, store.save, 'en');
    }));
    expect(store.rows).toHaveLength(20);
  });

  it('refuses a member changing someone else\'s dose or progress', async () => {
    const store = new Memory<{ resourceId: string; kind: 'dose' | 'progress' }>();
    const dose = await changeMemberResource({
      actorId: 'member-2',
      ownerId: 'member-1',
      kind: 'dose',
      resourceId: 'dose-1',
    }, store.save, 'en');
    const progress = await changeMemberResource({
      actorId: 'member-2',
      ownerId: 'member-1',
      kind: 'progress',
      resourceId: 'day-1',
    }, store.save, 'en');
    refused(dose, 'outside_member', ['memberId']);
    refused(progress, 'outside_member', ['memberId']);
    expect(store.rows).toEqual([]);
    const own = await changeMemberResource({
      actorId: 'member-1',
      ownerId: 'member-1',
      kind: 'dose',
      resourceId: 'dose-1',
    }, store.save, 'en');
    expect(own.status).toBe('accepted');
  });

  it('saves a proposal only after confirmation and drops a recommendation', async () => {
    const store = new Memory<{ kind: 'text' | 'label' | 'lab' }>();
    await Promise.all(['text', 'label', 'lab'].map(async (kind) => {
      const result = await saveProposal({
        kind: kind as 'text' | 'label' | 'lab',
        confirmed: false,
      }, store.save, 'en');
      refused(result, 'proposal_unconfirmed', []);
    }));
    const advice = await saveProposal({
      kind: 'lab',
      confirmed: true,
      recommendation: 'increase the dose',
    }, store.save, 'en');
    refused(advice, 'recommendation_refused', ['recommendation']);
    expect(store.rows).toEqual([]);
    const saved = await saveProposal({ kind: 'text', confirmed: true }, store.save, 'en');
    expect(saved.status).toBe('accepted');
    expect(store.rows).toEqual([{ kind: 'text' }]);
  });

  it('refuses a news item with any field outside the five', async () => {
    const store = new Memory<Record<string, string>>();
    const news = {
      title: 'Study',
      date: '2026-11-29',
      source: 'Desk',
      summary: 'Short',
      destination: '/news/study',
    };
    const extra = await publishNews({ ...news, body: 'long' }, store.save, 'en');
    refused(extra, 'news_fields', ['body']);
    expect(store.rows).toEqual([]);
    const saved = await publishNews(news, store.save, 'en');
    expect(saved).toEqual({ status: 'accepted', value: news });
    const missing = await publishNews({ title: 'Study' }, store.save, 'en');
    refused(missing, 'validation_failed', ['date', 'source', 'summary', 'destination']);
  });

  it('refuses a coupon and checkout', () => {
    refused(applyCoupon('en'), 'coupon_refused', ['coupon']);
    refused(openCheckout('en'), 'checkout_refused', []);
  });

  it('keeps the saved weight when a photo arrives', async () => {
    const store = new Memory<{ weight: number; photo: string }>();
    const saved = await attachProgressPhoto({
      weight: 80,
      photo: 'front.jpg',
      nextWeight: 90,
    }, store.save);
    expect(saved).toEqual({
      status: 'accepted',
      value: { weight: 80, photo: 'front.jpg' },
    });
  });

  it('does not reactivate a completed protocol through an inventory edit', async () => {
    const store = new Memory<{ nickname: string; protocolState: 'completed' }>();
    const saved = await editLinkedItem({ nickname: 'Morning', reactivate: true }, store.save);
    expect(saved).toEqual({
      status: 'accepted',
      value: { nickname: 'Morning', protocolState: 'completed' },
    });
  });

  it('rejects a dose without deducting stock', async () => {
    const store = new Memory<{ doseId: string; state: 'rejected'; deducted: 0 }>();
    const saved = await rejectPendingDose({ doseId: 'dose-1' }, store.save);
    expect(saved).toEqual({
      status: 'accepted',
      value: { doseId: 'dose-1', state: 'rejected', deducted: 0 },
    });
  });

  it('discards an item and keeps its history', async () => {
    const store = new Memory<{ itemId: string; state: 'discarded'; history: string[] }>();
    const saved = await discardItem({
      itemId: 'item-1',
      history: ['use-1'],
      deleteHistory: true,
    }, store.save);
    expect(saved).toEqual({
      status: 'accepted',
      value: { itemId: 'item-1', state: 'discarded', history: ['use-1'] },
    });
  });
});
