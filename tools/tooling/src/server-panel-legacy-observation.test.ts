import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ProblemFamilyResolver from '../../../infra/server/panel/problem-family.ts';
import type { Problem, ProblemSample } from '../../../infra/server/panel/problems.ts';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';

const start = 1_800_000_000_000;
const minute = 60_000;
const problem = (key: string, extra: Partial<Problem> = {}): Problem => ({
  key,
  text: 'nginx is mentioned in this human wording',
  fix: 'Investigate',
  screen: 'servidor',
  issue: {
    title: key, evidence: [], where: 'server', check: 'Measure again',
  },
  ...extra,
});
const tracker: Tracker = {
  open: async () => { throw new Error('A checking legacy ticket is already open'); },
  states: async () => [],
  comment: async () => {},
  reopen: async () => {},
};

describe('040/FR-017 deterministic legacy observation compatibility', () => {
  it('resolves stable keys and unambiguous structured targets without reading human text', () => {
    expect(ProblemFamilyResolver.read(problem('down:nginx'))).toBe('service:nginx');
    expect(ProblemFamilyResolver.read(problem('query:-123'))).toBe('queries');
    expect(ProblemFamilyResolver.read(problem('failed:api.example.test/v1/health'))).toBe('requests');
    expect(ProblemFamilyResolver.read(problem('old-identifier', {
      target: { screen: 'postgresql', kind: 'backup' },
    }))).toBe('backup');
    expect(ProblemFamilyResolver.read(problem('unrecognized'))).toBeUndefined();
    expect(ProblemFamilyResolver.read(problem('down:unrecognized'))).toBeUndefined();
    expect(ProblemFamilyResolver.read(problem('rest:2026-12-28', {
      target: { screen: 'servidor', kind: 'service', service: 'nginx' },
    }))).toBeUndefined();
    expect(ProblemFamilyResolver.read(problem('query:123', {
      target: { screen: 'servidor', kind: 'service', service: 'nginx' },
    }))).toBeUndefined();
  });

  it('upgrades a healthy legacy checking ticket and persists its family before ten fresh minutes', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'panel-legacy-family-'));
    const filename = path.join(directory, 'panel.db');
    let file = new Database(filename);
    try {
      let tickets = new Tickets(file, tracker, async () => {});
      tickets.see([problem('down:nginx')], start);
      file.run("UPDATE ticket SET state='checking', issue='legacy-id', completedAt=?", [start]);
      // The deployed v1 database has observations but never registered families for older bodies.
      file.run("UPDATE panel_schema SET version=1 WHERE component='ticket-observation'");
      file.close();
      file = new Database(filename);
      tickets = new Tickets(file, tracker, async () => {});
      const stored = file.query<{ body: string }, []>('SELECT body FROM ticket').get()!;
      expect((JSON.parse(stored.body) as Problem).family).toBe('service:nginx');
      let now = start;
      for (; now <= start + 9 * minute; now += 10_000) {
        tickets.observe({ at: now, problems: [], observed: ['service:nginx'] });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('checking');
      for (; now <= start + 11 * minute; now += 10_000) {
        tickets.observe({ at: now, problems: [], observed: ['service:nginx'] });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now)[0]?.state).toBe('solved');
    } finally { file.close(); rmSync(directory, { recursive: true }); }
  });

  it('keeps unknown causes and legacy aggregates without a complete ledger unavailable', async () => {
    const file = new Database(':memory:');
    try {
      const tickets = new Tickets(file, tracker, async () => {});
      tickets.see([problem('rest:2026-12-28'), problem('unrecognized')], start);
      file.run("UPDATE ticket SET state='checking', issue='legacy-id', completedAt=?", [start]);
      let now = start;
      for (; now <= start + 11 * minute; now += 10_000) {
        tickets.observe({ at: now, problems: [], observed: ['disk', 'service:nginx', 'jobs'] });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now).every(({ state }) => state === 'checking')).toBe(true);
      expect(tickets.view(now).find(({ key }) => key.startsWith('rest:'))?.note)
        .toContain('lista completa de causas');
    } finally { file.close(); }
  });

  it('keeps a typed legacy alias present when its canonical service cause still fails', async () => {
    const file = new Database(':memory:');
    try {
      const tickets = new Tickets(file, tracker, async () => {});
      tickets.see([problem('legacy-service-id', {
        target: { screen: 'servidor', kind: 'service', service: 'nginx' },
      })], start);
      file.run("UPDATE ticket SET state='checking', issue='legacy-id', completedAt=?", [start]);
      let now = start;
      for (; now <= start + 11 * minute; now += 10_000) {
        tickets.observe({
          at: now,
          problems: [problem('down:nginx', { family: 'service:nginx' })],
          observed: ['service:nginx'],
        });
      }
      await tickets.follow(now, start + 1);
      expect(tickets.view(now).find(({ key }) => key === 'legacy-service-id')).toMatchObject({
        state: 'open', present: true,
      });
      expect(file.query<{ count: number }, []>('SELECT COUNT(*) AS count FROM ticket').get()?.count)
        .toBe(1);
    } finally { file.close(); }
  });

  it('uses the complete member ledger for a new aggregate spanning two rule families', async () => {
    const file = new Database(':memory:');
    let completed = false;
    const grouped: Tracker = {
      open: async ({ id }) => ({ id, identifier: 'XNU-group', url: `https://linear.example/${id}` }),
      states: async (ids) => ids.map((id) => ({ id, type: completed ? 'completed' : 'unstarted', at: null })),
      comment: async () => {},
      reopen: async () => {},
    };
    try {
      const tickets = new Tickets(file, grouped, async () => {});
      const jobs = Array.from({ length: 10 }, (_, index) => problem(`job:first-${index}`, { family: 'jobs' }));
      const rest = [problem('disk', { family: 'disk' }), problem('down:mail', { family: 'service:mail' })];
      tickets.observe({ at: start, problems: jobs, observed: ['jobs'] });
      let now = start + 10_000;
      for (; now <= start + 6 * minute; now += 10_000) {
        tickets.observe({ at: now, problems: [...jobs, ...rest], observed: ['jobs', 'disk', 'service:mail'] });
      }
      await tickets.follow(now, null);
      const row = file.query<{ key: string; body: string }, []>("SELECT key,body FROM ticket WHERE key LIKE 'rest:%'").get()!;
      const members = (JSON.parse(row.body) as Problem).aggregate?.members ?? [];
      expect([...members].sort()).toEqual(['disk', 'down:mail']);
      completed = true;
      await tickets.follow(now, null);
      const missing = now;
      for (; now <= missing + 11 * minute; now += 10_000) {
        tickets.observe({ at: now, problems: [], observed: ['jobs', 'disk'] });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now).find(({ key }) => key === row.key)).toMatchObject({
        state: 'checking', observation: { state: 'unavailable' },
      });
      const resumed = now;
      for (; now <= resumed + 11 * minute; now += 10_000) {
        const sample: ProblemSample = { at: now, problems: [], observed: ['jobs', 'disk', 'service:mail'] };
        tickets.observe(sample);
      }
      await tickets.follow(now, null);
      expect(tickets.view(now).find(({ key }) => key === row.key)?.state).toBe('solved');
      const added = now;
      for (; now <= added + 6 * minute; now += 10_000) {
        tickets.observe({
          at: now,
          problems: [problem('query:999', { family: 'queries' })],
          observed: ['jobs', 'disk', 'service:mail', 'queries'],
        });
      }
      await tickets.follow(now, null);
      expect(tickets.view(now).find(({ key }) => key === row.key)).toMatchObject({
        state: 'checking', observation: { state: 'unavailable' },
      });
      const extended = file.query<{ body: string }, [string]>(
        'SELECT body FROM ticket WHERE key=?',
      ).get(row.key)!;
      expect((JSON.parse(extended.body) as Problem).aggregate?.members).toContain('query:999');
    } finally { file.close(); }
  });
});
