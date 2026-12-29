import { expect, it } from 'bun:test';
import Topics from '../../../infra/server/panel/topics.ts';

it.each(['units-first', 'services-first'])('040/FR-017 AC-017.1 refuses overdue dependencies in %s order', async (order) => {
  let finish: ((value: number) => void) | undefined;
  const held = new Promise<number>((resolve) => { finish = resolve; });
  let calls = 0;
  let derivedCalls = 0;
  const units = {
    everyMs: 5,
    quietMs: 15,
    read: async () => { calls += 1; return calls === 1 ? 42 : held; },
  };
  const services = {
    everyMs: 1,
    quietMs: 1,
    dependsOn: ['units'],
    read: async () => { derivedCalls += 1; return 42; },
  };
  const topics = new Topics(order === 'services-first' ? { services, units } : { units, services });
  await Promise.all(topics.tick(0));
  await Promise.all(topics.tick(1));
  const pending = topics.tick(15);
  await Promise.resolve();
  const completedDerived = derivedCalls;
  await Promise.all(topics.tick(31));
  expect(topics.value('units')).toBe(42);
  expect(calls).toBe(2);
  const overdue = topics.sources(['units'], {}).units;
  expect(overdue).toMatchObject({
    version: 2,
    state: 'stale',
    lastValidAt: 0,
    attemptedAt: 15,
    error: 'A coleta não foi concluída no intervalo esperado.',
  });
  expect(topics.sources(['services'], {}).services?.state).toBe('stale');
  expect(derivedCalls).toBe(completedDerived);
  expect(topics.changed(['units'], { units: 1 }, 31)).toEqual({});
  await Promise.all(topics.tick(100));
  expect(topics.sources(['units'], {}).units).toEqual(overdue);
  expect(calls).toBe(2);
  if (!finish) throw new Error('The controlled collector must be pending.');
  finish(84);
  await Promise.all(pending);
  expect(topics.value('units')).toBe(84);
  expect(topics.sources(['units'], {}).units).toMatchObject({
    version: 3, state: 'current', lastValidAt: 15, attemptedAt: 15, error: null,
  });
  await Promise.all(topics.tick(101));
  expect(topics.sources(['services'], {}).services?.state).toBe('current');
});

it('040/FR-017 AC-017.1 reports a never-completed first collector without inventing a value', async () => {
  let finish: ((value: number) => void) | undefined;
  const held = new Promise<number>((resolve) => { finish = resolve; });
  const topics = new Topics({ host: { everyMs: 10, quietMs: 10, read: async () => held } });
  const pending = topics.tick(0);
  await Promise.all(topics.tick(11));
  const unavailable = topics.sources(['host'], {}).host;
  expect(unavailable).toMatchObject({
    state: 'unavailable', version: 1, lastValidAt: null, attemptedAt: 0,
  });
  expect(topics.value('host')).toBeUndefined();
  expect(topics.changed(['host'], {}, 11)).toEqual({});
  await Promise.all(topics.tick(100));
  expect(topics.sources(['host'], {}).host).toEqual(unavailable);
  if (!finish) throw new Error('The controlled collector must be pending.');
  finish(7);
  await Promise.all(pending);
  expect(topics.sources(['host'], {}).host).toMatchObject({ state: 'current', version: 2 });
  expect(topics.value('host')).toBe(7);
});

it('040/FR-017 AC-017.1 rechecks dependency availability when a pending derived read finishes', async () => {
  let finishUnits: ((value: number) => void) | undefined;
  let finishServices: ((value: number) => void) | undefined;
  const heldUnits = new Promise<number>((resolve) => { finishUnits = resolve; });
  const heldServices = new Promise<number>((resolve) => { finishServices = resolve; });
  let unitCalls = 0;
  let serviceCalls = 0;
  const topics = new Topics({
    units: {
      everyMs: 15,
      quietMs: 15,
      read: async () => { unitCalls += 1; return unitCalls === 1 ? 42 : heldUnits; },
    },
    services: {
      everyMs: 1,
      quietMs: 1,
      dependsOn: ['units'],
      read: async () => { serviceCalls += 1; return serviceCalls === 1 ? 42 : heldServices; },
    },
  });
  await Promise.all(topics.tick(0));
  await Promise.all(topics.tick(1));
  const pending = topics.tick(15);
  const servicePending = pending[1];
  if (!servicePending || !finishServices || !finishUnits) {
    throw new Error('Both controlled collectors must be pending.');
  }
  await Promise.all(topics.tick(31));
  expect(topics.sources(['units'], {}).units?.state).toBe('stale');
  finishServices(99);
  await servicePending;
  expect(topics.value('services')).toBe(42);
  expect(topics.sources(['services'], {}).services).toMatchObject({
    state: 'stale', lastValidAt: 0,
  });
  finishUnits(84);
  await Promise.all(pending);
});

it('040/FR-017 AC-017.1 respects quiet cadence and the actual start when an action hurries a pending read', async () => {
  let finish: ((value: number) => void) | undefined;
  const held = new Promise<number>((resolve) => { finish = resolve; });
  let calls = 0;
  const topics = new Topics({
    units: {
      everyMs: 5,
      quietMs: 15,
      read: async () => { calls += 1; return calls === 1 ? 42 : held; },
    },
  });
  await Promise.all(topics.tick(0));
  expect(topics.tick(14)).toEqual([]);
  expect(topics.sources(['units'], {}).units?.state).toBe('current');
  const pending = topics.tick(15);
  topics.hurry('units');
  await Promise.all(topics.tick(21));
  expect(topics.sources(['units'], {}).units).toMatchObject({ state: 'current', version: 1 });
  await Promise.all(topics.tick(30));
  expect(topics.sources(['units'], {}).units?.state).toBe('current');
  await Promise.all(topics.tick(31));
  expect(topics.sources(['units'], {}).units).toMatchObject({
    state: 'stale', version: 2, attemptedAt: 15,
  });
  expect(calls).toBe(2);
  if (!finish) throw new Error('The controlled collector must be pending.');
  finish(42);
  await Promise.all(pending);
  expect(topics.sources(['units'], {}).units?.state).toBe('current');
});

it('040/FR-017 AC-017.1 accepts a normal dependency refresh during a pending derived read', async () => {
  let finish: ((value: number) => void) | undefined;
  const held = new Promise<number>((resolve) => { finish = resolve; });
  const topics = new Topics({
    units: { everyMs: 10, quietMs: 10, read: async () => 42 },
    services: {
      everyMs: 1, quietMs: 20, dependsOn: ['units'], read: async () => held,
    },
  });
  await Promise.all(topics.tick(0));
  topics.changed(['services'], {}, 1);
  const pending = topics.tick(1);
  await Promise.all(topics.tick(10));
  expect(topics.sources(['units'], {}).units?.version).toBe(2);
  if (!finish) throw new Error('The controlled collector must be pending.');
  finish(84);
  await Promise.all(pending);
  expect(topics.value('services')).toBe(84);
  expect(topics.sources(['services'], {}).services).toMatchObject({
    state: 'current', lastValidAt: 0, attemptedAt: 1,
  });
});
