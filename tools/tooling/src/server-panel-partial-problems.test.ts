import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { observeProblems, type ProblemSample } from '../../../infra/server/panel/problems.ts';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';
import type { HostView } from '../../../infra/server/panel/metrics.ts';
import type { UnitView } from '../../../infra/server/panel/services.ts';

const start = 1_800_000_000_000;
const minute = 60_000;
const host: HostView = {
  cpuPercent: null,
  perCore: [],
  load: [],
  bootedAt: start - minute,
  memory: {
    usedBytes: 10, totalBytes: 100, processBytes: 1, cacheBytes: 0,
  },
  disks: [{ path: '/', totalBytes: 100, usedBytes: 99 }],
  network: null,
};
const mail: UnitView = {
  key: 'mail',
  unit: 'postfix@-.service',
  state: 'failed',
  since: null,
  restarts: 1,
  pid: 0,
  memoryBytes: null,
  cacheBytes: null,
  cpuPercent: null,
};
const ports = { units: [mail], since: () => 0 };

describe('040/FR-017 independently observed problem families', () => {
  it('detects disk and mail when pages and release were never read', () => {
    const sample = observeProblems({ at: start, host }, ports);
    expect(sample.problems.map(({ key }) => key).sort()).toEqual(['disk', 'down:mail']);
    expect(sample.observed).toContain('disk');
    expect(sample.observed).toContain('service:mail');
    expect(sample.observed).not.toContain('pages');
    expect(sample.observed).not.toContain('service:api');
    expect(sample.problems.every(({ family }) => family !== undefined)).toBe(true);
    const unknown = observeProblems({ at: start, database: null, pages: null }, {
      units: undefined, since: () => 0,
    });
    expect(unknown.observed).not.toContain('queries');
    expect(unknown.observed).not.toContain('pages');
    expect(unknown.problems).toHaveLength(0);
  });

  it('pauses verification through missing readings and SQLite restart, then measures ten fresh minutes', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'panel-partial-tickets-'));
    let file = new Database(path.join(directory, 'tickets.db'));
    let completed = false;
    const comments: string[] = [];
    const tracker: Tracker = {
      open: async ({ id }) => ({ id, identifier: 'XNU-test', url: `https://linear.example/${id}` }),
      states: async (ids) => ids.map((id) => ({ id, type: completed ? 'completed' : 'unstarted', at: null })),
      comment: async (_id, text) => { comments.push(text); },
      reopen: async () => { throw new Error('Unknown evidence must not reopen a ticket'); },
    };
    try {
      let tickets = new Tickets(file, tracker, async () => {});
      const bad = (at: number) => observeProblems({ at, host }, { since: () => 0 });
      let now = start;
      for (; now <= start + 6 * minute; now += 10_000) tickets.observe(bad(now));
      await tickets.follow(now, null);
      completed = true;
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('checking');
      const missingUntil = now + 11 * minute;
      for (; now <= missingUntil; now += 10_000) {
        tickets.observe({ at: now, problems: [], observed: ['jobs'] });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]).toMatchObject({
        state: 'checking',
        present: true,
        observation: { state: 'unavailable' },
      });
      expect(comments).toHaveLength(0);
      file.close();
      file = new Database(path.join(directory, 'tickets.db'));
      tickets = new Tickets(file, tracker, async () => {});
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('checking');
      const healthy = (at: number): ProblemSample => ({ at, problems: [], observed: ['disk'] });
      const resumed = now;
      for (; now <= resumed + 9 * minute; now += 10_000) tickets.observe(healthy(now));
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('checking');
      for (; now <= resumed + 11 * minute; now += 10_000) tickets.observe(healthy(now));
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('solved');
      expect(comments).toHaveLength(1);
    } finally { file.close(); rmSync(directory, { recursive: true }); }
  });

  it('does not count collection outages as repeated disappearances or five observed minutes', async () => {
    const file = new Database(':memory:');
    const tracker: Tracker = {
      open: async () => { throw new Error('Unobserved time cannot escalate the problem'); },
      states: async () => [],
      comment: async () => {},
      reopen: async () => {},
    };
    try {
      const tickets = new Tickets(file, tracker, async () => {});
      const bad = (at: number) => observeProblems({ at, host }, { since: () => 0 });
      tickets.observe(bad(start));
      for (let turn = 1; turn <= 3; turn += 1) {
        const at = start + turn * 6 * minute;
        tickets.observe({ at: at - minute, problems: [], observed: [] });
        tickets.observe(bad(at));
      }
      const now = start + 18 * minute;
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]).toMatchObject({ state: 'seen', firstAt: start });
    } finally { file.close(); }
  });

  it('continues opening a freshly observed mail problem while disk collection is unavailable', async () => {
    const file = new Database(':memory:');
    const opened: string[] = [];
    const tracker: Tracker = {
      open: async ({ id, title }) => {
        opened.push(title);
        return { id, identifier: 'XNU-test', url: `https://linear.example/${id}` };
      },
      states: async (ids) => ids.map((id) => ({ id, type: 'unstarted', at: null })),
      comment: async () => {},
      reopen: async () => {},
    };
    try {
      const tickets = new Tickets(file, tracker, async () => {});
      tickets.observe(observeProblems({ at: start, host }, { since: () => 0 }));
      let now = start + 10_000;
      for (; now <= start + 6 * minute; now += 10_000) {
        tickets.observe(observeProblems({ at: now }, ports));
      }
      await tickets.follow(now, null);
      expect(opened).toEqual(['The service postfix@-.service is not running']);
      expect(tickets.view(now).find(({ key }) => key === 'disk')).toMatchObject({
        state: 'seen', observation: { state: 'unavailable' },
      });
      expect(tickets.view(now).find(({ key }) => key === 'down:mail')?.state).toBe('open');
    } finally { file.close(); }
  });
});
