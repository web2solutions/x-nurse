import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import {
  appendFileSync, mkdtempSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Agent, { type AgentPorts } from '../../../infra/server/panel/agent.ts';
import Cpus from '../../../infra/server/panel/cpus.ts';
import Faults from '../../../infra/server/panel/faults.ts';
import Guard, { closedHours } from '../../../infra/server/panel/guard.ts';
import History from '../../../infra/server/panel/history.ts';
import Load from '../../../infra/server/panel/load.ts';
import Logs from '../../../infra/server/panel/logs.ts';
import { siteNames } from '../../../infra/server/panel/nginx-settings.ts';
import Outside from '../../../infra/server/panel/outside.ts';
import Requests from '../../../infra/server/panel/requests.ts';
import TailFile from '../../../infra/server/panel/tail-file.ts';
import Tickets from '../../../infra/server/panel/tickets.ts';

const forbidden = async (): Promise<never> => {
  throw new Error('This ingestion regression must not perform network or privileged operations.');
};

/** Every service is real and lazy; an unexpected external operation fails the test. */
const world = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'agent-listen-'));
  const file = new Database(path.join(directory, 'panel.db'), { strict: true });
  const history = new History(file);
  const guard = new Guard(forbidden);
  const requests = new Requests(file, {
    hosts: Object.values(siteNames),
    country: forbidden,
    names: forbidden,
    close: (network, seconds) => guard.close(network, seconds),
    closedHours,
    own: [],
  });
  const outside = new Outside({
    fetch: forbidden, linearKey: '', githubKey: '', now: Date.now,
  });
  const ports: AgentPorts = {
    history,
    requests,
    guard,
    cpus: new Cpus(file, history, {
      read: async () => ({ boot: 'test-boot', cpus: [] }),
    }),
    faults: new Faults(file),
    tickets: new Tickets(file, outside, forbidden),
    logs: new Logs(forbidden),
    outside: (name, body) => outside.answer(name, { ...body }),
    bootedAt: Date.now(),
    load: new Load({
      file: path.join(directory, 'load.log'),
      keys: () => [],
      now: Date.now,
      renew: forbidden,
      start: forbidden,
    }),
  };
  const filename = path.join(directory, 'requests.log');
  writeFileSync(filename, '');
  return {
    file,
    history,
    requests,
    filename,
    agent: new Agent(ports),
    tail: new TailFile(filename, 5_000_000, undefined, true),
    close: () => { file.close(); rmSync(directory, { recursive: true, force: true }); },
  };
};

const line = (id: number, at: number, change: { status?: number; path?: string } = {}) => `${JSON.stringify({
  v: 2,
  requestId: id.toString(16).padStart(32, '0'),
  at: String(at / 1000),
  address: '203.0.113.7',
  host: siteNames.site,
  method: 'GET',
  path: '/',
  status: 200,
  bytes: 1,
  seconds: '0.01',
  agent: 'Mozilla/5.0',
  ...change,
})}\n`;

it('040/AC-019.2 keeps startup recovery out of current request metrics and resumes live measurement', async () => {
  const state = world();
  const now = Date.now();
  const keys = ['asked.all', 'asked.errors', 'asked.failed', 'site.rate', 'site.ms'];
  try {
    writeFileSync(state.filename, line(1, now - 30_000));
    await state.agent.listen(state.tail, 'requests');
    state.history.flush();
    const recovered = state.history.read(keys, now - 60_000, Date.now() + 60_000);
    keys.forEach((key) => expect(recovered.lines[key]).toEqual([]));
    expect(state.requests.origin('203.0.113.7')?.requests).toBe(1);

    appendFileSync(state.filename, line(2, Date.now()));
    await state.agent.listen(state.tail, 'requests');
    state.history.flush();
    const live = state.history.read(keys, now - 60_000, Date.now() + 60_000);
    expect(live.lines['asked.all']?.[0]?.[1]).toBeGreaterThan(0);
    expect(live.lines['site.rate']?.[0]?.[1]).toBeGreaterThan(0);
    expect(live.lines['site.ms']?.[0]?.[1]).toBe(10);
    expect(state.requests.origin('203.0.113.7')?.requests).toBe(2);
  } finally { state.close(); }
});

it('040/AC-019.2 retries an aborted live batch once without restarting or retaining failed detector signals', async () => {
  const state = world();
  const now = Date.now();
  try {
    // Complete the empty startup first: these new lines are live, not a historical exemption.
    await state.agent.listen(state.tail, 'requests');
    const rows = Array.from({ length: 10 }, (_, index) => line(index, now, {
      path: '/v1/auth/login', status: 401,
    })).join('');
    appendFileSync(state.filename, rows);
    state.file.exec("CREATE TRIGGER fail_ingestion BEFORE INSERT ON place BEGIN SELECT RAISE(ABORT, 'storage failed'); END");
    await expect(state.agent.listen(state.tail, 'requests')).rejects.toThrow('storage failed');
    expect(state.file.query('SELECT count(*) AS n FROM request').get()).toEqual({ n: 0 });
    state.file.exec('DROP TRIGGER fail_ingestion');

    await state.agent.listen(state.tail, 'requests');
    expect(state.requests.origin('203.0.113.7')).toMatchObject({ requests: 10, kind: 'person' });
    expect(state.requests.place('requests')?.offset).toBe(statSync(state.filename).size);
    await state.agent.listen(state.tail, 'requests');
    expect(state.file.query('SELECT count(*) AS n, count(DISTINCT requestId) AS ids FROM request').get())
      .toEqual({ n: 10, ids: 10 });
  } finally { state.close(); }
});
