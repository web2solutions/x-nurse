import { randomBytes } from 'node:crypto';
import DataAccessibility from './data-accessibility.ts';

/**
 * 040/FR-008 (decision 0068): pg-view inside the panel. Its page is in a frame without an origin,
 * so its scripts can reach neither the page of the panel nor its session. The session is in the
 * address of the frame, and the cookies of pg-view stay here.
 */
export type DataPorts = {
  /** Asks pg-view, on its local socket. */
  ask: (target: string, request: RequestInit) => Promise<Response>;
  open: (token: string) => boolean;
  origin: string;
};

export const base = '/dados/';
const most = 60_000;
/**
 * Whoever has a link of these may open it. PostgreSQL gives this login no row of them (decision
 * 0068), and the panel shows no table that is always empty.
 */
const secret = /\b(?:calendar_tokens|protocol_links)\b/iu;
/**
 * The tables that this role reads whole. pg-view also lists one of which it reads one column. The
 * answer is one row for each schema, because pg-view cuts an answer after two hundred.
 */
const readable = `SELECT n.nspname AS schema, json_agg(c.relname) AS names FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'v', 'm', 'p', 'f') AND has_table_privilege(c.oid, 'SELECT')
  GROUP BY n.nspname`;
/** One connection serves every page, so a page must not end it. */
const noEnd = '<style>button:has(.i-lucide\\:unplug){display:none!important}</style>';
/**
 * What a page without an origin does not have, and pg-view uses for its colors and its language.
 */
const shim = `<script>(()=>{const make=()=>{const kept=new Map([['nuxt-color-mode','dark']]);return{getItem:(name)=>kept.get(String(name))??null,setItem:(name,value)=>{kept.set(String(name),String(value))},removeItem:(name)=>{kept.delete(String(name))},clear:()=>kept.clear(),key:(index)=>[...kept.keys()][index]??null,get length(){return kept.size}}};
for(const name of['localStorage','sessionStorage'])Object.defineProperty(window,name,{value:make()});
const jar=new Map();Object.defineProperty(document,'cookie',{get:()=>[...jar].map((each)=>each.join('=')).join('; '),set:(text)=>{const[pair]=String(text).split(';');const place=pair.indexOf('=');jar.set(pair.slice(0,place).trim(),pair.slice(place+1).trim())}})})()</script>`;
const accessible = `<script>(${DataAccessibility.toString()}).attach()</script>`;

type Ticket = { token: string };
type Table = { name: string };

export default class DataTool {
  readonly #ports: DataPorts;

  readonly #tickets = new Map<string, Ticket>();

  /**
   * The cookies of the one session in pg-view. Each session there keeps up to five connections, and
   * its role has few, so a session for each opening left the next one without a database.
   */
  readonly #jar = new Map([['i18n_redirected', 'en']]);

  #connecting: Promise<void> | null = null;

  constructor(ports: DataPorts) {
    this.#ports = ports;
  }

  /** The address of the frame, for one session of the panel. The former one of the session ends. */
  async begin(token: string): Promise<string> {
    this.#tickets.forEach((each, name) => {
      if (each.token === token || !this.#ports.open(each.token)) {
        this.#tickets.delete(name);
      }
    });
    const state = await this.#read<{ connected?: boolean }>('api/connection?autoconnect=0');
    if (state?.connected !== true) {
      await this.#connect();
    }
    const name = randomBytes(24).toString('hex');
    this.#tickets.set(name, { token });
    return `${base}${name}/`;
  }

  /** Opens the database once for all that wait. The former session gives its connections back. */
  #connect(): Promise<void> {
    this.#connecting ??= (async () => {
      if (this.#jar.get('pgview_session')) {
        await this.#send(`${base}api/disconnect`, { method: 'POST' });
      }
      const answer = await this.#send(`${base}api/connect/env`, { method: 'POST' });
      if (!answer.ok) {
        throw new Error(`pg-view did not open the database: ${answer.status}`);
      }
    })().finally(() => { this.#connecting = null; });
    return this.#connecting;
  }

  async #read<Value>(target: string, request?: RequestInit): Promise<Value | null> {
    const answer = await this.#ask(`${base}${target}`, request ?? { method: 'GET' });
    return answer.ok ? answer.json().catch(() => null) as Promise<Value | null> : null;
  }

  /** pg-view forgets a session after thirty minutes, or when it starts again. It opens again. */
  async #ask(target: string, request: RequestInit): Promise<Response> {
    const session = this.#jar.get('pgview_session');
    const answer = await this.#send(target, request);
    if (answer.status !== 401) {
      return answer;
    }
    if (session === this.#jar.get('pgview_session') || !this.#jar.get('pgview_session')) {
      await this.#connect();
    }
    return this.#send(target, request);
  }

  /** The tables of one schema that can be opened. */
  async #tables(search: string): Promise<Table[] | null> {
    const [listed, open] = await Promise.all([
      this.#read<{ tables: Table[] }>(`api/tables${search}`),
      this.#read<{ rows: { schema: string; names: string[] }[] }>('api/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sql: readable }),
      }),
    ]);
    const schema = new URLSearchParams(search).get('schema');
    return listed && open && listed.tables.filter(({ name }) => !secret.test(name)
      && open.rows.some((each) => each.schema === schema && each.names.includes(name)));
  }

  /** What the panel answers in the place of pg-view, or null. */
  async #own(
    method: string,
    rest: string,
    search: string,
    body?: string,
  ): Promise<Response | null> {
    if (rest === 'api/disconnect') {
      return Response.json({ ok: true });
    }
    if (secret.test(`${decodeURIComponent(rest)} ${body ?? ''}`)) {
      return Response.json({ statusCode: 403, statusMessage: 'This table is closed' }, { status: 403 });
    }
    if (method === 'GET' && rest === 'api/tables') {
      const tables = await this.#tables(search);
      // Without the check, the list of pg-view would show closed tables again.
      return tables ? Response.json({ tables })
        : Response.json({ statusCode: 502, statusMessage: 'No list of tables' }, { status: 502 });
    }
    if (method === 'GET' && rest === 'api/last-view') {
      const last = await this.#read<{ view: unknown }>(rest);
      const [first] = last?.view ? [] : (await this.#tables('?schema=public') ?? [])
        .toSorted((one, other) => Number(other.name === 'products') - Number(one.name === 'products'));
      return Response.json({ view: last?.view ?? (first ? { schema: 'public', table: first.name } : null) });
    }
    return null;
  }

  async #send(target: string, request: RequestInit): Promise<Response> {
    const session = this.#jar.get('pgview_session');
    const answer = await this.#ports.ask(target, {
      ...request,
      headers: {
        ...(request.headers as Record<string, string> | undefined),
        cookie: [...this.#jar].map((pair) => pair.join('=')).join('; '),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(40_000),
    });
    // A late answer about a former session must not take the new one away.
    const cookies = session === this.#jar.get('pgview_session') ? answer.headers.getSetCookie() : [];
    cookies.forEach((text) => {
      const [pair = ''] = text.split(';');
      const place = pair.indexOf('=');
      this.#jar.set(pair.slice(0, place).trim(), pair.slice(place + 1).trim());
    });
    return answer;
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    const [, name = '', rest = ''] = /^\/dados\/([\da-f]{48})\/(.*)$/u.exec(pathname) ?? [];
    const ticket = this.#tickets.get(name);
    if (!ticket || !this.#ports.open(ticket.token)) {
      return new Response('', { status: 404 });
    }
    const allowed = {
      'access-control-allow-origin': 'null',
      'access-control-allow-methods': 'GET, POST, PUT, DELETE',
      'access-control-allow-headers': 'content-type, accept',
      'access-control-max-age': '600',
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: allowed });
    }
    // The first page of pg-view asks for a database, and goes to this one after a moment.
    if (rest === '') {
      return new Response(null, {
        status: 302, headers: { location: `${base}${name}/dashboard`, 'cache-control': 'no-store' },
      });
    }
    const body = request.method === 'GET' ? undefined : await request.text();
    if ((body?.length ?? 0) > most) {
      return new Response('', { status: 413 });
    }
    const type = request.headers.get('content-type');
    const answer = await this.#own(request.method, rest, search, body)
      .then((own) => own ?? this.#ask(`${base}${rest}${search}`, {
        method: request.method,
        headers: {
          accept: request.headers.get('accept') ?? '*/*',
          ...(type ? { 'content-type': type } : {}),
        },
        ...(body ? { body } : {}),
      })).catch(() => null);
    if (answer === null) {
      return new Response('O pg-view não respondeu.', {
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    const kind = answer.headers.get('content-type') ?? 'application/octet-stream';
    const place = `${this.#ports.origin}${base}${name}/`;
    const headers = {
      ...allowed,
      'content-type': kind,
      'cache-control':
        rest.startsWith('_nuxt/') && answer.ok ? 'private, max-age=3600' : 'no-store',
      'content-security-policy':
        "sandbox allow-scripts allow-forms allow-downloads; default-src 'none'; "
        + `script-src 'unsafe-inline' ${place}; style-src 'unsafe-inline' ${place}; img-src data: blob: ${place} ${this.#ports.origin}/favicon.ico; `
        + `font-src data: ${place}; connect-src ${place}; form-action 'none'; base-uri 'none'; frame-ancestors ${this.#ports.origin}`,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    };
    if (!kind.startsWith('text/html')) {
      return new Response(answer.body, { status: answer.status, headers });
    }
    const text = (await answer.text())
      .replace('</head>', `${noEnd}</head>`)
      .replaceAll('"/favicon', `"${base}favicon`)
      .replaceAll(base, `${base}${name}/`)
      .replace(/<head[^>]*>/u, (head) => `${head}${shim}${accessible}`);
    return new Response(text, { status: answer.status, headers });
  }
}
