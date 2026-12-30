import { Database } from 'bun:sqlite';
import { expect, it, spyOn } from 'bun:test';
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ActionJournal from '../../../infra/server/panel/action-journal.ts';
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
import SiteNotice from '../../../infra/server/panel/site-notice.ts';
import TailFile from '../../../infra/server/panel/tail-file.ts';
import Tickets from '../../../infra/server/panel/tickets.ts';

const forbidden = async (): Promise<never> => {
  throw new Error('This ingestion regression must not perform network or privileged operations.');
};

/** Every service is real and lazy; an unexpected external operation fails the test. */
const world = (runner: ConstructorParameters<typeof Guard>[0] = forbidden) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'agent-listen-'));
  const file = new Database(path.join(directory, 'panel.db'), { strict: true });
  const history = new History(file);
  const guard = new Guard(runner);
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
    journal: new ActionJournal(file),
    requests,
    guard,
    cpus: new Cpus(file, history, {
      read: async () => ({ boot: 'test-boot', cpus: [] }),
    }),
    faults: new Faults(file),
    tickets: new Tickets(file, outside, forbidden),
    notice: new SiteNotice(file, forbidden),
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
    journal: ports.journal,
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

it('040/AC-017.1 preserves the last rules and marks enforcement unavailable after a failed read', async () => {
  let unavailable = false;
  const state = world(async (command) => {
    if (command[0] === '/usr/sbin/nft' && command.includes('list')) {
      return {
        code: 0,
        text: command.includes('ruleset') ? JSON.stringify({
          nftables: [
            { table: { family: 'inet', name: 'f2b-table' } },
            {
              set: {
                family: 'inet',
                table: 'f2b-table',
                name: 'addr-set-sshd',
                type: 'ipv4_addr',
                elem: ['203.0.113.99'],
              },
            },
          ],
        }) : '',
      };
    }
    if (command[0] === '/usr/bin/fail2ban-client' && command[1] === 'banned') {
      return unavailable ? { code: 1, text: 'ERROR Failed to access socket path' }
        : { code: 0, text: "[{'sshd': ['203.0.113.99']}]" };
    }
    return forbidden();
  });
  try {
    await state.agent.listen(state.tail, 'requests');
    await state.agent.protect();
    const ask = { kind: 'origin', network: '203.0.113.99' } as const;
    const before = await state.agent.tell(ask);
    expect(before).toMatchObject({
      ok: true,
      value: {
        enforcement: [{ network: ask.network, by: 'sshd' }],
        enforcementStatus: { state: 'current' },
      },
    });
    unavailable = true;
    await state.agent.protect();
    expect(await state.agent.tell(ask)).toMatchObject({
      ok: true,
      value: {
        enforcement: [{ network: ask.network, by: 'sshd' }],
        enforcementStatus: { state: 'unavailable' },
      },
    });
    expect(await state.agent.tell({ kind: 'origin-list', mode: 'closed', before: null }))
      .toMatchObject({ ok: false });
    unavailable = false;
    await state.agent.protect();
    expect(await state.agent.tell(ask)).toMatchObject({
      ok: true,
      value: {
        enforcementStatus: { state: 'current' },
      },
    });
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

it('040/FR-025 counts in the drawing what arrived while the agent was away, each request once', async () => {
  const state = world();
  const now = Date.now();
  const total = () => Object.values(state.agent.passed()?.parts ?? {})
    .reduce((sum, { requests }) => sum + requests, 0);
  try {
    // One is older than the five minutes of the drawing.
    writeFileSync(
      state.filename,
      line(1, now - 400_000) + line(2, now - 30_000) + line(3, now - 20_000),
    );
    await state.agent.listen(state.tail, 'requests');
    expect(state.agent.passed()).toBeNull();
    appendFileSync(state.filename, line(4, now));
    await state.agent.listen(state.tail, 'requests');
    expect(total()).toBe(3);
    appendFileSync(state.filename, line(5, now));
    await state.agent.listen(state.tail, 'requests');
    await state.agent.listen(state.tail, 'requests');
    expect(total()).toBe(4);
  } finally { state.close(); }
});

it('040/FR-025 counts a reading once when older requests are recovered while it is saved', async () => {
  const state = world();
  const now = Date.now();
  const total = () => Object.values(state.agent.passed()?.parts ?? {})
    .reduce((sum, { requests }) => sum + requests, 0);
  const take = state.requests.take.bind(state.requests);
  const taking = spyOn(state.requests, 'take');
  try {
    writeFileSync(state.filename, line(1, now));
    await state.agent.listen(state.tail, 'requests');
    await state.agent.listen(state.tail, 'requests');
    expect(total()).toBe(1);
    // The recovery ends when the requests are saved and the reading still waits.
    taking.mockImplementationOnce(async (...given) => {
      await take(...given);
      state.agent.recount();
    });
    appendFileSync(state.filename, line(2, now));
    await state.agent.listen(state.tail, 'requests');
    expect(total()).toBe(2);
    await state.agent.listen(state.tail, 'requests');
    expect(total()).toBe(2);
  } finally {
    taking.mockRestore();
    state.close();
  }
});

it('040/FR-027 says which addresses of many changed, so that this part has an undo', async () => {
  const state = world(async () => ({ code: 0, text: '' }));
  const shut = spyOn(state.requests, 'shut').mockImplementation(async (network) => (
    network === '203.0.113.8' ? 'failed' : 'closed'));
  const close = (...networks: string[]) => state.agent.act('origin-close', { networks, hours: 24 });
  try {
    expect(await close('203.0.113.7', '203.0.113.8', '203.0.113.9')).toEqual({
      ok: false,
      message: 'Feito em 2 de 3. 203.0.113.8: O firewall não aceitou o endereço.',
      done: ['203.0.113.7', '203.0.113.9'],
    });
    expect(await close('203.0.113.8')).toEqual({
      ok: false, message: '203.0.113.8: O firewall não aceitou o endereço.',
    });
    expect(await close('203.0.113.7', '203.0.113.9')).toEqual({ ok: true, message: '' });
  } finally {
    shut.mockRestore();
    state.close();
  }
});

/** The table refuses each new record, as a full or damaged file does. */
const refuse = (file: Database) => file.exec(`CREATE TRIGGER refuse BEFORE INSERT ON action_event
  BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
const actionsOf = (journal: ActionJournal) => journal.events([])
  .filter(({ what }) => what === 'origin-close')
  .map(({ id, ...row }) => row);

it('040/FR-027 keeps a finished action that the record refused, over a restart, and stores it once', async () => {
  const state = world(async () => ({ code: 0, text: '' }));
  const beside = path.join(path.dirname(state.filename), 'action-waiting.json');
  const shut = spyOn(state.requests, 'shut').mockImplementation(async () => 'closed');
  try {
    refuse(state.file);
    const before = Date.now();
    expect(await state.agent.act('origin-close', { network: '203.0.113.7', hours: 24 }, '198.51.100.4'))
      .toEqual({ ok: true, message: '' });
    const [waiting] = actionsOf(state.journal);
    expect(waiting).toMatchObject({
      ok: true, by: '198.51.100.4', detail: 'network: 203.0.113.7 · hours: 24', waiting: true,
    });
    expect(waiting!.at).toBeGreaterThanOrEqual(before);
    expect(statSync(beside).mode.toString(8)).toBe('100600');

    // The agent starts again while the table still refuses.
    const again = new ActionJournal(state.file);
    expect(actionsOf(again)).toEqual([waiting!]);
    const kept = readFileSync(beside, 'utf8');

    state.file.exec('DROP TRIGGER refuse');
    again.recover();
    const stored = { ...waiting! };
    delete stored.waiting;
    expect(actionsOf(again)).toEqual([stored]);
    expect(existsSync(beside)).toBe(false);

    // It ended between the storing and the removal of the file: the action is not there twice.
    writeFileSync(beside, kept);
    expect(actionsOf(new ActionJournal(state.file))).toEqual([stored]);
    expect(shut).toHaveBeenCalledTimes(1);
  } finally {
    shut.mockRestore();
    state.close();
  }
});

it('040/FR-027 shows a refused action when the waiting file cannot be written either', () => {
  const state = world();
  const beside = path.join(path.dirname(state.filename), 'action-waiting.json');
  try {
    refuse(state.file);
    mkdirSync(`${beside}.new`);
    const at = Date.now();
    state.journal.record('origin-close', { network: '203.0.113.7' }, { ok: false, message: 'O firewall não aceitou o endereço.' }, null, at);
    state.journal.record('origin-close', { network: '203.0.113.8' }, { ok: true, message: '' }, null, at + 1);
    expect(existsSync(beside)).toBe(false);
    expect(actionsOf(state.journal)).toHaveLength(2);
    // Each later try is silent while nothing new waits, and it still writes the file when it can.
    const log = spyOn(process.stderr, 'write').mockImplementation(() => true);
    state.journal.recover();
    rmSync(`${beside}.new`, { recursive: true });
    state.journal.recover();
    const lines = log.mock.calls.length;
    log.mockRestore();
    expect(lines).toBe(0);
    expect(JSON.parse(readFileSync(beside, 'utf8'))).toHaveLength(2);
    state.file.exec('DROP TRIGGER refuse');
    state.journal.recover();
    expect(actionsOf(state.journal)).toEqual([
      {
        at: at + 1, kind: 'action', what: 'origin-close', detail: 'network: 203.0.113.8', ok: true, by: null,
      },
      {
        at, kind: 'action', what: 'origin-close', detail: 'O firewall não aceitou o endereço.', ok: false, by: null,
      },
    ]);
  } finally { state.close(); }
});

it('040/FR-027 keeps the whole records of a damaged file over a restart while nothing can store them', () => {
  const state = world();
  const beside = path.join(path.dirname(state.filename), 'action-waiting.json');
  try {
    refuse(state.file);
    mkdirSync(`${beside}.new`);
    writeFileSync(beside, JSON.stringify([null, {
      at: 5, action: 'origin-close', detail: 'network: 203.0.113.7', ok: 1, message: '', by: null,
    }]));
    expect(actionsOf(new ActionJournal(state.file))).toHaveLength(1);
    expect(actionsOf(new ActionJournal(state.file))).toHaveLength(1);
    state.file.exec('DROP TRIGGER refuse');
    expect(actionsOf(new ActionJournal(state.file))).toMatchObject([{ at: 5, ok: true }]);
    expect(existsSync(beside)).toBe(false);
  } finally { state.close(); }
});

it.each([
  ['half of a file', '[{"at":1', 0],
  ['null', 'null', 0],
  ['an object', '{"at":1}', 0],
  ['a whole record among others', JSON.stringify([null, { at: 1 }, {
    at: 5, action: 'origin-close', detail: 'network: 203.0.113.7', ok: 1, message: '', by: null, note: 'not a field of the record',
  }]), 1],
])('040/FR-027 keeps a damaged waiting file aside and records the next action: %s', (_name, text, whole) => {
  const state = world();
  const beside = path.join(path.dirname(state.filename), 'action-waiting.json');
  try {
    writeFileSync(beside, text);
    const journal = new ActionJournal(state.file);
    expect(actionsOf(journal)).toHaveLength(whole);
    expect(readFileSync(`${beside}.damaged`, 'utf8')).toBe(text);
    journal.record('origin-close', { network: '203.0.113.9' }, { ok: true, message: '' }, null, Date.now());
    expect(actionsOf(journal)).toHaveLength(whole + 1);
    expect(actionsOf(journal).every(({ waiting }) => !waiting)).toBe(true);
  } finally { state.close(); }
});
