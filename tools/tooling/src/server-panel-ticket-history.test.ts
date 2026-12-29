import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';
import type { Problem } from '../../../infra/server/panel/problems.ts';

const tracker: Tracker = {
  open: async () => { throw new Error('History must not contact Linear'); },
  states: async () => { throw new Error('History must not contact Linear'); },
  comment: async () => { throw new Error('History must not contact Linear'); },
  reopen: async () => { throw new Error('History must not contact Linear'); },
};
const problem = (key: string): Problem => ({
  key,
  text: key,
  fix: 'Investigate',
  screen: 'logs',
  target: { screen: 'logs', kind: 'trace', code: 'request-code' },
  issue: {
    title: key, evidence: [], where: 'logs', check: 'Read the real record',
  },
});

describe('040/T-019 retained ticket history', () => {
  it('pages every retained record beyond100, including equal timestamps and legacy context', () => {
    const file = new Database(':memory:');
    try {
      const tickets = new Tickets(file, tracker, async () => {});
      tickets.see(Array.from({ length: 211 }, (_, index) => problem(`cause-${index}`)), 1000);
      file.run("UPDATE ticket SET state = 'solved', completedAt = 1100");
      const legacy = problem('legacy');
      delete legacy.target;
      tickets.see([legacy], 1200);
      expect(tickets.view(1201)).toHaveLength(212);
      const seen = new Set<string>();
      let before: string | null = null;
      let more = true;
      while (more) {
        const page = tickets.history(0, 2000, before);
        expect(page.total).toBe(212);
        page.rows.forEach((row) => {
          expect(seen.has(row.key)).toBe(false);
          seen.add(row.key);
        });
        before = page.next;
        more = page.more;
      }
      expect(seen.size).toBe(212);
      const newest = tickets.history(1100, 2000, null);
      expect(newest.rows).toHaveLength(1);
      expect(newest.rows[0]?.target).toBeNull();
      expect(newest.coverage.transitions).toBe(false);
      expect(newest.coverage.from).toBe(1000);
      expect(() => tickets.history(0, 2000, 'not-a-cursor')).toThrow();
      expect(() => tickets.history(2000, 1000, null)).toThrow();
    } finally { file.close(); }
  });
});
