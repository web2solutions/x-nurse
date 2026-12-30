import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, watch, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ServerWebSocket } from 'bun';
import { codes } from '../access.ts';
import page from './page.html';

/**
 * 040/FR-030: the screens of the working tree, with hot reload, over the laboratory server of
 * test/panel-dev.sh. It answers only this computer, and it signs in by itself with the account
 * that the
 * script made. The setup installs neither this file nor its directory.
 */
const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing: start this with infra/server/test/panel-dev.sh`);
  return value;
};
const lab = { port: env('PANEL_PORT'), name: env('PANEL_SERVER'), password: env('PANEL_PASSWORD') };
const host = 'painel.x-coach.app';
const origin = `https://${host}`;
const own = Number(process.env.PANEL_DEV_PORT ?? 8099);
const panel = path.join(import.meta.dir, '..');
const root = path.join(panel, '../../..');
const work = mkdtempSync(path.join(tmpdir(), 'xnurse-panel-dev-'));
const say = (text: string) => { process.stdout.write(`${text}\n`); };
const tls = { rejectUnauthorized: false, serverName: host };

const toLab = (target: string, request: RequestInit = {}) => {
  const headers = new Headers(request.headers);
  headers.set('host', host);
  headers.set('origin', origin);
  headers.delete('accept-encoding');
  return fetch(`https://127.0.0.1:${lab.port}${target}`, {
    ...request, headers, tls, redirect: 'manual',
  });
};
const send = (target: string, fields: Record<string, string>) => (
  toLab(target, { method: 'POST', body: new URLSearchParams(fields) }));
const cookieOf = (answer: Response): string => {
  const cookie = answer.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error(`the panel of the laboratory refused the entry: ${answer.status}`);
  return cookie;
};

// The key of the account of the laboratory, so that this program can start again over the same
// server.
const account = env('PANEL_ACCOUNT');
let secret = existsSync(account) ? readFileSync(account, 'utf8') : '';
async function create(): Promise<string> {
  const again = { nova: lab.password, repetida: lab.password };
  const answer = await send('/criar', { link: new URL(env('PANEL_LINK')).hash.slice(1), ...again });
  const text = await answer.text();
  const passo = /name="passo"[^>]*value="([^"]+)"/u.exec(text)?.[1];
  secret = (/<code[^>]*>([^<]+)<\/code>/u.exec(text)?.[1] ?? '').replaceAll(' ', '');
  if (!passo || !secret) throw new Error(`the account of the laboratory was not made: ${answer.status}`);
  writeFileSync(account, secret, { mode: 0o600 });
  return cookieOf(await send('/celular', { passo, codigo: await codes.code(secret, new Date()) }));
}
async function enter(): Promise<string> {
  // A code is good only once, so a second entry in the same half minute uses the next one.
  const next = new Date(Date.now() + 30_000);
  return cookieOf(await send('/entrar', {
    email: 'owner@example.test', senha: lab.password, codigo: await codes.code(secret, next),
  }));
}
let session = secret === '' ? await create() : await enter();
/** Two pages that open together share one entry, because each code is good only once. */
let entry: Promise<string> | null = null;
const renew = () => {
  entry ??= enter().finally(() => { entry = null; });
  return entry;
};
const isOpen = async () => (await (await toLab('/', { headers: { cookie: session } })).text()).includes('id="painel"');

const readers = new Set<ReadableStreamDefaultController<string>>();
const css = path.join(work, 'painel.css');
function styles(): void {
  const made = spawnSync('bun', [path.join(panel, 'client/styles.ts'), css, root], { encoding: 'utf8' });
  if (made.status !== 0) {
    say(made.stderr);
    return;
  }
  readers.forEach((reader) => reader.enqueue('data: new\n\n'));
}
/** Builds a program of the server as the setup does, and restarts it in the laboratory. */
function program(name: 'panel' | 'agent' | 'outside'): void {
  const file = path.join(work, `${name}.js`);
  const made = spawnSync('bun', [
    'build', `panel/${name}.ts`, '--minify-syntax', '--target', 'bun', '--outfile', file,
  ], { cwd: path.join(panel, '..'), encoding: 'utf8' });
  if (made.status !== 0) {
    say(made.stderr);
    return;
  }
  execFileSync('docker', ['cp', '-q', file, `${lab.name}:/usr/local/lib/xnurse/panel/${name}.js`]);
}
function programs(): void {
  (['panel', 'agent', 'outside'] as const).forEach(program);
  execFileSync('docker', ['exec', lab.name, 'bash', '-c',
    'chmod 644 /usr/local/lib/xnurse/panel/*.js && systemctl restart xnurse-panel-agent xnurse-panel-outside xnurse-panel']);
  say('the programs of the laboratory are new');
}
const later = (run: () => void) => {
  let timer: Timer | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  };
};
styles();
const newStyles = later(styles);
const newPrograms = later(programs);
watch(path.join(panel, 'client'), { recursive: true }, newStyles);
watch(path.join(root, 'packages/ui/src/components/kit'), newStyles);
watch(panel, (_, file) => {
  if (file?.endsWith('.ts') && !file.endsWith('.test.ts')) newPrograms();
});

type Data = { lab: WebSocket | null; waiting: string[] };
const local = (request: Request) => ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname);

Bun.serve<Data, string>({
  hostname: '127.0.0.1',
  port: own,
  idleTimeout: 0,
  development: { hmr: true, console: true },
  routes: {
    '/': page,
    '/painel.css': () => new Response(Bun.file(css), { headers: { 'cache-control': 'no-store' } }),
    '/estilos': () => {
      let reader: ReadableStreamDefaultController<string>;
      return new Response(new ReadableStream<string>({
        start: (controller) => {
          reader = controller;
          readers.add(reader);
        },
        cancel: () => { readers.delete(reader); },
      }), { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
    },
  },
  async fetch(request, server) {
    if (!local(request)) return new Response('', { status: 403 });
    const { pathname, search } = new URL(request.url);
    if (pathname === '/vivo') {
      // Another page of this browser must not reach the laboratory.
      if (request.headers.get('origin') !== `http://localhost:${own}`) return new Response('', { status: 403 });
      if (!await isOpen()) session = await renew();
      return server.upgrade(request, { data: { lab: null, waiting: [] } }) ? undefined : new Response('', { status: 400 });
    }
    const headers = new Headers(request.headers);
    headers.set('cookie', session);
    const answer = await toLab(`${pathname}${search}`, {
      method: request.method,
      headers,
      ...(request.body
        ? { body: await request.arrayBuffer() }
        : {}),
    });
    const given = new Headers(answer.headers);
    ['content-encoding', 'content-length', 'strict-transport-security', 'set-cookie'].forEach((name) => given.delete(name));
    return new Response(answer.body, { status: answer.status, headers: given });
  },
  websocket: {
    open(socket: ServerWebSocket<Data>) {
      const upstream = new WebSocket(`wss://127.0.0.1:${lab.port}/vivo`, {
        headers: { host, origin, cookie: session }, tls,
      } as unknown as string[]);
      // eslint-disable-next-line no-param-reassign
      socket.data.lab = upstream;
      upstream.addEventListener('open', () => socket.data.waiting.splice(0).forEach((text) => upstream.send(text)));
      upstream.addEventListener('message', ({ data }) => { socket.send(String(data)); });
      upstream.addEventListener('close', ({ code }) => socket.close(code === 4401 ? 4401 : 1000));
      upstream.addEventListener('error', () => socket.close(1000));
    },
    message(socket: ServerWebSocket<Data>, text) {
      if (socket.data.lab?.readyState === WebSocket.OPEN) socket.data.lab.send(String(text));
      else socket.data.waiting.push(String(text));
    },
    close(socket: ServerWebSocket<Data>) { socket.data.lab?.close(); },
  },
});
say(`the panel is on http://localhost:${own}`);
