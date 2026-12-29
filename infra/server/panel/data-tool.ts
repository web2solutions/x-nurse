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
 * What a page without an origin does not have, and pg-view uses for its colors and its language.
 */
const shim = `<script>(()=>{const make=()=>{const kept=new Map([['nuxt-color-mode','dark']]);return{getItem:(name)=>kept.get(String(name))??null,setItem:(name,value)=>{kept.set(String(name),String(value))},removeItem:(name)=>{kept.delete(String(name))},clear:()=>kept.clear(),key:(index)=>[...kept.keys()][index]??null,get length(){return kept.size}}};
for(const name of['localStorage','sessionStorage'])Object.defineProperty(window,name,{value:make()});
const jar=new Map();Object.defineProperty(document,'cookie',{get:()=>[...jar].map((each)=>each.join('=')).join('; '),set:(text)=>{const[pair]=String(text).split(';');const place=pair.indexOf('=');jar.set(pair.slice(0,place).trim(),pair.slice(place+1).trim())}})})()</script>`;
const accessible = `<script>(${DataAccessibility.toString()}).attach()</script>`;

type Ticket = { token: string; jar: Map<string, string> };

export default class DataTool {
  readonly #ports: DataPorts;

  readonly #tickets = new Map<string, Ticket>();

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
    const name = randomBytes(24).toString('hex');
    const ticket: Ticket = { token, jar: new Map([['i18n_redirected', 'en']]) };
    // The database is already chosen, so the first page is its list of tables.
    await this.#send(ticket, `${base}api/connect/env`, { method: 'POST' });
    this.#tickets.set(name, ticket);
    return `${base}${name}/`;
  }

  async #send(ticket: Ticket, target: string, request: RequestInit): Promise<Response> {
    const answer = await this.#ports.ask(target, {
      ...request,
      headers: {
        ...(request.headers as Record<string, string> | undefined),
        cookie: [...ticket.jar].map((pair) => pair.join('=')).join('; '),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(40_000),
    });
    answer.headers.getSetCookie().forEach((text) => {
      const [pair = ''] = text.split(';');
      const place = pair.indexOf('=');
      ticket.jar.set(pair.slice(0, place).trim(), pair.slice(place + 1).trim());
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
    const body = request.method === 'GET' ? undefined : await request.text();
    if ((body?.length ?? 0) > most) {
      return new Response('', { status: 413 });
    }
    const type = request.headers.get('content-type');
    const answer = await this.#send(ticket, `${base}${rest}${search}`, {
      method: request.method,
      headers: {
        accept: request.headers.get('accept') ?? '*/*',
        ...(type ? { 'content-type': type } : {}),
      },
      ...(body ? { body } : {}),
    }).catch(() => null);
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
        + `script-src 'unsafe-inline' ${place}; style-src 'unsafe-inline' ${place}; img-src data: blob: ${place}; `
        + `font-src data: ${place}; connect-src ${place}; form-action 'none'; base-uri 'none'; frame-ancestors ${this.#ports.origin}`,
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    };
    if (!kind.startsWith('text/html')) {
      return new Response(answer.body, { status: answer.status, headers });
    }
    const text = (await answer.text())
      .replaceAll('"/favicon', `"${base}favicon`)
      .replaceAll(base, `${base}${name}/`)
      .replace(/<head[^>]*>/u, (head) => `${head}${shim}${accessible}`);
    return new Response(text, { status: answer.status, headers });
  }
}
