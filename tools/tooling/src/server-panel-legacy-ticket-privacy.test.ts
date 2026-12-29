import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import LegacyTicketPrivacy from '../../../infra/server/panel/legacy-ticket-privacy.ts';
import { DelegationPath } from '../../../infra/server/panel/safe-text.ts';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';
import type { Problem } from '../../../infra/server/panel/problems.ts';
import ProblemFamilyResolver from '../../../infra/server/panel/problem-family.ts';

const at = 1_800_000_000_000;
const first = 'a'.repeat(48);
const second = 'b'.repeat(48);
const path = (token: string) => `/dados/${token}/api/query`;
const key = (token: string) => `link:painel.example.test${path(token)}`;
const problem = (token: string): Problem => ({
  key: key(token),
  family: 'requests',
  text: `Broken ${path(token)}`,
  fix: 'Inspect the route',
  screen: 'acessos',
  target: {
    screen: 'acessos',
    kind: 'requests',
    host: 'painel.example.test',
    path: path(token),
    cause: 'broken-link',
    from: at - 1000,
    to: at + 1,
  },
  issue: {
    title: path(token), evidence: [path(token)], where: 'server', check: 'Inspect',
  },
});
const tracker: Tracker = {
  open: async () => { throw new Error('No tracker mutation belongs to a privacy repair.'); },
  states: async () => [],
  comment: async () => {},
  reopen: async () => {},
};
const setup = () => {
  const file = new Database(':memory:');
  const tickets = new Tickets(file, tracker, async () => {});
  return { file, tickets };
};
const dump = (file: Database) => JSON.stringify({
  tickets: file.query('SELECT * FROM ticket ORDER BY key').all(),
  observations: file.query('SELECT * FROM ticket_observation ORDER BY key').all(),
});
const repair = (file: Database) => file.transaction(() => LegacyTicketPrivacy.apply(file))();

describe('040/AC-015.1 NFR-004 legacy ticket capability repair', () => {
  it('preserves separate causes, issue IDs, clocks, families and aggregate references', () => {
    const { file, tickets } = setup();
    try {
      tickets.observe({ at, observed: ['requests'], problems: [problem(first), problem(second)] });
      tickets.see([{
        key: 'rest:2027-01-01',
        text: 'Several causes',
        fix: 'Inspect',
        screen: 'problemas',
        aggregate: { complete: true, members: [key(first), key(second)] },
        issue: {
          title: '', evidence: [], where: '', check: '',
        },
      }], at);
      [first, second].forEach((token, index) => file.query(`UPDATE ticket SET state='checking',
        issue=?,identifier=?,url=?,openedAt=?,completedAt=?,reopened=?,sent=?,note=? WHERE key=?`)
        .run(
          `issue-${index}`,
          `XNU-${index}`,
          `https://linear.example.test/issue/${index}`,
          at - 6000,
          at - 4000,
          index,
          at - 3000,
          `Retained ${path(token)}`,
          key(token),
        ));
      const before = file.query('SELECT state,firstAt,lastAt,returns,issue,identifier,url,openedAt,completedAt,reopened,sent FROM ticket ORDER BY issue').all();
      const clocks = file.query('SELECT available,observedAt,present,validSince,healthySince FROM ticket_observation ORDER BY key').all();
      repair(file);
      const after = file.query('SELECT state,firstAt,lastAt,returns,issue,identifier,url,openedAt,completedAt,reopened,sent FROM ticket ORDER BY issue').all();
      expect(after).toEqual(before);
      expect(file.query('SELECT available,observedAt,present,validSince,healthySince FROM ticket_observation ORDER BY key').all()).toEqual(clocks);
      expect(file.query('SELECT count(*) AS n FROM ticket').get()).toEqual({ n: 3 });
      const definitions = file.query<{ key: string; body: string }, []>('SELECT key,body FROM ticket').all();
      const aggregate = definitions.find((row) => row.key.startsWith('rest:'));
      if (!aggregate) throw new Error('Aggregate must survive the repair.');
      expect(JSON.parse(aggregate.body).aggregate.members).toEqual([
        DelegationPath.identity(key(first)), DelegationPath.identity(key(second)),
      ]);
      definitions.filter((row) => !row.key.startsWith('rest:')).forEach((row) => {
        const stored = JSON.parse(row.body) as Problem;
        expect(stored.key).toBe(row.key);
        expect(ProblemFamilyResolver.read(stored)).toBe('requests');
        expect(ProblemFamilyResolver.identity(stored)).toBe(row.key);
        expect(stored.target?.kind === 'requests' ? stored.target.path : null)
          .toBe(DelegationPath.identity(row.key).slice('link:painel.example.test'.length));
      });
      expect(dump(file).includes(first)).toBe(false);
      expect(dump(file).includes(second)).toBe(false);
      expect(JSON.stringify(tickets.history(at - 1000, at + 1, null)).includes(first)).toBe(false);
      const once = dump(file);
      repair(file);
      expect(dump(file)).toBe(once);
    } finally { file.close(); }
  });

  it('repairs all retained rows beyond a request-size batch and preserves safe history cursors', () => {
    const { file, tickets } = setup();
    try {
      const problems = Array.from({ length: 260 }, (_, index) => problem(index.toString(16).padStart(48, '0')));
      tickets.observe({ at, observed: ['requests'], problems });
      repair(file);
      expect(file.query('SELECT count(*) AS n FROM ticket').get()).toEqual({ n: 260 });
      expect(file.query('SELECT count(*) AS n FROM ticket_observation').get()).toEqual({ n: 260 });
      const history = tickets.history(at - 1, at + 1, null);
      expect(history.rows).toHaveLength(50);
      expect(history.next).not.toBeNull();
      expect(history.next).toContain('/dados/_');
      problems.forEach((value) => expect(dump(file).includes(value.key)).toBe(false));
      const restarted = new Tickets(file, tracker, async () => {});
      expect(restarted.history(at - 1, at + 1, null)).toEqual(history);
    } finally { file.close(); }
  });

  it('refuses a surrogate collision before modifying either keys or bodies', () => {
    const { file, tickets } = setup();
    try {
      const current = problem(first);
      const surrogate = JSON.parse(DelegationPath.identity(JSON.stringify(current))) as Problem;
      tickets.see([current, surrogate], at);
      const before = dump(file);
      expect(() => repair(file)).toThrow('collision');
      expect(dump(file)).toBe(before);
    } finally { file.close(); }
  });

  it.each(['observation', 'aggregate'])(
    'rejects a %s-only collision without attaching another clock or cause',
    (source) => {
      const { file, tickets } = setup();
      try {
        const safe = JSON.parse(DelegationPath.identity(JSON.stringify(problem(first)))) as Problem;
        tickets.see([safe], at);
        if (source === 'observation') {
          file.query('INSERT INTO ticket_observation VALUES (?,1,?,1,?,NULL)')
            .run(key(first), at, at - 600_000);
        } else {
          tickets.see([{
            key: 'rest:2027-01-01',
            text: 'Several causes',
            fix: 'Inspect',
            screen: 'problemas',
            aggregate: { complete: true, members: [key(first)] },
            issue: {
              title: '', evidence: [], where: '', check: '',
            },
          }], at);
        }
        const before = dump(file);
        expect(() => repair(file)).toThrow('collision');
        expect(dump(file)).toBe(before);
      } finally { file.close(); }
    },
  );

  it('preserves a key-only legacy family without fabricating an evidence target', () => {
    const { file, tickets } = setup();
    try {
      const legacy = problem(first);
      delete legacy.family;
      delete legacy.target;
      tickets.see([legacy], at);
      repair(file);
      const row = file.query<{ body: string }, []>('SELECT body FROM ticket').get();
      if (!row) throw new Error('The key-only occurrence must survive.');
      const kept = JSON.parse(row.body) as Problem;
      expect(kept.target).toBeUndefined();
      expect(ProblemFamilyResolver.read(kept)).toBe('requests');
      expect(ProblemFamilyResolver.identity(kept)).toBe(DelegationPath.identity(key(first)));
    } finally { file.close(); }
  });

  it('keeps a legacy alias attached to its exact safe request cause and measures ten fresh healthy minutes', async () => {
    const { file, tickets } = setup();
    try {
      const alias = 'legacy-data-problem';
      tickets.observe({ at, observed: ['requests'], problems: [{ ...problem(first), key: alias }] });
      file.query("UPDATE ticket SET state='checking',issue='alias-issue',completedAt=? WHERE key=?")
        .run(at - 86_400_000, alias);
      repair(file);
      const safeDefinition = DelegationPath.identity(JSON.stringify(problem(first)));
      const safeCause = JSON.parse(safeDefinition) as Problem;
      expect(tickets.since(safeCause.key)).toBe(at - 86_400_000);
      tickets.observe({ at: at + 1000, observed: ['requests'], problems: [safeCause] });
      expect(tickets.view(at + 1000)).toHaveLength(1);
      expect(tickets.view(at + 1000)[0]?.key).toBe(alias);
      expect(tickets.view(at + 1000)[0]?.present).toBe(true);
      const recoveredAt = at + 2000;
      for (let elapsed = 0; elapsed <= 600_000; elapsed += 20_000) {
        const now = recoveredAt + elapsed;
        tickets.observe({ at: now, observed: ['requests'], problems: [] });
        // eslint-disable-next-line no-await-in-loop
        await tickets.follow(now, null);
        expect(tickets.view(now)[0]?.state).toBe(elapsed < 600_000 ? 'checking' : 'solved');
      }
      expect(dump(file).includes(first)).toBe(false);
    } finally { file.close(); }
  });

  it('keeps migrated provider title, evidence and reopen text free of the capability', async () => {
    const file = new Database(':memory:');
    const sent: string[] = [];
    const remote: Tracker = {
      open: async (value) => {
        sent.push(JSON.stringify(value));
        return { id: 'fixed-provider-id', identifier: 'XNU-42', url: 'https://linear.example.test/issue/42' };
      },
      states: async () => [],
      comment: async (_id, text) => { sent.push(text); },
      reopen: async (_id, text) => { sent.push(text); },
    };
    try {
      const tickets = new Tickets(file, remote, async () => {});
      tickets.observe({ at, observed: ['requests'], problems: [problem(first)] });
      file.run("UPDATE ticket SET state='waiting'");
      repair(file);
      await tickets.follow(at, null);
      file.query("UPDATE ticket SET state='checking',completedAt=?").run(at - 2 * 86_400_000);
      file.query('UPDATE ticket_observation SET validSince=?').run(at - 600_000);
      await tickets.follow(at, null);
      expect(sent).toHaveLength(2);
      expect(sent.every((value) => !value.includes(first))).toBe(true);
      expect(sent.every((value) => value.includes('/dados/[hidden]/api/query'))).toBe(true);
      expect(file.query('SELECT issue FROM ticket').get()).toEqual({ issue: 'fixed-provider-id' });
    } finally { file.close(); }
  });

  it('rejects malformed JSON, inconsistent body keys and invalid aggregate references atomically', () => {
    ['{bad', JSON.stringify({ ...problem(second), key: 'wrong' }),
      JSON.stringify({ ...problem(second), aggregate: { complete: true, members: [17] } })]
      .forEach((body) => {
        const { file, tickets } = setup();
        try {
          tickets.observe({ at, observed: ['requests'], problems: [problem(first), problem(second)] });
          file.query('UPDATE ticket SET body=? WHERE key=?').run(body, key(second));
          const before = dump(file);
          expect(() => repair(file)).toThrow('malformed');
          expect(dump(file)).toBe(before);
        } finally { file.close(); }
      });
  });

  it('requires the coordinator transaction and tolerates an absent legacy table', () => {
    const file = new Database(':memory:');
    try {
      expect(() => LegacyTicketPrivacy.apply(file)).toThrow('transaction');
      expect(() => repair(file)).not.toThrow();
    } finally { file.close(); }
  });

  it('rejects obsolete raw-key history cursors and preserves fresh equal-time pagination', () => {
    const { file, tickets } = setup();
    try {
      const problems = Array.from({ length: 60 }, (_, index) => (
        problem(index.toString(16).padStart(48, '0'))));
      tickets.observe({ at, observed: ['requests'], problems });
      const old = tickets.history(at - 1, at + 1, null).next;
      if (old === null) throw new Error('The retained history needs a second page.');
      repair(file);
      expect(() => tickets.history(at - 1, at + 1, old)).toThrow('Volte à primeira página');
      const firstPage = tickets.history(at - 1, at + 1, null);
      expect(firstPage.more).toBe(true);
      const secondPage = tickets.history(at - 1, at + 1, firstPage.next);
      const keys = [...firstPage.rows, ...secondPage.rows].map((row) => row.key);
      expect(keys).toHaveLength(60);
      expect(new Set(keys).size).toBe(60);
      expect(secondPage.more).toBe(false);
    } finally { file.close(); }
  });
});
