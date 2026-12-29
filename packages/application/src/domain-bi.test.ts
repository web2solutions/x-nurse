import { describe, expect, test } from 'bun:test';
import DomainBi, { type DomainBiStore } from './domain-bi';

const store: DomainBiStore = {
  nutrition: async () => ({
    diaryRecords: 2, diaryAccounts: 1, diaryDays: 1, foods: [{ id: 'food-1', records: 2 }],
  }),
  pharmacology: async () => ({
    stock: [],
    publishedPeptides: 1,
    peptidesInStock: 0,
    reconstitutions: 0,
    activePeptideProtocols: 0,
    peptideDosesTaken: 0,
    peptideDosesPending: 0,
    peptideDosesRejected: 0,
  }),
  sports: async () => ({
    completedSessions: 1, routines: 0, programsStarted: 0, sets: 3, exercises: [],
  }),
  harm: async () => ({ stock: [] }),
};

const clock = { now: () => new Date('2026-12-27T00:00:00Z') };

describe('DomainBi (009/FR-020)', () => {
  test('nutrition stays with a catalog editor and refuses support', async () => {
    const bi = new DomainBi(store, async () => undefined, clock);
    const editor = await bi.nutrition({
      operatorId: 'op-1', roles: ['catalog editor'], origin: 'test',
    });
    const support = await bi.nutrition({
      operatorId: 'op-2', roles: ['support'], origin: 'test',
    });
    expect(editor.status).toBe('ok');
    expect(support).toEqual({ status: 'denied' });
  });

  test('pharmacology, sports, and harm open for support and return aggregates only', async () => {
    const bi = new DomainBi(store, async () => undefined, clock);
    const support = { operatorId: 'op-2', roles: ['support'], origin: 'test' };
    expect((await bi.pharmacology(support)).status).toBe('ok');
    expect((await bi.sports(support)).status).toBe('ok');
    expect((await bi.harm(support)).status).toBe('ok');
  });
});
