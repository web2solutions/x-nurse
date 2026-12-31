import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Server, ServerWebSocket } from 'bun';
import Access, {
  visitor, type Asked, type Entry, type Pairing, type Refusal,
} from './access.ts';
import { isAction } from './actions.ts';
import {
  askOf, isSource, type Ask, type Told,
} from './asks.ts';
import type { DeviceEvent } from './device-notice.ts';
import type { Device } from './devices.ts';
import DataTool, { base as dataBase, type DataPorts } from './data-tool.ts';
import Hub, { type Read } from './hub.ts';
import type { LoadReply } from './load.ts';
import { LogCursor } from './logs.ts';
import LogExport, { type LogExportAsk } from './log-export.ts';
import FileStore from './store.ts';
import countryCodes from './country-codes.ts';

type Client = { token: string; address: string; real: string };
type Reply = { ok: boolean; message: string; done?: string[] };
type PageState = { tail: AbortController | null; awake: boolean };

export type PanelPorts = {
  origin: string;
  access: Access;
  email: () => string;
  /** The drawing that the phone reads, as SVG. */
  drawing: (text: string) => string;
  /** The topics that changed. `owners` are the addresses with an open session. */
  read: (follow: string[], seen: Record<string, number>, owners: string[]) => ReturnType<Read>;
  ask: (ask: Ask) => Promise<Told>;
  /** Finite log export: the response body stays streamed through the isolated agent socket. */
  logExport?: (ask: LogExportAsk, stop: AbortSignal) => Promise<Response>;
  /** The new lines of a log, until the end of `stop`. */
  tail: (
    source: string, stop: AbortSignal, onLines: (lines: unknown) => void,
    after?: string | null, onGap?: (message: string) => void,
  ) => Promise<void>;
  data: DataPorts['ask'];
  /** An order of the CI (035/AC-017.17). Without a size it asks for the state. */
  load: (token: string, size?: unknown) => Promise<LoadReply>;
  /** `by` is the address of the visitor, for the record of the actions. */
  act: (name: string, settings?: unknown, by?: string) => Promise<Reply>;
  /** Tells the owner by e-mail. It never holds the answer of the page (047/FR-007). */
  notice: (event: DeviceEvent) => void;
  file: (name: string) => string;
  /** A file of one screen, or null when this version has none with that name. */
  part: (name: string) => string | null;
  log: (text: string) => void;
};

const cookie = '__Host-xnurse-panel';
const headers = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; "
    + "connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'self'; form-action 'self'; "
    + "frame-ancestors 'none'; base-uri 'none'",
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
  late: 'O pedido passou do tempo. Tente de novo.',
  full: 'Já são dez aparelhos. Remova um antes de cadastrar outro.',
  known: 'Este aparelho já está cadastrado.',
  ended: 'Este link acabou ou já foi usado. Peça outro com "sudo xnurse-panel-link".',
};
const assets: Readonly<Record<string, string>> = {
  '/painel.css': 'text/css; charset=utf-8',
  '/painel.js': 'text/javascript; charset=utf-8',
  '/criar.js': 'text/javascript; charset=utf-8',
  '/porta.js': 'text/javascript; charset=utf-8',
  '/icone.svg': 'image/svg+xml',
};
const safe = (text: string): string => text
  .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const day = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});
const deviceRow = ({
  id, name, added, used,
}: Device): string => `<li><p><strong>${safe(name)}</strong><br><span class="subtle">Cadastrado em ${day.format(added)}. ${
  used === null ? 'Ainda não entrou' : `Entrou em ${day.format(used)}`}.</span></p>
<form method="post" action="/conta/aparelho/remover"><input type="hidden" name="id" value="${safe(id)}">
<button type="submit" aria-label="Remover ${safe(name)}">Remover</button></form></li>`;

/** The public side of the panel (035/FR-017). It has no rights here: it asks the agent. */
export default class Panel {
  readonly #ports: PanelPorts;

  readonly #hub: Hub;

  readonly #data: DataTool;

  /** The open pages, with the address of each, and the log that each reads live. */
  readonly #pages = new Map<ServerWebSocket<Client>, PageState>();

  constructor(ports: PanelPorts) {
    this.#ports = ports;
    this.#hub = new Hub((follow, seen) => ports.read(
      follow,
      seen,
      [...new Set([...this.#pages.keys()].map(({ data }) => data.real))],
    ));
    this.#data = new DataTool({
      ask: ports.data, open: (token) => ports.access.open(token, false), origin: ports.origin,
    });
  }

  readonly websocket = {
    // 048/FR-014: a message can carry 5 MB of files.
    maxPayloadLength: 8_000_000,
    perMessageDeflate: true,
    open: (socket: ServerWebSocket<Client>) => {
      this.#pages.set(socket, { tail: null, awake: true });
    },
    close: (socket: ServerWebSocket<Client>) => {
      this.#hub.leave(socket);
      this.#pages.get(socket)?.tail?.abort();
      this.#pages.delete(socket);
    },
    message: (socket: ServerWebSocket<Client>, text: string | Buffer) => (
      this.#message(socket, String(text))
    ),
  };

  async fetch(
    request: Request,
    server: Pick<Server<Client>, 'upgrade'>,
  ): Promise<Response | undefined> {
    const { pathname } = new URL(request.url);
    // A browser asks this name by itself, also for a file of the panel that names no icon.
    if (pathname === '/favicon.ico') {
      return new Response(null, { status: 301, headers: { ...headers, location: '/icone.svg' } });
    }
    if (pathname === '/carga') {
      return this.#order(request);
    }
    if (pathname.startsWith(dataBase)) {
      return this.#data.fetch(request);
    }
    const token = Panel.#token(request);
    const own = request.headers.get('origin') === this.#ports.origin;
    if (pathname === '/vivo') {
      if (!own || token === null || !this.#ports.access.open(token, false)) {
        return Panel.#answer('', 403);
      }
      const address = Panel.#address(request);
      const real = request.headers.get('x-real-ip') ?? '';
      return server.upgrade(request, { data: { token, address, real } })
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
    // A file of one screen. Its name comes from its content, so the browser may keep it.
    if (/^\/painel-[a-z\d]{8}\.js$/u.test(pathname)) {
      const text = this.#ports.part(pathname.slice(1));
      return text === null ? Panel.#answer('', 404) : Panel.#answer(text, 200, {
        'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable',
      });
    }
    if (pathname.startsWith('/flags/')) {
      const code = /^\/flags\/([a-z]{2})\.svg$/u.exec(pathname)?.[1];
      if (!code || !countryCodes.some((known) => known === code)) return Panel.#answer('', 404);
      if (!this.#ports.access.open(token, false)) return Panel.#answer('', 403);
      return Panel.#answer(this.#ports.file(`flags/${code}.svg`), 200, {
        'content-type': 'image/svg+xml', 'cache-control': 'private, max-age=86400',
      });
    }
    if (pathname === '/logs/exportar') {
      if (!this.#ports.access.open(token, true)
        || (request.headers.has('origin') && !own)
        || request.headers.get('sec-fetch-site') === 'cross-site') return Panel.#answer('', 403);
      const params = new URL(request.url).searchParams;
      const asked = LogExport.read({
        source: params.get('source'),
        find: params.get('find') ?? '',
        level: params.get('level') ?? 'all',
        ...(params.has('from') ? { from: Number(params.get('from')) } : {}),
        ...(params.has('to') ? { to: Number(params.get('to')) } : {}),
      });
      if (!asked) return Panel.#answer('O filtro de exportação não é válido.', 400);
      if (!this.#ports.logExport) return Panel.#answer('A exportação não está disponível.', 503);
      this.#ports.log('log export asked');
      const answer = await this.#ports.logExport(asked, request.signal).catch(() => null);
      if (!answer?.ok || !answer.body) return Panel.#answer('A fonte de log não respondeu.', 503);
      return new Response(answer.body, {
        headers: {
          ...headers,
          'content-type': 'text/plain; charset=utf-8',
          'content-disposition': 'attachment; filename="logs.txt"',
          'x-accel-buffering': 'no',
        },
      });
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
    if (pathname === '/entrar/pergunta') {
      return this.#told(request, access.ask(address));
    }
    if (pathname === '/entrar/rosto') {
      return this.#told(request, access.enterByDevice(address, {
        id: field('id'), client: field('cliente'), data: field('dados'), signature: field('assinatura'),
      }));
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
    if (pathname.startsWith('/conta/aparelho')) {
      return this.#device(request, pathname, token!, field);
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

  /** The devices of the owner, inside an open session (047/FR-002, FR-004). */
  async #device(
    request: Request,
    pathname: string,
    token: string,
    field: (name: string) => string,
  ): Promise<Response> {
    const { access, notice, email } = this.#ports;
    if (pathname === '/conta/aparelho/pergunta') {
      const code = field('codigo').replace(/\s/gu, '');
      return this.#told(
        request,
        await access.askDevice(Panel.#address(request), token, field('senha'), code),
        { known: access.devices.map(({ id }) => id), email: email() },
      );
    }
    if (pathname === '/conta/aparelho') {
      const status = access.addDevice(token, {
        id: field('id'), name: field('nome'), key: field('chave'), client: field('cliente'), data: field('dados'),
      });
      if (status !== 'added') {
        return this.#told(request, { status });
      }
      const { name, added: at } = access.devices.at(-1)!;
      this.#ports.log('device added');
      notice({ kind: 'added', name, at });
      return Panel.#json({ ok: true, message: '' });
    }
    if (pathname !== '/conta/aparelho/remover') {
      return Panel.#answer('', 404);
    }
    const removed = access.removeDevice(field('id'));
    if (removed) {
      this.#ports.log('device removed');
      notice({ kind: 'removed', name: removed.name, at: Date.now() });
      // A page that the device opened ends now, and not at its next word.
      this.#pages.forEach((_, socket) => {
        if (!access.open(socket.data.token, false)) {
          socket.close(4401);
        }
      });
    }
    return Panel.#answer('', 303, { location: '/conta' });
  }

  /** The same line of the log as a password, and an answer that the page of the door reads. */
  #told(request: Request, told: Asked | Entry, more: Record<string, unknown> = {}): Response {
    if (told.status === 'ask') {
      return Panel.#json({
        ok: true, message: '', question: told.question, ...more,
      });
    }
    this.#ports.log(`${new URL(request.url).pathname} ${told.status} from ${request.headers.get('x-real-ip') ?? ''}`);
    return told.status === 'open'
      ? Panel.#json({ ok: true, message: '' }, 200, { 'set-cookie': Panel.#session(told.token) })
      : Panel.#json({
        ok: false,
        message: told.status === 'refused' && new URL(request.url).pathname !== '/conta/aparelho/pergunta'
          ? 'O painel não aceitou este aparelho. Use a senha.' : refusals[told.status],
      }, 401);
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
      return Panel.#move(Panel.#session(entry.token));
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
    }, { desenho: drawing });
  }

  async #message(socket: ServerWebSocket<Client>, text: string): Promise<void> {
    const { token, real } = socket.data;
    let message: {
      type?: unknown; action?: unknown; settings?: unknown; ask?: unknown;
      id?: unknown; topics?: unknown; source?: unknown; cursor?: unknown; visible?: unknown;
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
    if (message.type === 'follow') {
      const { topics } = message;
      const followed = Array.isArray(topics)
        ? topics.filter((each): each is string => typeof each === 'string').slice(0, 40) : [];
      const page = this.#pages.get(socket);
      if (!page) return;
      page.awake = typeof message.visible === 'boolean' ? message.visible : followed.length > 0;
      if (!page.awake) {
        page.tail?.abort();
        page.tail = null;
      }
      this.#hub.follow(socket, page.awake ? followed : []);
      return;
    }
    if (message.type === 'tail') {
      this.#tail(socket, message.source, message.cursor);
      return;
    }
    if (message.type === 'ask') {
      const ask = askOf(message.ask);
      const told = ask === null ? { ok: false as const, message: 'O pedido não é válido.' }
        : await this.#tell(ask, token);
      if (this.#pages.has(socket)) {
        socket.send(JSON.stringify({ type: 'told', id: Number(message.id), told }));
      }
      return;
    }
    if (message.type !== 'action' || !isAction(message.action)) {
      return;
    }
    const { action } = message;
    const answer = (reply: Reply) => (
      socket.send(JSON.stringify({ type: 'result', action, ...reply }))
    );
    this.#ports.log(`action ${action} asked`);
    answer(await this.#ports.act(action, message.settings, real).catch(() => ({
      ok: false, message: 'O servidor não respondeu. Veja o estado antes de repetir.',
    })));
  }

  async #tell(ask: Ask, token: string): Promise<Told> {
    // The kind, and never what the owner typed.
    if (ask.kind !== 'history') {
      this.#ports.log(`ask ${ask.kind}`);
    }
    try {
      const told = await this.#ports.ask(ask);
      return ask.kind === 'data' && told.ok
        ? { ok: true, value: await this.#data.begin(token) } : told;
    } catch {
      return { ok: false, message: 'O servidor não respondeu.' };
    }
  }

  /** One log for each page. Another one, or none, ends the former. */
  #tail(socket: ServerWebSocket<Client>, source: unknown, cursor: unknown): void {
    const page = this.#pages.get(socket);
    if (!page) return;
    page.tail?.abort();
    page.tail = null;
    if (!isSource(source) || !page.awake) {
      return;
    }
    const resumed = LogCursor.read(source, cursor);
    if (!resumed.ok) {
      socket.send(JSON.stringify({
        type: 'tail-gap', source, message: 'O ponto de retomada não pertence a este log.',
      }));
      return;
    }
    const stop = new AbortController();
    page.tail = stop;
    const current = () => !stop.signal.aborted && page.awake
      && this.#pages.get(socket)?.tail === stop;
    const gap = (message: string) => {
      if (current()) socket.send(JSON.stringify({ type: 'tail-gap', source, message }));
    };
    this.#ports.tail(source, stop.signal, (lines) => {
      if (current()) {
        socket.send(JSON.stringify({ type: 'lines', source, lines }));
      }
    }, resumed.after, gap).catch(() => {
      gap('O acompanhamento foi interrompido. Consulte o histórico antes de retomar.');
    });
  }

  #account(message: string, status = 200): Response {
    const { access, email } = this.#ports;
    const rows = access.devices.map(deviceRow).join('');
    return this.#page('conta', message, status, { email: email() }, {
      aparelhos: rows === '' ? '<p class="subtle">Nenhum aparelho cadastrado.</p>' : `<ul class="devices">${rows}</ul>`,
    });
  }

  #page(
    name: string,
    message: string,
    status = 200,
    values: Record<string, string> = {},
    /** Parts that this program wrote, which go to the page as they are. */
    parts: Record<string, string> = {},
  ): Response {
    const text = this.#ports.file(`${name}.html`).replace(/\{\{(\w+)\}\}/gu, (_, key: string) => (
      parts[key] ?? safe({ mensagem: message, ...values }[key] ?? '')
    ));
    return Panel.#answer(text, status);
  }

  static #answer(body: string, status = 200, extra: Record<string, string> = {}): Response {
    return new Response(body, {
      status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers, ...extra },
    });
  }

  static #json(value: object, status = 200, extra: Record<string, string> = {}): Response {
    return Panel.#answer(JSON.stringify(value), status, { 'content-type': 'application/json', ...extra });
  }

  static #session(token: string): string {
    return `${cookie}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict`;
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
  const agent = async (target: string, method: string, body?: unknown, by = ''): Promise<unknown> => {
    const answer = await fetch(`http://agent${target}`, {
      method,
      unix: '/run/xnurse-panel/agent.sock',
      signal: AbortSignal.timeout(300_000),
      ...(by === '' ? {} : { headers: { 'x-panel-visitor': by } }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!answer.ok) {
      throw new Error(`agent: ${answer.status}`);
    }
    return answer.json();
  };
  const origin = 'https://painel.x-coach.app';
  const panel = new Panel({
    origin,
    access: new Access({
      store,
      origin,
      hash: (password) => Bun.password.hash(password),
      verify: (password, hash) => Bun.password.verify(password, hash),
      now: Date.now,
    }),
    email: () => store.account()?.email ?? '',
    // The key goes by the input: every user can read the arguments of a process.
    drawing: (text) => spawnSync('/usr/bin/qrencode', ['-t', 'SVG', '-o', '-', '-m', '2'], {
      input: text, encoding: 'utf8',
    }).stdout.replace(/^[\s\S]*?(?=<svg)/u, ''),
    read: (follow, seen, owners) => agent('/read', 'POST', { follow, seen, owners }) as ReturnType<Read>,
    logExport: (ask, signal) => fetch('http://agent/log-export', {
      method: 'POST', unix: '/run/xnurse-panel/agent.sock', body: JSON.stringify(ask), signal,
    }),
    tail: async (source, stop, onLines, after = null, onGap = () => {}) => {
      const answer = await fetch('http://agent/tail', {
        method: 'POST',
        unix: '/run/xnurse-panel/agent.sock',
        body: JSON.stringify({ source, cursor: after === null ? null : { source, id: after } }),
        signal: stop,
      });
      if (!answer.ok || !answer.body) throw new Error('The log source is unavailable.');
      let rest = '';
      const words = new TextDecoder();
      // eslint-disable-next-line no-restricted-syntax
      for await (const part of answer.body as unknown as AsyncIterable<Uint8Array>) {
        const lines = `${rest}${words.decode(part, { stream: true })}`.split('\n');
        rest = lines.pop() ?? '';
        lines.forEach((line) => {
          const message: unknown = JSON.parse(line);
          if (Array.isArray(message)) {
            onLines(message);
          } else if (message !== null && typeof message === 'object'
            && 'gap' in message && typeof message.gap === 'string') {
            onGap(message.gap);
          }
        });
      }
    },
    data: (target, request) => fetch(`http://data${target}`, {
      ...request, unix: '/run/xnurse-pg-view/http.sock',
    }),
    notice: (event) => {
      // The mail program is on this server, so a failure is short. The third one is only written.
      const tell = (tries: number): Promise<unknown> => agent('/device', 'POST', event).catch(async () => {
        if (tries === 0) {
          process.stderr.write('The notice of a device was not sent.\n');
          return null;
        }
        await Bun.sleep(60_000);
        return tell(tries - 1);
      });
      tell(2);
    },
    act: (name, settings, by) => agent(`/actions/${name}`, 'POST', settings, by) as Promise<Reply>,
    ask: (ask) => agent('/ask', 'POST', ask) as Promise<Told>,
    load: (token, size) => agent('/load', 'POST', { token, size }) as Promise<LoadReply>,
    file: (name) => readFileSync(path.join(directory, name), 'utf8'),
    part: (name) => (existsSync(path.join(directory, name)) ? readFileSync(path.join(directory, name), 'utf8') : null),
    log: (text) => { process.stdout.write(`${text}\n`); },
  });
  Bun.serve({
    hostname: '127.0.0.1',
    port: 8090,
    maxRequestBodySize: 65_536,
    fetch: (request: Request, server: Server<Client>) => panel.fetch(request, server),
    websocket: panel.websocket,
  });
}
