import { Database } from 'bun:sqlite';
import { expect, it, spyOn } from 'bun:test';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import Requests, { type RequestAsk, type RequestsView } from '../../../infra/server/panel/requests.ts';

const at = 1_800_000_000_000;
const query: RequestAsk = {
  host: null, cause: null, origin: null, network: null, text: '', from: at, to: at + 100, before: null,
};
const world = () => {
  const file = new Database(':memory:', { strict: true });
  const requests = new Requests(file, {
    hosts: ['example.test'],
    country: async () => null,
    names: async () => [],
    close: async () => { throw new Error('A search must not mutate the firewall.'); },
    closedHours,
    own: [],
  });
  const insert = file.query(`INSERT INTO request
    (at,network,address,host,method,path,status,bytes,ms,agent,source,odd,code,cause,country,kind)
    VALUES (?1,?2,?2,?3,'GET',?4,200,1,1,?5,'',0,?6,?7,?8,?9)`);
  const add = (
    offset: number,
    cause: string,
    host = 'example.test',
    network = '203.0.113.8',
    path = '/shared',
    country = 'BR',
    kind = 'person',
    agent = 'browser',
    code = '',
  ) => insert.run(at + offset, network, host, path, agent, code, cause, country, kind);
  [10, 40, 99].forEach((offset) => add(offset, 'fine'));
  [0, 20, 80, 90].forEach((offset) => add(offset, 'failed', 'example.test', '203.0.113.8', '/shared', 'BR', 'attack'));
  [30, 50].forEach((offset) => add(offset, 'late', 'example.test', '203.0.113.9', '/other', 'AR', 'robot', 'match-agent'));
  add(60, 'not-found', 'other.test', '203.0.113.10', '/shared', 'BR', 'person', 'browser', 'code12345');
  add(-1, 'broken-link');
  add(100, 'broken-link');
  return { file, requests, add };
};

it('040/AC-009.2 NFR-001 preserves coverage, causes and filters in one aggregation', () => {
  const { file, requests } = world();
  const causes: RequestsView['causes'] = [
    { cause: 'failed', count: 4 }, { cause: 'fine', count: 3 },
    { cause: 'late', count: 2 }, { cause: 'not-found', count: 1 },
  ];
  type Scenario = {
    filters: Partial<RequestAsk>; count: number; first: number | null; last: number | null;
  };
  const cases: Scenario[] = [
    {
      filters: {}, count: 10, first: 0, last: 99,
    },
    {
      filters: { cause: 'errors' }, count: 7, first: 0, last: 90,
    },
    {
      filters: { cause: 'fine' }, count: 3, first: 10, last: 99,
    },
    {
      filters: { cause: 'failed' }, count: 4, first: 0, last: 90,
    },
    {
      filters: { cause: 'late' }, count: 2, first: 30, last: 50,
    },
    {
      filters: { cause: 'probe' }, count: 0, first: null, last: null,
    },
    {
      filters: { text: 'match-agent' }, count: 2, first: 30, last: 50,
    },
    {
      filters: { text: 'code12345' }, count: 1, first: 60, last: 60,
    },
    {
      filters: { text: '203.0.113.8' }, count: 7, first: 0, last: 99,
    },
    {
      filters: { path: '/shared' }, count: 8, first: 0, last: 99,
    },
    {
      filters: {
        host: 'example.test', country: 'BR', origin: 'person', network: '203.0.113.8',
      },
      count: 3,
      first: 10,
      last: 99,
    },
    {
      filters: { country: 'BR', origin: 'person', cause: 'errors' }, count: 1, first: 60, last: 60,
    },
    {
      filters: { text: 'absent' }, count: 0, first: null, last: null,
    },
  ];
  try {
    cases.forEach(({
      filters, count, first, last,
    }) => {
      const view = requests.find({ ...query, ...filters });
      expect(view.total).toBe(count);
      expect(view.rows).toHaveLength(count);
      expect(view.coverage).toEqual({
        retained: count,
        from: first === null ? null : at + first,
        to: last === null ? null : at + last,
      });
      expect(view.more).toBe(false);
      if (Object.keys(filters).every((key) => key === 'cause')) expect(view.causes).toEqual(causes);
    });
    const capture = spyOn(file, 'query');
    try {
      requests.find(query);
      const aggregates = capture.mock.calls.map(([sql]) => sql)
        .filter((sql) => /FROM \(SELECT request\.\*/u.test(sql) && /\bcount\(\*\)/iu.test(sql));
      expect(aggregates).toHaveLength(1);
    } finally { capture.mockRestore(); }
  } finally { file.close(); }
});

it('040/AC-009.2 keeps a snapshot coverage fixed across late arrivals and repeated pages', () => {
  const { file, requests, add } = world();
  try {
    Array.from({ length: 250 }, () => add(50, 'fine'));
    const first = requests.find(query);
    expect(first.total).toBe(260);
    expect(first.more).toBe(true);
    add(20, 'failed');
    const next = requests.find({
      ...query, snapshot: first.snapshot, before: first.rows.at(-1)?.id ?? null,
    });
    expect(next.total).toBe(260);
    expect(next.coverage).toEqual(first.coverage);
    expect(next.causes).toEqual(first.causes);
    expect(next.more).toBe(true);
    expect(requests.find(query).total).toBe(261);
    expect(() => requests.find({ ...query, country: 'BR', snapshot: first.snapshot })).toThrow();
  } finally { file.close(); }
});
