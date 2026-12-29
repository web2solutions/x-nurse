import { describe, expect, it } from 'bun:test';
import DataTool from '../../../infra/server/panel/data-tool.ts';

const origin = 'https://painel.x-coach.app';

/** pg-view as it is: a session for each opening, a limit of them, and a list with closed tables. */
class StandIn {
  readonly sessions = new Set<string>();

  opened = 0;

  late = 0;

  checks = true;

  most = 1;

  names = ['affiliates', 'calendar_tokens', 'foods', 'products', 'protocol_links'];

  readonly ask = async (target: string, request: RequestInit): Promise<Response> => {
    const session = /pgview_session=(\w+)/u.exec(new Headers(request.headers).get('cookie') ?? '')?.[1] ?? '';
    const route = target.replace('/dados/', '').replace(/\?.*/u, '');
    if (route === 'api/connect/env') {
      if (this.sessions.size >= this.most) {
        return Response.json({ message: 'too many connections for role' }, { status: 503 });
      }
      this.opened += 1;
      this.sessions.add(`s${this.opened}`);
      return Response.json({ ok: true }, { headers: { 'set-cookie': `pgview_session=s${this.opened}; HttpOnly` } });
    }
    if (route === 'api/connection') {
      return Response.json({ connected: this.sessions.has(session) });
    }
    if (route === 'api/disconnect') {
      this.sessions.delete(session);
      return Response.json({ ok: true });
    }
    if (!this.sessions.has(session)) {
      // The answers of one moment arrive one after the other, and each one takes the cookie away.
      this.late += 5;
      await Bun.sleep(this.late);
      return Response.json(
        { statusMessage: 'No hay conexión activa' },
        { status: 401, headers: { 'set-cookie': 'pgview_session=; Max-Age=0' } },
      );
    }
    if (route === 'api/tables') {
      return Response.json({ tables: this.names.map((name) => ({ name, type: 'table' })) });
    }
    if (route === 'api/query' && !this.checks) {
      return Response.json({}, { status: 500 });
    }
    if (route === 'api/query') {
      const names = this.names.filter((name) => name !== 'affiliates');
      return Response.json({ rows: [{ schema: 'other', names: ['affiliates'] }, { schema: 'public', names }] });
    }
    return Response.json(route === 'api/last-view' ? { view: null } : { route });
  };
}

function world() {
  const pgView = new StandIn();
  const tool = new DataTool({ open: () => true, origin, ask: pgView.ask });
  const get = async (address: string, init: RequestInit = {}) => {
    const answer = await tool.fetch(new Request(`${origin}${address}`, init));
    return { status: answer.status, body: await answer.json() as unknown };
  };
  return { pgView, tool, get };
}

describe('pg-view in the panel (040/FR-008)', () => {
  it('opens the database once for every opening of the screen (AC-008.3)', async () => {
    const { pgView, tool, get } = world();
    const places = await Promise.all(['a', 'b', 'c'].map((token) => tool.begin(token)));
    places.push(await tool.begin('a'));
    expect(pgView.opened).toBe(1);
    expect((await get(`${places[3]}api/schemas`)).status).toBe(200);
  });

  it('opens it again after pg-view forgot the session, once for all that wait (AC-008.3)', async () => {
    const { pgView, tool, get } = world();
    const place = await tool.begin('a');
    pgView.sessions.clear();
    const answers = await Promise.all(['one', 'two', 'three'].map((name) => get(`${place}api/table/public/${name}/rows`)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(pgView.opened).toBe(2);
    // The button of one page must not end the connection of the others.
    expect(await get(`${place}api/disconnect`, { method: 'POST' })).toEqual({ status: 200, body: { ok: true } });
    expect(pgView.sessions.size).toBe(1);
  });

  it('says that the database did not open, and shows no empty page', async () => {
    const { pgView, tool } = world();
    pgView.most = 0;
    await expect(tool.begin('a')).rejects.toThrow('did not open the database: 503');
    pgView.most = 1;
    expect(await tool.begin('a')).toStartWith('/dados/');
  });

  it('lists only the tables that open, and begins with one (AC-008.4)', async () => {
    const { pgView, tool, get } = world();
    const place = await tool.begin('a');
    expect((await get(`${place}api/tables?schema=public`)).body)
      .toEqual({ tables: [{ name: 'foods', type: 'table' }, { name: 'products', type: 'table' }] });
    expect((await get(`${place}api/last-view`)).body).toEqual({ view: { schema: 'public', table: 'products' } });
    // A check that fails gives no list, and never the whole one.
    pgView.checks = false;
    expect((await get(`${place}api/tables?schema=public`)).status).toBe(502);
    pgView.checks = true;
    pgView.names = [];
    expect((await get(`${place}api/last-view`)).body).toEqual({ view: null });
  });

  it('gives no link of a customer, by its table or by a query (AC-008.4)', async () => {
    const { tool, get } = world();
    const place = await tool.begin('a');
    expect((await get(`${place}api/table/public/calendar_tokens/rows`)).status).toBe(403);
    expect((await get(`${place}api/table/public/protocol%5Flinks/rows`)).status).toBe(403);
    expect((await get(`${place}api/query`, {
      method: 'POST', body: JSON.stringify({ sql: 'SELECT token FROM Calendar_Tokens' }),
    })).status).toBe(403);
  });
});
