import { Database } from 'bun:sqlite';
import { expect, it, spyOn } from 'bun:test';
import ActionJournal from '../../../infra/server/panel/action-journal.ts';
import Agent, { type AgentPorts } from '../../../infra/server/panel/agent.ts';
import Cpus from '../../../infra/server/panel/cpus.ts';
import Faults from '../../../infra/server/panel/faults.ts';
import Guard, { closedHours } from '../../../infra/server/panel/guard.ts';
import History from '../../../infra/server/panel/history.ts';
import Load from '../../../infra/server/panel/load.ts';
import Logs from '../../../infra/server/panel/logs.ts';
import Requests from '../../../infra/server/panel/requests.ts';
import SiteNotice, { type Words } from '../../../infra/server/panel/site-notice.ts';
import Tickets from '../../../infra/server/panel/tickets.ts';
import type { TopicSource } from '../../../infra/server/panel/topics.ts';

const start = 1_800_000_000_000;
const minute = 60_000;
const forbidden = async (): Promise<never> => {
  throw new Error('This notice regression must not perform external or privileged operations.');
};

/** Real Agent, notice persistence and lazy services; only collector readings and mail are ports. */
const world = () => {
  const file = new Database(':memory:', { strict: true });
  const sent: Words[] = [];
  const history = new History(file);
  const guard = new Guard(forbidden);
  const notice = new SiteNotice(file, async (words) => { sent.push(words); });
  const ports: AgentPorts = {
    history,
    guard,
    notice,
    requests: new Requests(file, {
      hosts: [], country: forbidden, names: forbidden, close: forbidden, closedHours, own: [],
    }),
    // The table of the origins is the one of the requests, so the record comes after them.
    journal: new ActionJournal(file),
    cpus: new Cpus(file, history, { read: forbidden }),
    faults: new Faults(file),
    tickets: new Tickets(file, {
      open: forbidden, states: async () => [], comment: forbidden, reopen: forbidden,
    }, forbidden),
    logs: new Logs(forbidden),
    outside: forbidden,
    bootedAt: start,
    load: new Load({
      file: '/tmp/panel-notice-regression-unused.log',
      keys: () => [],
      now: Date.now,
      renew: forbidden,
      start: forbidden,
    }),
  };
  const agent = new Agent(ports);
  let now = start;
  let site = { up: false, from: start };
  let states: Record<'uptime' | 'units', TopicSource['state']> = {
    uptime: 'current', units: 'current',
  };
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const values = spyOn(agent.topics, 'value').mockImplementation((name) => {
    if (name === 'uptime') return { site };
    return name === 'units' ? [{ key: 'site', state: site.up ? 'active' : 'inactive' }] : undefined;
  });
  const sources = spyOn(agent.topics, 'sources').mockImplementation(() => (
    Object.fromEntries(Object.entries(states).map(([name, state]) => [name, {
      version: 1,
      state,
      lastValidAt: state === 'current' ? now : start,
      attemptedAt: now,
      everyMs: 10_000,
      error: state === 'current' ? null : 'unavailable',
    }]))));
  return {
    file,
    sent,
    agent,
    at: (at: number) => { now = at; },
    site: (up: boolean, from: number) => { site = { up, from }; },
    sources: (uptime: TopicSource['state'], units: TopicSource['state']) => {
      states = { uptime, units };
    },
    close: () => {
      sources.mockRestore(); values.mockRestore(); clock.mockRestore(); file.close();
    },
  };
};

it('040/FR-016 FR-017 keeps failed collectors beyond five minutes from sending a stale outage', async () => {
  const state = world();
  try {
    await state.agent.warn();
    state.at(start + 6 * minute);
    state.sources('stale', 'current');
    await state.agent.warn();
    state.sources('current', 'unavailable');
    await state.agent.warn();
    expect(state.sent).toHaveLength(0);
    expect(state.file.query('SELECT * FROM notice').all()).toEqual([]);
    // History.state starts a new known interval after an unobserved collection gap.
    const resumedAt = start + 7 * minute;
    state.at(resumedAt);
    state.site(false, resumedAt);
    state.sources('current', 'current');
    await state.agent.warn();
    expect(state.sent).toHaveLength(0);
    state.at(resumedAt + 5 * minute);
    await state.agent.warn();
    expect(state.sent.map(({ subject }) => subject)).toEqual(['O site público está fora do ar']);
    expect(state.file.query('SELECT since,state FROM notice').get())
      .toEqual({ since: resumedAt, state: 'down' });
  } finally { state.close(); }
});

it('040/FR-016 FR-017 preserves the outage record until a fresh healthy reading confirms recovery', async () => {
  const state = world();
  try {
    state.at(start + 5 * minute);
    await state.agent.warn();
    expect(state.sent).toHaveLength(1);
    const recoveredAt = start + 6 * minute;
    state.at(recoveredAt);
    state.site(true, recoveredAt);
    state.sources('stale', 'current');
    await state.agent.warn();
    state.sources('current', 'stale');
    await state.agent.warn();
    expect(state.sent).toHaveLength(1);
    expect(state.file.query('SELECT since,state FROM notice').get())
      .toEqual({ since: start, state: 'down' });
    state.sources('current', 'current');
    await state.agent.warn();
    await state.agent.warn();
    expect(state.sent.map(({ subject }) => subject))
      .toEqual(['O site público está fora do ar', 'O site público voltou']);
    expect(state.file.query('SELECT since,state FROM notice').get())
      .toEqual({ since: start, state: 'back' });
  } finally { state.close(); }
});
