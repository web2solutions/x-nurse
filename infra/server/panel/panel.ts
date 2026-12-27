import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Server, ServerWebSocket } from 'bun';
import Access, {
  visitor, type Entry, type Pairing, type Refusal,
} from './access.ts';
import { guardedActions, isAction } from './actions.ts';
import { askOf } from './explorer.ts';
import Hub from './hub.ts';
import type { LoadReply } from './load.ts';
import type { Snapshot } from './metrics.ts';
import FileStore from './store.ts';
import type { Ask, Told } from './views.ts';

type Client = { token: string; address: string };
type Reply = { ok: boolean; message: string };

export type PanelPorts = {
  origin: string;
  access: Access;
  email: () => string;
  /** The drawing that the phone reads, as SVG. */
  drawing: (text: string) => string;
  snapshot: () => Promise<Snapshot>;
  explore: (ask: Ask) => Promise<Told>;
  /** An order of the CI (035/AC-017.17). Without a size it asks for the state. */
  load: (token: string, size?: unknown) => Promise<LoadReply>;
  act: (name: string, settings?: unknown) => Promise<Reply>;
  /** The files of nginx in use, to read. */
  configuration: () => Promise<{ name: string; text: string }[]>;
  file: (name: string) => string;
  log: (text: string) => void;
};

const cookie = '__Host-xnurse-panel';
const headers = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; "
    + "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  // With `no-referrer` the browser sends no origin with the forms, and they would be refused.
  'referrer-policy': 'same-origin',
  'strict-transport-security': 'max-age=63072000',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex, nofollow',
};
const refusals: Readonly<Record<Refusal, string>> = {
  refused: 'E-mail, senha ou código incorreto. Use um código novo.',
  locked: 'Muitas tentativas. Espere 15 minutos.',
  busy: 'O painel está ocupado. Tente de novo.',
  unset: 'O painel ainda não tem conta. Abra o link de criação.',
  email: 'Este e-mail não é válido.',
  short: 'A senha nova precisa de 14 caracteres, com pelo menos 6 diferentes.',
  different: 'As duas senhas novas não são iguais.',
  ended: 'Este link acabou ou já foi usado. Peça outro com "sudo xnurse-panel-link".',
};
const assets: Readonly<Record<string, string>> = {
  '/painel.css': 'text/css; charset=utf-8',
  '/painel.js': 'text/javascript; charset=utf-8',
  '/criar.js': 'text/javascript; charset=utf-8',
};
const safe = (text: string): string => text
  .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

/** The public side of the panel (035/FR-017). It has no rights here: it asks the agent. */
export default class Panel {
  readonly #ports: PanelPorts;

  readonly #hub: Hub;

  constructor(ports: PanelPorts) {
    this.#ports = ports;
    this.#hub = new Hub(ports.snapshot);
  }

  readonly websocket = {
    // A query of the owner has at most 8000 letters (AC-017.15).
    maxPayloadLength: 40_000,
    open: (socket: ServerWebSocket<Client>) => { this.#hub.join(socket); },
    close: (socket: ServerWebSocket<Client>) => { this.#hub.leave(socket); },
    message: (socket: ServerWebSocket<Client>, text: string | Buffer) => (
      this.#message(socket, String(text))
    ),
  };

  async fetch(
    request: Request,
    server: Pick<Server<Client>, 'upgrade'>,
  ): Promise<Response | undefined> {
    const { pathname } = new URL(request.url);
    if (pathname === '/carga') {
      return this.#order(request);
    }
    const token = Panel.#token(request);
    const own = request.headers.get('origin') === this.#ports.origin;
    if (pathname === '/vivo') {
      if (!own || token === null || !this.#ports.access.open(token, false)) {
        return Panel.#answer('', 403);
      }
      const address = Panel.#address(request);
      return server.upgrade(request, { data: { token, address } })
        ? undefined : Panel.#answer('', 400);
    }
    if (request.method === 'POST') {
      return own ? this.#post(request, pathname, token) : Panel.#answer('', 403);
    }
    if (request.method !== 'GET') {
      return Panel.#answer('', 405);
    }
    const type = assets[pathname];
    if (type) {
      return Panel.#answer(this.#ports.file(pathname.slice(1)), 200, { 'content-type': type });
    }
    if (pathname === '/criar') {
      return this.#page('criar', '');
    }
    if (pathname !== '/' && pathname !== '/conta') {
      return Panel.#answer('', 404);
    }
    if (!this.#ports.access.open(token, true)) {
      return this.#page('entrar', '');
    }
    return pathname === '/' ? this.#page('painel', '') : this.#account('');
  }

  /** The only address for a program: no session, and an identity that GitHub signed. */
  async #order(request: Request): Promise<Response> {
    const [, token] = /^Bearer (\S{1,8000})$/u.exec(request.headers.get('authorization') ?? '') ?? [];
    const { method } = request;
    if (!token || (method !== 'GET' && method !== 'POST')) {
      return Panel.#answer('', token ? 405 : 401);
    }
    // `false` is no size, and is refused. Without a size the agent tells the state.
    const size: unknown = method === 'POST'
      ? await request.json().catch(() => false) ?? false : undefined;
    const { status, message, load } = await this.#ports.load(token, size)
      .catch(() => ({ status: 503, message: 'the server did not answer', load: null }));
    if (method === 'POST' || status === 403) {
      const word = status === 403 ? 'refused' : status;
      // The same line as a wrong password, for fail2ban.
      this.#ports.log(`/carga ${word} from ${request.headers.get('x-real-ip') ?? ''}`);
    }
    return Panel.#answer(JSON.stringify({ message, load }), status, { 'content-type': 'application/json' });
  }

  async #post(request: Request, pathname: string, token: string | null): Promise<Response> {
    const { access } = this.#ports;
    const address = Panel.#address(request);
    const body = await request.text();
    const form = new URLSearchParams(body.length > 4096 ? '' : body);
    const field = (name: string) => form.get(name) ?? '';
    const code = field('codigo').replace(/\s/gu, '');
    if (pathname === '/entrar') {
      return this.#result(
        request,
        await access.enter(address, field('email'), field('senha'), code),
        (text) => this.#page('entrar', text, 401),
      );
    }
    if (pathname === '/sair') {
      access.leave(token);
      return Panel.#move(`${cookie}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`);
    }
    if (pathname === '/criar') {
      return this.#result(
        request,
        await access.create(address, field('link'), field('nova'), field('repetida')),
        (text) => this.#page('criar', text, 400, { link: field('link') }),
      );
    }
    if (pathname === '/celular') {
      return this.#result(
        request,
        await access.pair(address, field('passo'), code),
        (text) => this.#page('entrar', text, 400),
        'O código não confere. Confira a hora do celular.',
      );
    }
    if (!access.open(token, true)) {
      return this.#page('entrar', '', 401);
    }
    if (pathname === '/conta') {
      return this.#result(request, await access.change(address, {
        email: field('email'),
        password: field('nova'),
        again: field('repetida'),
        current: field('senha'),
        code,
      }), (text) => this.#account(text, 400));
    }
    if (pathname === '/conta/celular') {
      return this.#result(
        request,
        await access.changePhone(address, field('senha'), code),
        (text) => this.#account(text, 400),
      );
    }
    return Panel.#answer('', 404);
  }

  #result(
    request: Request,
    entry: Entry | Pairing,
    refuse: (text: string) => Response,
    text = '',
  ): Response {
    const { pathname } = new URL(request.url);
    // fail2ban reads this line (files/fail2ban-panel.conf). What was typed is never in it.
    this.#ports.log(`${pathname} ${entry.status} from ${request.headers.get('x-real-ip') ?? ''}`);
    if (entry.status === 'open') {
      return Panel.#move(`${cookie}=${entry.token}; Path=/; Secure; HttpOnly; SameSite=Strict`);
    }
    if (entry.status !== 'pair') {
      return refuse(refusals[entry.status]);
    }
    const label = encodeURIComponent(`x-nurse painel:${entry.email}`);
    const drawing = this.#ports.drawing(
      `otpauth://totp/${label}?secret=${entry.secret}&issuer=x-nurse`,
    );
    return this.#page('celular', text, 200, {
      passo: entry.ticket, chave: entry.secret.replace(/(.{4})(?=.)/gu, '$1 '),
    }, drawing);
  }

  async #message(socket: ServerWebSocket<Client>, text: string): Promise<void> {
    const { token, address } = socket.data;
    let message: {
      type?: unknown; action?: unknown; code?: unknown; settings?: unknown; ask?: unknown;
      id?: unknown;
    };
    try {
      message = Object(JSON.parse(text)) as typeof message;
    } catch {
      message = {};
    }
    // The page sends `alive` by itself, and `active` when the person uses it.
    if (!this.#ports.access.open(token, message.type !== 'alive')) {
      socket.close(4401);
      return;
    }
    if (message.type === 'configuration') {
      const files = await this.#ports.configuration().catch(() => []);
      socket.send(JSON.stringify({ type: 'configuration', files }));
      return;
    }
    if (message.type === 'explore') {
      const ask = askOf(message.ask);
      // The kind and the table, and never what the owner typed.
      this.#ports.log(`explore ${ask === null ? 'refused' : ask.kind} ${ask && 'table' in ask ? ask.table : ''}`.trim());
      const told: Told = ask === null ? { ok: false, message: 'O pedido não é válido.' }
        : await this.#ports.explore(ask).catch(() => ({
          ok: false as const, message: 'O servidor não respondeu.',
        }));
      socket.send(JSON.stringify({ type: 'explored', id: Number(message.id), told }));
      return;
    }
    if (message.type !== 'action' || !isAction(message.action)) {
      return;
    }
    const { action } = message;
    const answer = (reply: Reply) => (
      socket.send(JSON.stringify({ type: 'result', action, ...reply }))
    );
    if (guardedActions.includes(action)
      && !await this.#ports.access.confirm(address, String(message.code ?? ''))) {
      this.#ports.log(`action ${action} refused: wrong code`);
      answer({ ok: false, message: 'Código incorreto ou já usado. Espere o próximo.' });
      return;
    }
    this.#ports.log(`action ${action} asked`);
    answer(await this.#ports.act(action, message.settings).catch(() => ({
      ok: false, message: 'O servidor não respondeu. Veja o estado antes de repetir.',
    })));
  }

  #account(message: string, status = 200): Response {
    return this.#page('conta', message, status, { email: this.#ports.email() });
  }

  #page(
    name: string,
    message: string,
    status = 200,
    values: Record<string, string> = {},
    drawing = '',
  ): Response {
    const text = this.#ports.file(`${name}.html`).replace(/\{\{(\w+)\}\}/gu, (_, key: string) => (
      key === 'desenho' ? drawing : safe({ mensagem: message, ...values }[key] ?? '')
    ));
    return Panel.#answer(text, status);
  }

  static #answer(body: string, status = 200, extra: Record<string, string> = {}): Response {
    return new Response(body, {
      status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers, ...extra },
    });
  }

  static #move(value: string): Response {
    return Panel.#answer('', 303, { location: '/', 'set-cookie': value });
  }

  static #address(request: Request): string {
    return visitor(request.headers.get('x-real-ip') ?? '');
  }

  static #token(request: Request): string | null {
    const found = (request.headers.get('cookie') ?? '').split('; ')
      .find((part) => part.startsWith(`${cookie}=`));
    return found?.slice(cookie.length + 1) || null;
  }
}

if (import.meta.main) {
  const directory = import.meta.dir;
  const store = new FileStore(process.env.STATE_DIRECTORY ?? '/var/lib/xnurse-panel');
  const agent = async (target: string, method: string, body?: unknown): Promise<unknown> => {
    const answer = await fetch(`http://agent${target}`, {
      method,
      unix: '/run/xnurse-panel/agent.sock',
      signal: AbortSignal.timeout(300_000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!answer.ok) {
      throw new Error(`agent: ${answer.status}`);
    }
    return answer.json();
  };
  const panel = new Panel({
    origin: 'https://painel.x-coach.app',
    access: new Access({
      store,
      hash: (password) => Bun.password.hash(password),
      verify: (password, hash) => Bun.password.verify(password, hash),
      now: Date.now,
    }),
    email: () => store.account()?.email ?? '',
    // The key goes by the input: every user can read the arguments of a process.
    drawing: (text) => spawnSync('/usr/bin/qrencode', ['-t', 'SVG', '-o', '-', '-m', '2'], {
      input: text, encoding: 'utf8',
    }).stdout.replace(/^[\s\S]*?(?=<svg)/u, ''),
    snapshot: () => agent('/snapshot', 'GET') as Promise<Snapshot>,
    act: (name, settings) => agent(`/actions/${name}`, 'POST', settings) as Promise<Reply>,
    explore: (ask) => agent('/explore', 'POST', ask) as Promise<Told>,
    load: (token, size) => agent('/load', 'POST', { token, size }) as Promise<LoadReply>,
    configuration: () => agent('/nginx', 'GET') as Promise<{ name: string; text: string }[]>,
    file: (name) => readFileSync(path.join(directory, name), 'utf8'),
    log: (text) => { process.stdout.write(`${text}\n`); },
  });
  Bun.serve({
    hostname: '127.0.0.1',
    port: 8090,
    maxRequestBodySize: 4096,
    fetch: (request: Request, server: Server<Client>) => panel.fetch(request, server),
    websocket: panel.websocket,
  });
}
