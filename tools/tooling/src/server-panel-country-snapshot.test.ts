import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import Requests from '../../../infra/server/panel/requests.ts';
import RequestArchive from '../../../infra/server/panel/request-archive.ts';
import type { Asked } from '../../../infra/server/panel/origins.ts';

const make = () => {
  const file = new Database(':memory:');
  const requests = new Requests(file, {
    hosts: ['example.test'],
    country: async () => 'BR',
    names: async () => [],
    close: async () => true,
    closedHours: [1, 24, 168],
    own: [],
  });
  const now = Date.now();
  const row = (address: string, agent = 'Mozilla/5.0'): Asked => ({
    at: now,
    address,
    host: 'example.test',
    method: 'GET',
    path: '/',
    status: 200,
    bytes: 1,
    ms: 1,
    serviceMs: null,
    agent,
    from: '',
    odd: false,
    code: '',
  });
  return {
    file, requests, now, row,
  };
};

it('040/AC-009.2 freezes country membership and rendering across enrichment (XNU-533)', async () => {
  const {
    file, requests, now, row,
  } = make();
  try {
    await requests.take([row('203.0.113.7')], { name: 'live', inode: 1, offset: 1 });
    await requests.settle(now);
    await requests.take([
      row('203.0.113.7'), ...Array.from({ length: 250 }, () => row('203.0.113.8')),
    ], { name: 'live', inode: 1, offset: 2 });
    const ask = {
      host: null,
      cause: null,
      origin: null,
      network: null,
      text: '',
      from: 0,
      to: now + 1,
      before: null,
      country: 'BR',
    };
    const first = requests.find(ask);
    const unfiltered = requests.find({ ...ask, country: null });
    expect(first.total).toBe(2);
    await requests.settle(now + 1);
    const next = requests.find({
      ...ask, before: first.rows.at(-1)?.id ?? null, snapshot: first.snapshot,
    });
    expect(next.total).toBe(2);
    expect(next.rows).toEqual([]);
    const stable = requests.find({ ...ask, country: null, snapshot: unfiltered.snapshot });
    expect(stable.rows.map(({ country }) => country))
      .toEqual(unfiltered.rows.map(({ country }) => country));
    expect(requests.find(ask).total).toBe(252);
  } finally { file.close(); }
});

it('040/AC-019.2 replay does not rewrite current origin classification or identity (XNU-533)', async () => {
  const { file, requests, row } = make();
  try {
    await requests.take([row('203.0.113.7')], { name: 'live', inode: 1, offset: 1 });
    const before = requests.origin('203.0.113.7');
    await requests.take([row('203.0.113.7', 'Googlebot/2.1')], {
      name: 'old', inode: 2, offset: 1,
    }, true);
    const after = requests.origin('203.0.113.7');
    expect(after?.kind).toBe(before?.kind ?? null);
    expect(after?.agent).toBe(before?.agent ?? '');
    expect(after?.score).toBe(before?.score ?? 0);
  } finally { file.close(); }
});

it('040/AC-019.2 upgrades evidence v1 without losing retained country or exposing its revision', async () => {
  const {
    file, requests, now, row,
  } = make();
  try {
    await requests.take([row('203.0.113.7')], { name: 'live', inode: 1, offset: 1 });
    await requests.settle(now);
    const retained = requests.find({
      host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
    }).rows[0];
    if (!retained) throw new Error('A retained request is required.');
    file.exec('ALTER TABLE request DROP COLUMN countryVersion');
    file.exec('ALTER TABLE request DROP COLUMN kindVersion');
    file.query("UPDATE panel_schema SET version = 1 WHERE component = 'request-evidence'").run();
    const archive = new RequestArchive(file);
    const recovered = archive.request(retained.id);
    expect(recovered?.country).toBe('BR');
    expect(recovered).not.toHaveProperty('countryVersion');
    expect(recovered).not.toHaveProperty('kindVersion');
    expect(file.query("SELECT version FROM panel_schema WHERE component = 'request-evidence'").get())
      .toEqual({ version: 2 });
  } finally { file.close(); }
});

it('040/AC-009.2 freezes membership while DNS verification finalises classification', async () => {
  const file = new Database(':memory:');
  const gate: { finish?: (names: string[]) => void } = {};
  const requests = new Requests(file, {
    hosts: ['example.test'],
    country: async () => null,
    names: () => new Promise<string[]>((resolve) => { gate.finish = resolve; }),
    close: async () => true,
    closedHours: [1, 24, 168],
    own: [],
  });
  const now = Date.now();
  const rows: Asked[] = ['/.env', '/.git/config'].map((value) => ({
    at: now,
    address: '203.0.113.7',
    host: 'example.test',
    method: 'GET',
    path: value,
    status: 404,
    bytes: 1,
    ms: 1,
    serviceMs: null,
    agent: 'Googlebot/2.1',
    from: '',
    odd: false,
    code: '',
  }));
  try {
    const pending = requests.take(rows, { name: 'live', inode: 1, offset: 1 });
    await Bun.sleep(1);
    const query = {
      host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
    };
    const initial = requests.find(query);
    expect(initial.rows.map(({ kind }) => kind)).toEqual([null, null]);
    const resolve = gate.finish;
    if (!resolve) throw new Error('DNS verification must be pending.');
    resolve([]);
    await pending;
    expect(requests.find({ ...query, snapshot: initial.snapshot }).rows.map(({ kind }) => kind))
      .toEqual([null, null]);
    expect(requests.find(query).rows.map(({ kind }) => kind)).toEqual(['attack', 'attack']);
  } finally { file.close(); }
});
