import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import ActionJournal from '../../../infra/server/panel/action-journal.ts';
import { askOf } from '../../../infra/server/panel/asks.ts';
import EvidenceLocation, { type EvidenceTarget } from '../../../infra/server/panel/evidence.ts';
import { networkAsked } from '../../../infra/server/panel/guard-address.ts';
import History from '../../../infra/server/panel/history.ts';
import { jobsCommand, readJobs, readTimers } from '../../../infra/server/panel/job-timers.ts';
import Logs from '../../../infra/server/panel/logs.ts';

const minute = 60_000;
const day = 86_400_000;
const at = 1_800_000_000_000 - (1_800_000_000_000 % day);

describe('the record of the actions (040/FR-027)', () => {
  const journalOf = () => {
    const file = new Database(':memory:', { strict: true });
    file.exec('CREATE TABLE origin_event (id INTEGER PRIMARY KEY, at INTEGER, network TEXT, action TEXT, reasons TEXT)');
    const history = new History(file);
    return { file, history, journal: new ActionJournal(file) };
  };

  it('keeps the values, the result, and the network of who asked', () => {
    const { journal } = journalOf();
    journal.record('origin-close', { networks: ['203.0.113.7', '203.0.113.8'], hours: 24 }, { ok: true, message: '' }, '2001:db8::7', at);
    journal.record('stop-api', undefined, { ok: false, message: 'Outra ação está em curso.' }, null, at + 1);
    expect(journal.events([])).toEqual([
      expect.objectContaining({
        what: 'stop-api', ok: false, detail: 'Outra ação está em curso.', by: null,
      }),
      expect.objectContaining({
        what: 'origin-close', ok: true, detail: 'networks: 203.0.113.7, 203.0.113.8 · hours: 24', by: '2001:db8:0:0::/64',
      }),
    ]);
  });

  it('puts versions, outages, blocks, and copies in the same line of time, and forgets after 90 days', () => {
    const { file, history, journal } = journalOf();
    history.mark(at, 'release', 'abc');
    history.mark(at + 3, 'incident', 'site');
    file.query('INSERT INTO origin_event (at, network, action, reasons) VALUES (?, ?, ?, ?)').run(at + 2, '203.0.113.7', 'closed', '["muitos pedidos"]');
    journal.record('backup', null, { ok: true, message: '' }, null, at + 1);
    expect(journal.events([{ at: at + 4 }]).map(({ kind, ok }) => [kind, ok])).toEqual([
      ['backup', true], ['incident', false], ['closed', true], ['action', true], ['release', true],
    ]);
    journal.prune(at + 90 * day);
    expect(journal.events([]).some(({ kind }) => kind === 'action')).toBe(true);
    journal.prune(at + 91 * day);
    expect(journal.events([]).some(({ kind }) => kind === 'action')).toBe(false);
  });
});

describe('the scheduled jobs (040/FR-025)', () => {
  it('joins the next time of the timer with the last run of its unit', () => {
    const timers = readTimers(JSON.stringify([
      { unit: 'xnurse-job@reminders.timer', activates: 'xnurse-job@reminders.service', next: at * 1000 },
      { unit: 'xnurse-backup.timer', activates: 'xnurse-backup.service', next: 0 },
      { unit: 4 },
    ]));
    const text = [
      `Id=xnurse-job@reminders.service\nActiveState=inactive\nResult=exit-code\nExecMainStartTimestamp=@${at / 1000}\nExecMainExitTimestamp=@${at / 1000 + 3}`,
      'Id=xnurse-backup.service\nActiveState=activating\nResult=success\nExecMainStartTimestamp=\nExecMainExitTimestamp=',
    ].join('\n\n');
    expect(readJobs(timers, text)).toEqual([
      {
        key: 'backup', active: false, nextAt: null, startedAt: null, endedAt: null, running: true, result: null,
      },
      {
        key: 'reminders', active: true, nextAt: at, startedAt: at, endedAt: at + 3000, running: false, result: 'exit-code',
      },
    ]);
    expect(jobsCommand(['a.service']).at(-1)).toBe('a.service');
  });

  it('reads nothing as no jobs, and never as a job that worked', () => {
    expect(readTimers('')).toEqual([]);
    expect(readTimers('{}')).toEqual([]);
    const [job] = readJobs([{ unit: 'xnurse-update.timer', activates: 'xnurse-update.service', next: at }], '');
    expect(job).toMatchObject({
      key: 'update', startedAt: null, result: null, running: false,
    });
  });
});

it('040/FR-025 compares a series with the same length of time before it', () => {
  const file = new Database(':memory:', { strict: true });
  const history = new History(file);
  const put = file.query('INSERT INTO minute (key, at, average, most) VALUES (?, ?, ?, ?)');
  Array.from({ length: 120 }, (_, index) => put.run('cpu', at + index * minute, index < 60 ? 10 : 30, 50));
  const { cpu, none } = history.sparks(['cpu', 'none'], at + 60 * minute, at + 120 * minute);
  expect([cpu!.before, cpu!.now]).toEqual([10, 30]);
  expect(cpu!.points.length).toBeLessThanOrEqual(40);
  expect(cpu!.points[0]).toEqual([at + 60 * minute, 30]);
  expect(none).toEqual({ points: [], now: null, before: null });
});

it('040/FR-025 counts the lines of a log by moment and level, and says when it did not read all', async () => {
  const entry = (after: number, priority: string) => JSON.stringify({
    __REALTIME_TIMESTAMP: String((at + after) * 1000), PRIORITY: priority, MESSAGE: 'x', __CURSOR: `c${after}`,
  });
  let text = [entry(1000, '3'), entry(1500, '6'), entry(59_000, '4')].join('\n');
  const logs = new Logs(async () => ({ code: 0, text, last: '' }));
  const shape = await logs.shape('site', at, at + minute);
  const sum = (key: 'error' | 'warning' | 'info') => shape.bars.reduce((all, bar) => all + bar[key], 0);
  expect([sum('error'), sum('warning'), sum('info'), shape.cut]).toEqual([1, 1, 1, false]);
  expect(shape.bars[0]!.at).toBe(at);
  text = Array.from({ length: 20_000 }, () => entry(1000, '6')).join('\n');
  expect((await logs.shape('site', at, at + minute)).cut).toBe(true);
});

it('040/FR-028 turns what the owner writes into the network that the firewall takes', () => {
  ([
    [' 203.0.113.7 ', '203.0.113.7'],
    ['2001:db8::7', '2001:db8:0:0::/64'],
    ['2001:db8:0:0:1::/64', '2001:db8:0:0::/64'],
    ['203.0.113.256', null], ['203.0.113.07', null], ['203.0.113.0/24', null], ['203.0.113.7/64/1', null],
    ['', null], ['; drop table', null], ['::::', null],
  ] as const).forEach(([written, network]) => {
    expect([written, networkAsked(written)]).toEqual([written, network]);
  });
});

it('040/FR-029 refuses every question that is out of its limits', () => {
  const period = { from: at, to: at + day };
  expect(askOf({ kind: 'sparks', keys: ['cpu'], ...period })).toEqual({ kind: 'sparks', keys: ['cpu'], ...period });
  expect(askOf({ kind: 'flows', ...period })).toEqual({ kind: 'flows', ...period });
  expect(askOf({ kind: 'log-shape', source: 'api', ...period })).toEqual({ kind: 'log-shape', source: 'api', ...period });
  expect(askOf({ kind: 'commits', from: 'abcdef1', to: 'a'.repeat(40) })).not.toBeNull();
  [
    { kind: 'sparks', keys: [], ...period },
    { kind: 'sparks', keys: Array.from({ length: 25 }, () => 'cpu'), ...period },
    { kind: 'sparks', keys: ['a b'], ...period },
    {
      kind: 'sparks', keys: ['cpu'], from: at, to: at,
    },
    { kind: 'points', from: at, to: at + 4000 * day },
    { kind: 'log-shape', source: '/etc/passwd', ...period },
    {
      kind: 'log-shape', source: 'api', from: at, to: at + day + 1,
    },
    { kind: 'commits', from: 'main', to: 'a'.repeat(40) },
    {
      kind: 'origins', origin: 'everyone', text: '', before: null,
    },
    {
      kind: 'log', source: 'api', find: '', level: 'all', before: null, around: null, job: '../x',
    },
  ].forEach((asked) => expect(askOf(asked)).toBeNull());
});

it('040/FR-026 gives every evidence a screen and a tab, and reads it back the same', () => {
  const targets: readonly (readonly [EvidenceTarget, string | null])[] = [
    [{ screen: 'firewall', kind: 'firewall' }, 'bloqueados'],
    [{ screen: 'firewall', kind: 'origin-list', list: 'attacks' }, 'suspeitos'],
    [{ screen: 'servidor', kind: 'job', job: 'reminders' }, 'tarefas'],
    [{ screen: 'servidor', kind: 'service', service: 'api' }, 'servicos'],
    [{ screen: 'servidor', kind: 'host', measure: 'disk' }, 'resumo'],
    [{ screen: 'nginx', kind: 'host', host: 'x-coach.app' }, 'enderecos'],
    [{ screen: 'postgresql', kind: 'backup' }, 'copias'],
    [{ screen: 'postgresql', kind: 'query', id: '-12' }, 'consultas'],
    [{
      screen: 'logs', kind: 'log', source: 'api', find: 'x', at, line: 'c1',
    }, 'linhas'],
    [{ screen: 'carga', kind: 'ci-run', id: '7' }, 'ci'],
    [{ screen: 'acessos', kind: 'request', id: 9 }, 'pedidos'],
  ];
  targets.forEach(([target, tab]) => {
    const href = EvidenceLocation.href(target);
    expect(new URLSearchParams(href.split('?')[1]).get('aba')).toBe(tab);
    expect(EvidenceLocation.fromHash(href)).toEqual(target);
  });
  // The former place of the firewall still opens it.
  expect(EvidenceLocation.fromHash('#acessos?evidencia=firewall')).toEqual({ screen: 'firewall', kind: 'firewall' });
});
