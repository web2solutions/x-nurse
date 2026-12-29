import { Database } from 'bun:sqlite';
import { expect, it, spyOn } from 'bun:test';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import Requests from '../../../infra/server/panel/requests.ts';

it('040/NFR-001 T-024 searches recent errors without scanning large retained fine history', () => {
  const file = new Database(':memory:', { strict: true });
  const since = 1_800_000_000_000;
  try {
    const requests = new Requests(file, {
      hosts: ['example.test'],
      country: async () => null,
      names: async () => [],
      close: async () => { throw new Error('A read-only fault query must not change the firewall.'); },
      closedHours,
      own: [],
    });
    file.query(`WITH RECURSIVE n(value) AS (VALUES(1) UNION ALL SELECT value+1 FROM n WHERE value<100001)
      INSERT INTO request (at,host,path,status,source,cause)
      SELECT ?, 'example.test', '/retained-fine/' || value, 200, '', 'fine' FROM n`)
      .run(since - 100 * 86_400_000);
    const insert = file.query('INSERT INTO request (at,host,path,status,source,cause) VALUES (?,?,?,?,?,?)');
    const causes = ['broken-link', 'failed', 'late'] as const;
    causes.forEach((cause) => {
      Array.from({ length: 5 }, (_, index) => insert.run(since + index * 1000, 'example.test', '/affected', 500, `ref-${index}`, cause));
      insert.run(since - 1, 'example.test', '/affected', 500, 'old-ref', cause);
      [0, 1].forEach((index) => insert.run(since + index, 'example.test', '/too-few', 500, '', cause));
      [0, 1, 2].forEach((index) => insert.run(since + index, 'other.test', '/affected', 500, '', cause));
    });
    const queries = spyOn(file, 'query');
    let sql: string | undefined;
    try {
      causes.forEach((cause) => expect(requests.faults(cause, since)).toEqual([
        {
          host: 'example.test', path: '/affected', count: 5, lastAt: since + 4000, from: 'ref-4',
        },
        {
          host: 'other.test', path: '/affected', count: 3, lastAt: since + 2, from: '',
        },
      ]));
      [sql] = queries.mock.calls[0] ?? [];
    } finally { queries.mockRestore(); }
    if (!sql) throw new Error('The actual fault query was not observed.');
    const plan = file.query<{ detail: string }, [string, number]>(`EXPLAIN QUERY PLAN ${sql}`)
      .all('broken-link', since).map(({ detail }) => detail);
    expect(plan.some((detail) => detail.includes('SEARCH request USING INDEX request_errors')
      && /\(at[>=]/u.test(detail))).toBe(true);
    expect(plan.some((detail) => detail.startsWith('SCAN request'))).toBe(false);
  } finally { file.close(); }
});
