import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import OwnSite, { instanceHeader } from './own-site';

type Asked = { path: string; name: string | null; connection: string | null };

let asked: Asked[];
/** The process that gets each connection, in order; the last one stays. */
let turns: string[];
let server: ReturnType<typeof Bun.serve>;

beforeEach(() => {
  asked = [];
  turns = ['new'];
  // The port that the former process and the new one share during a release.
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request) => {
      const name = request.headers.get(instanceHeader);
      asked.push({
        path: new URL(request.url).pathname, name, connection: request.headers.get('connection'),
      });
      const process = turns.length > 1 ? turns.shift()! : turns[0]!;
      if (process === 'away') return new Response('starting', { status: 503 });
      return new Response(`page of ${process}`, {
        headers: name === process ? { [instanceHeader]: process } : {},
      });
    },
  });
});

afterEach(() => server.stop(true));

const own = (name?: string, tries = 5) => new OwnSite({
  origin: `http://127.0.0.1:${server.port}`, name, tries, pauseMs: 1,
});

describe('OwnSite (039/FR-001, 035/NFR-002)', () => {
  it('leaves the page of the former process aside, and takes its own', async () => {
    turns = ['former', 'former', 'new'];
    const answer = await own('new').ask('/pt');
    expect(await answer.text()).toBe('page of new');
    expect(asked.map(({ path }) => path)).toEqual(['/pt', '/pt', '/pt']);
  });

  it('keeps no connection, which would hold the former process until it is killed', async () => {
    await (await own('new').ask('/pt')).text();
    await (await own('new').ask('/en')).text();
    expect(asked.map(({ connection }) => connection)).toEqual(['close', 'close']);
  });

  it('gives an error when only another process answers', async () => {
    turns = ['former'];
    await expect(own('new', 3).ask('/pt')).rejects.toThrow('another process of the site answered');
    expect(asked).toHaveLength(3);
  });

  it('takes every answer when nobody shares the port', async () => {
    turns = ['former'];
    expect(await (await own().ask('/pt')).text()).toBe('page of former');
    expect(asked).toEqual([{ path: '/pt', name: null, connection: 'close' }]);
  });

  it('waits until its own process answers, and not only the former one', async () => {
    turns = ['former', 'away', 'former', 'new'];
    await own('new').listening();
    expect(asked).toHaveLength(4);
  });

  it('stops waiting for a process that never answers', async () => {
    turns = ['former'];
    await own('new').listening(2);
    expect(asked).toHaveLength(3);
  });
});
