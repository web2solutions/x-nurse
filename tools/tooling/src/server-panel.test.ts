import {
  describe, expect, it,
} from 'bun:test';
import { createHash } from 'node:crypto';
import {
  mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
// eslint-disable-next-line import/no-relative-packages
import TotpVerifier from '../../../packages/domain/src/totp.ts';
import {
  adviceOf, databaseProblems, nginxProblems, reasonOf, serverProblems, suggestionsOf,
} from '../../../infra/server/panel/advice.ts';
import Access, {
  codes, visitor, type Account, type Invite,
} from '../../../infra/server/panel/access.ts';
import {
  actionNames, commands, delayedActions, isAction,
} from '../../../infra/server/panel/actions.ts';
import { translate } from '../../../infra/server/panel/client/release-words.ts';
import { appsOf, servicesOf } from '../../../infra/server/panel/client/states.ts';
import { cacheView, pagesView } from '../../../infra/server/panel/site.ts';
import {
  databaseView, query, readBackups, type Reading,
} from '../../../infra/server/panel/database.ts';
import Hub from '../../../infra/server/panel/hub.ts';
import {
  coreUse, diskUse, memoryUse, processView, type Snapshot,
} from '../../../infra/server/panel/metrics.ts';
import { readStatus } from '../../../infra/server/panel/nginx.ts';
import { readUnits } from '../../../infra/server/panel/services.ts';
import {
  defaultsOf, fields as values, onlyValid, problemOf, render, siteNames, topics,
} from '../../../infra/server/panel/nginx-settings.ts';
import Panel, { type PanelPorts } from '../../../infra/server/panel/panel.ts';
import LogExport from '../../../infra/server/panel/log-export.ts';
import {
  queriesView, shapeOf, statements, subjectOf,
} from '../../../infra/server/panel/queries.ts';
import { readLines, readSteps } from '../../../infra/server/panel/release.ts';
import FileStore from '../../../infra/server/panel/store.ts';
import TrafficLog, { readRequest } from '../../../infra/server/panel/traffic.ts';
import type {
  NginxView, QueryView, Traffic,
} from '../../../infra/server/panel/views.ts';

const origin = 'https://painel.x-coach.app';
const minute = 60_000;

const email = 'owner@example.test';
const password = 'correct horse battery';

function door() {
  const world = {
    now: 1_800_000_000_000,
    step: 0,
    invite: null as Invite | null,
    account: {
      email, passwordHash: `hash of ${password}`, secret: TotpVerifier.generateSecret(),
    } as Account | null,
  };
  const access = new Access({
    store: {
      account: () => world.account,
      save: (account) => { world.account = account; },
      invite: () => world.invite,
      forgetInvite: () => { world.invite = null; },
      step: () => world.step,
      saveStep: (step) => { world.step = step; },
      devices: () => [],
      saveDevices: () => {},
    },
    origin,
    hash: async (text) => `hash of ${text}`,
    verify: async (text, hash) => hash === `hash of ${text}`,
    now: () => world.now,
  });
  const code = (secret = world.account?.secret ?? '') => codes.code(secret, new Date(world.now));
  const enter = async (address = '203.0.113.1') => (
    access.enter(address, email, password, await code()));
  const invite = (token: string) => {
    world.invite = {
      email, token: createHash('sha256').update(token).digest('hex'), until: world.now + 60 * minute,
    };
  };
  return {
    world, access, code, enter, invite,
  };
}

describe('entry of the panel (035/AC-017.1, AC-017.2)', () => {
  it('opens with e-mail, password, and code, and refuses each one alone', async () => {
    const { access, code, enter } = door();
    expect((await access.enter('a', email, 'wrong', await code())).status).toBe('refused');
    expect((await access.enter('a', email, password, '000')).status).toBe('refused');
    expect((await access.enter('a', 'other@example.test', password, await code())).status)
      .toBe('refused');
    const entry = await enter();
    expect(entry.status).toBe('open');
    expect(access.open(entry.status === 'open' ? entry.token : null, true)).toBe(true);
    expect(access.open('another', true)).toBe(false);
  });

  it('accepts each code once', async () => {
    const { world, enter } = door();
    expect((await enter()).status).toBe('open');
    expect((await enter()).status).toBe('refused');
    world.now += 30_000;
    expect((await enter()).status).toBe('open');
    expect((await enter()).status).toBe('refused');
  });

  it('does not open without an account', async () => {
    const { world, enter } = door();
    world.account = null;
    expect(await enter()).toEqual({ status: 'unset' });
  });

  it('closes an address after five errors for fifteen minutes, and no other address', async () => {
    const { world, access, enter } = door();
    const wrong = () => access.enter('203.0.113.1', email, 'wrong', '000000');
    expect((await wrong()).status).toBe('refused');
    await wrong();
    await wrong();
    await wrong();
    expect((await wrong()).status).toBe('locked');
    expect((await enter()).status).toBe('locked');
    expect((await enter('203.0.113.2')).status).toBe('open');
    world.now += 15 * minute + 1;
    expect((await enter()).status).toBe('open');
  });

  it('ends a session that nobody uses, a long one, and all after a new password', async () => {
    const { world, access, enter } = door();
    const token = async () => {
      world.now += minute;
      const entry = await enter();
      return entry.status === 'open' ? entry.token : '';
    };
    const idle = await token();
    world.now += 29 * minute;
    expect(access.open(idle, false)).toBe(true);
    world.now += 2 * minute;
    expect(access.open(idle, true)).toBe(false);

    const long = await token();
    Array.from({ length: 24 }).forEach(() => {
      world.now += 30 * minute;
      expect(access.open(long, true)).toBe(true);
    });
    world.now += minute;
    expect(access.open(long, true)).toBe(false);

    const former = await token();
    world.account = { ...world.account!, passwordHash: 'new' };
    expect(access.open(former, true)).toBe(false);
  });

  it('creates the account by a link that is used once, and only with the code of the phone', async () => {
    const {
      world, access, code, invite,
    } = door();
    world.account = null;
    expect((await access.create('a', 'token', password, password)).status).toBe('ended');
    invite('token');
    expect((await access.create('a', 'other', password, password)).status).toBe('ended');
    expect((await access.create('a', 'token', 'short', 'short')).status).toBe('short');
    expect((await access.create('a', 'token', 'aaaaaaaaaaaaaaaaaa', '')).status).toBe('short');
    expect((await access.create('a', 'token', password, 'other')).status).toBe('different');
    const pairing = await access.create('a', 'token', password, password);
    if (pairing.status !== 'pair') throw new Error('expected a phone to pair');
    expect(world.account).toBeNull();
    expect((await access.pair('a', pairing.ticket, '000000')).status).toBe('pair');
    expect(world.account).toBeNull();
    const entry = await access.pair('a', pairing.ticket, await code(pairing.secret));
    expect(entry.status).toBe('open');
    expect(world.account).toMatchObject({ email, passwordHash: `hash of ${password}` });
    expect((await access.pair('a', pairing.ticket, await code())).status).toBe('ended');
    expect((await access.create('a', 'token', password, password)).status).toBe('ended');
  });

  it('refuses an old link, and one that a newer link replaced', async () => {
    const {
      world, access, code, invite,
    } = door();
    invite('first');
    const pairing = await access.create('a', 'first', password, password);
    if (pairing.status !== 'pair') throw new Error('expected a phone to pair');
    invite('second');
    const former = world.account;
    expect((await access.pair('a', pairing.ticket, await code(pairing.secret))).status).toBe('ended');
    expect(world.account).toBe(former);
    world.now += 61 * minute;
    expect((await access.create('a', 'second', password, password)).status).toBe('ended');
  });

  it('changes e-mail and password with the present ones, and ends the other sessions', async () => {
    const {
      world, access, code, enter,
    } = door();
    const entry = await enter();
    const other = entry.status === 'open' ? entry.token : '';
    const change = async (input: object) => {
      world.now += minute;
      return access.change('a', {
        email: 'New@Example.test',
        password: '',
        again: '',
        current: password,
        code: await code(),
        ...input,
      });
    };
    expect((await change({ email: 'no address' })).status).toBe('email');
    expect((await change({ password: 'short', again: 'short' })).status).toBe('short');
    expect((await change({ current: 'wrong' })).status).toBe('refused');
    expect(access.open(other, true)).toBe(true);
    const changed = await change({ password: 'another long password', again: 'another long password' });
    expect(changed.status).toBe('open');
    expect(world.account).toMatchObject({
      email: 'new@example.test', passwordHash: 'hash of another long password',
    });
    expect(access.open(other, true)).toBe(false);
    expect(access.open(changed.status === 'open' ? changed.token : '', true)).toBe(true);
  });

  it('changes the phone only after a code of the new one', async () => {
    const { world, access, code } = door();
    const former = world.account!.secret;
    expect((await access.changePhone('a', 'wrong', await code())).status).toBe('refused');
    const pairing = await access.changePhone('a', password, await code());
    if (pairing.status !== 'pair') throw new Error('expected a phone to pair');
    expect(world.account!.secret).toBe(former);
    world.now += minute;
    expect((await access.pair('a', pairing.ticket, await code(pairing.secret))).status).toBe('open');
    expect(world.account!.secret).toBe(pairing.secret);
  });

  it('keeps its files for its own user only', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'xn-panel-'));
    const store = new FileStore(directory);
    expect([store.account(), store.invite(), store.step()]).toEqual([null, null, 0]);
    store.save({ email, passwordHash: 'hash', secret: 'key' });
    store.saveStep(7);
    store.forgetInvite();
    expect(store.account()?.email).toBe(email);
    expect(new FileStore(directory).step()).toBe(7);
    expect(readFileSync(path.join(directory, 'account.json'), 'utf8')).toContain('hash');
    rmSync(directory, { recursive: true });
  });

  it('counts an IPv6 visitor by its network', () => {
    expect(visitor('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(visitor('2001:db8::6')).toBe('2001:db8:0:0');
    expect(visitor('::1')).toBe('0:0:0:0');
    expect(visitor('203.0.113.1')).toBe('203.0.113.1');
  });
});

describe('requests to the panel (035/AC-017.1, AC-017.3)', () => {
  const setup = (logExport?: PanelPorts['logExport']) => {
    const around = door();
    const asked: string[] = [];
    const orders: unknown[] = [];
    const logs: string[] = [];
    const panel = new Panel({
      origin,
      access: around.access,
      email: () => around.world.account?.email ?? '',
      drawing: (text) => `<svg>${text.length}</svg>`,
      notice: () => {},
      read: async () => ({ at: 1, changed: {} }),
      act: async (name) => { asked.push(name); return { ok: true, message: '' }; },
      ask: async (ask) => ({ ok: true, value: ask.kind }),
      ...(logExport ? { logExport } : {}),
      tail: async (source, _stop, onLines) => { onLines([source]); },
      data: async (target) => new Response(target, { headers: { 'content-type': 'text/plain' } }),
      load: async (token, size) => {
        orders.push([token, size]);
        return token === 'right' ? { status: size === undefined ? 200 : 202, message: '', load: null }
          : { status: 403, message: 'refused', load: null };
      },
      part: (name) => (name === 'painel-0a1b2c3d.js' ? 'export {};' : null),
      file: (name) => `${name} {{mensagem}}|{{link}}{{email}}{{passo}}{{desenho}}`,
      log: (text) => { logs.push(text); },
    });
    const upgraded: unknown[] = [];
    const call = (target: string, init: RequestInit = {}) => panel.fetch(
      new Request(`${origin}${target}`, init),
      { upgrade: (_request, options) => { upgraded.push(options); return true; } },
    );
    const signIn = async (from = origin) => call('/entrar', {
      method: 'POST',
      headers: { origin: from, 'x-real-ip': '203.0.113.9' },
      body: new URLSearchParams({ email, senha: password, codigo: await around.code() }).toString(),
    });
    return {
      ...around, panel, asked, orders, logs, upgraded, call, signIn,
    };
  };

  it('040/AC-020.1 serves only local allowlisted flags through the owner session', async () => {
    const { call, signIn } = setup();
    expect((await call('/flags/br.svg'))?.status).toBe(403);
    const entry = await signIn();
    const cookie = entry?.headers.get('set-cookie')?.split(';')[0] ?? '';
    const flag = await call('/flags/br.svg', { headers: { cookie } });
    expect(flag?.status).toBe(200);
    expect(flag?.headers.get('content-type')).toBe('image/svg+xml');
    expect(await flag?.text()).toStartWith('flags/br.svg');
    expect((await call('/flags/zz.svg', { headers: { cookie } }))?.status).toBe(404);
    expect((await call('/flags/br.svg/extra', { headers: { cookie } }))?.status).toBe(404);
    expect((await call('/flags/%2e%2e/panel.ts', { headers: { cookie } }))?.status).toBe(404);
  });

  it('040/T-020 streams a complete redacted export only through the owner session', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'panel-export-http-'));
    try {
      const file = path.join(directory, 'database.log');
      const at = new Date().toISOString().replace('T', ' ').slice(0, 19);
      writeFileSync(file, `${at} needle password=do-not-export\n`);
      const exporter = new LogExport({ database: file });
      let asked = 0;
      const { call, signIn } = setup(async (filter, stop) => {
        asked += 1;
        return new Response(await exporter.stream(filter, stop));
      });
      expect((await call('/logs/exportar?source=database'))?.status).toBe(403);
      expect(asked).toBe(0);
      const entry = await signIn();
      const cookie = entry?.headers.get('set-cookie')?.split(';')[0] ?? '';
      expect((await call('/logs/exportar?source=unknown', { headers: { cookie } }))?.status).toBe(400);
      expect((await call('/logs/exportar?source=database', {
        headers: { cookie, origin: 'https://other.example' },
      }))?.status).toBe(403);
      expect(asked).toBe(0);
      const answer = await call('/logs/exportar?source=database&find=needle', { headers: { cookie } });
      expect(answer?.headers.get('content-disposition')).toBe('attachment; filename="logs.txt"');
      expect(answer?.headers.get('cache-control')).toBe('no-store');
      const text = await answer?.text();
      expect(text).toContain('needle');
      expect(text).toContain('Exportação concluída');
      expect(text).not.toContain('do-not-export');
      expect(asked).toBe(1);
    } finally { rmSync(directory, { recursive: true }); }
  });

  it('035/AC-017.17: takes an order of the CI without a session, and only with an identity', async () => {
    const { call, orders, logs } = setup();
    const send = (method: string, token?: string, body?: string) => call('/carga', {
      method, body: body ?? null, headers: { 'x-real-ip': '203.0.113.9', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    expect((await send('POST', undefined, '{}'))!.status).toBe(401);
    expect((await send('DELETE', 'right'))!.status).toBe(405);
    expect(orders).toEqual([]);
    expect((await send('POST', 'right', '{"visitors":40}'))!.status).toBe(202);
    expect((await send('POST', 'right', 'null'))!.status).toBe(202);
    expect((await send('GET', 'right'))!.status).toBe(200);
    expect((await send('GET', 'wrong'))!.status).toBe(403);
    // What is no size never passes for a question about the state.
    expect(orders).toEqual([['right', { visitors: 40 }], ['right', false], ['right', undefined], ['wrong', undefined]]);
    expect(logs).toEqual([
      '/carga 202 from 203.0.113.9', '/carga 202 from 203.0.113.9', '/carga refused from 203.0.113.9',
    ]);
  });

  it('shows only the door without a session, and the panel after it', async () => {
    const { call, signIn } = setup();
    expect(await (await call('/'))!.text()).toStartWith('entrar.html');
    expect((await call('/painel.html'))!.status).toBe(404);
    // 040/AC-023.5: a file of one screen, by the exact form of its name.
    const part = (await call('/painel-0a1b2c3d.js'))!;
    expect([part.status, part.headers.get('cache-control')]).toEqual([200, 'public, max-age=31536000, immutable']);
    expect((await call('/painel-ffffffff.js'))!.status).toBe(404);
    expect((await call('/painel-../../x.js'))!.status).toBe(404);
    const entry = await signIn();
    expect(entry!.status).toBe(303);
    const cookie = entry!.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^__Host-xnurse-panel=\S+; Path=\/; Secure; HttpOnly; SameSite=Strict$/u);
    const page = await call('/', { headers: { cookie: cookie.split(';')[0]! } });
    expect(await page!.text()).toStartWith('painel.html');
    expect(page!.headers.get('content-security-policy')).toContain("default-src 'none'");
    await call('/sair', { method: 'POST', headers: { cookie: cookie.split(';')[0]!, origin } });
    const after = await call('/', { headers: { cookie: cookie.split(';')[0]! } });
    expect(await after!.text()).toStartWith('entrar.html');
  });

  it('refuses another origin, and a stream without a session', async () => {
    const { call, signIn, upgraded } = setup();
    expect((await signIn('https://example.com'))!.status).toBe(403);
    expect((await call('/vivo', { headers: { origin } }))!.status).toBe(403);
    const cookie = (await signIn())!.headers.get('set-cookie')!.split(';')[0]!;
    const foreign = await call('/vivo', { headers: { cookie, origin: 'https://example.com' } });
    expect(foreign!.status).toBe(403);
    expect(upgraded).toHaveLength(0);
    expect(await call('/vivo', { headers: { cookie, origin } })).toBeUndefined();
    expect(upgraded).toHaveLength(1);
  });

  it('writes the address that fail2ban reads, and never what was typed', async () => {
    const { call, logs } = setup();
    const answer = await call('/entrar', {
      method: 'POST',
      headers: { origin, 'x-real-ip': '203.0.113.9' },
      body: 'senha=typed&codigo=123456',
    });
    expect(answer!.status).toBe(401);
    expect(logs).toEqual(['/entrar refused from 203.0.113.9']);
  });

  it('leads from the link to the phone and to the panel, and shows the account page', async () => {
    const { world, call, invite } = setup();
    world.account = null;
    invite('token');
    const post = (target: string, fields: Record<string, string>, cookie = '') => call(target, {
      method: 'POST', headers: { origin, cookie }, body: new URLSearchParams(fields).toString(),
    });
    expect(await (await call('/criar'))!.text()).toStartWith('criar.html');
    const wrong = await post('/criar', { link: '"><b>', nova: password, repetida: password });
    expect(await wrong!.text()).toContain('&quot;>&lt;b>');
    const pairing = await post('/criar', { link: 'token', nova: password, repetida: password });
    const ticket = /\|([\w-]{43})<svg>/u.exec(await pairing!.text())![1]!;
    expect((await post('/celular', { passo: ticket, codigo: '000000' }))!.status).toBe(200);
    expect((await post('/conta', {}))!.status).toBe(401);
    expect((await post('/celular', { passo: 'other', codigo: '000000' }))!.status).toBe(400);
  });

  it('shows the account to who entered, and changes it', async () => {
    const {
      world, call, signIn, code,
    } = setup();
    expect(await (await call('/conta'))!.text()).toStartWith('entrar.html');
    const cookie = (await signIn())!.headers.get('set-cookie')!.split(';')[0]!;
    expect(await (await call('/conta', { headers: { cookie } }))!.text()).toContain(email);
    const post = async (target: string, fields: Record<string, string>) => {
      world.now += minute;
      return call(target, {
        method: 'POST',
        headers: { origin, cookie },
        body: new URLSearchParams({ senha: password, codigo: await code(), ...fields }).toString(),
      });
    };
    expect((await post('/conta', { email: 'wrong' }))!.status).toBe(400);
    expect(await (await post('/conta/celular', {}))!.text()).toStartWith('celular.html');
    expect((await post('/conta/other', {}))!.status).toBe(404);
    expect((await post('/conta', { email: 'new@example.test' }))!.status).toBe(303);
    expect(world.account!.email).toBe('new@example.test');
    expect((await call('/', { method: 'PUT' }))!.status).toBe(405);
  });

  it('040/FR-027 — runs a named action without a new code, refuses any other name, and closes an ended session', async () => {
    const {
      logs, world, enter, panel, asked,
    } = setup();
    const entry = await enter();
    const sent: string[] = [];
    const closed: number[] = [];
    const socket = {
      data: { token: entry.status === 'open' ? entry.token : '', address: '203.0.113.9' },
      send: (text: string) => { sent.push(text); return 0; },
      close: (reason: number) => { closed.push(reason); },
    } as unknown as Parameters<typeof panel.websocket.message>[0];
    const send = (message: object) => panel.websocket.message(socket, JSON.stringify(message));
    await send({ type: 'action', action: 'reload-api' });
    await send({ type: 'action', action: 'reboot; rm' });
    await panel.websocket.message(socket, 'null');
    expect(asked).toEqual(['reload-api']);
    world.now += minute;
    await send({ type: 'action', action: 'stop-api' });
    expect(asked).toEqual(['reload-api', 'stop-api']);
    const results = sent.map((text) => (JSON.parse(text) as { ok: boolean }).ok);
    // A name that is not in the list gets no answer at all.
    expect(results).toEqual([true, true]);
    panel.websocket.open(socket);
    await send({
      type: 'ask',
      id: 7,
      ask: {
        kind: 'log', source: 'api', find: 'Ana', level: 'all', before: null, around: null,
      },
    });
    await send({ type: 'ask', id: 8, ask: { kind: 'drop' } });
    await send({ type: 'ask', id: 9, ask: { kind: 'data' } });
    await send({ type: 'tail', source: 'nginx' });
    await send({ type: 'tail', source: '/etc/passwd' });
    const told = sent.slice(-4).map((text) => JSON.parse(text) as { told?: { value?: string } });
    expect(told).toEqual([
      { type: 'told', id: 7, told: { ok: true, value: 'log' } },
      { type: 'told', id: 8, told: { ok: false, message: 'O pedido não é válido.' } },
      { type: 'told', id: 9, told: { ok: true, value: expect.stringMatching(/^\/dados\/[\da-f]{48}\/$/u) } },
      { type: 'lines', source: 'nginx', lines: ['nginx'] },
    ] as unknown as typeof told);
    expect(logs.join()).not.toContain('Ana');
    const frame = told[2]!.told!.value!;
    const data = await panel.fetch(new Request(`${origin}${frame}api/schemas`), { upgrade: () => false });
    expect(await data!.text()).toBe('/dados/api/schemas');
    world.now += 31 * minute;
    await send({ type: 'alive' });
    expect(closed).toEqual([4401]);
    // The address of the data tool ends with the session (040/AC-008.2).
    expect((await panel.fetch(new Request(`${origin}${frame}`), { upgrade: () => false }))!.status).toBe(404);
  });
});

describe('actions and measures (035/AC-017.3 to AC-017.5)', () => {
  it('knows a closed list, and never restarts by PM2', () => {
    expect(['stop-api', 'stop-site', 'return'].every((name) => (
      (delayedActions as readonly string[]).includes(name)))).toBe(true);
    expect(isAction('restart')).toBe(false);
    expect(isAction(undefined)).toBe(false);
    Object.values(commands).flat().forEach(([program]) => expect(program).toStartWith('/'));
    // The rest is done by the agent itself, without a command of the system.
    expect(actionNames.filter((name) => !(name in commands)))
      .toEqual(['load-start', 'ci-start', 'origin-close', 'origin-open', 'mail-reply', 'mail-send', 'mail-change', 'mail-admin']);
    expect(commands['reload-site'][0]!.slice(-3)).toEqual([
      '/usr/local/lib/xnurse/instances.sh', 'reload', 'site',
    ]);
    // The API restarts while the owner keeps the site stopped (035/AC-016.5).
    expect(commands['reload-api'][1]).toEqual(['/usr/local/lib/xnurse/instances.sh', 'check', 'api']);
  });

  it('takes no secret from the environment of a process', () => {
    const view = processView('api', {
      name: 'api',
      pm_id: 1,
      pid: 42,
      monit: { cpu: 3, memory: 1024 },
      pm2_env: {
        status: 'online', restart_time: 2, pm_uptime: 5, DATABASE_URL: 'postgres://secret', env: { KEY: 'secret' },
      },
    });
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(view).toMatchObject({
      service: 'api', pid: 42, status: 'online', cpuPercent: 3, memoryBytes: 1024, restarts: 2,
    });
    expect(processView('api', null).status).toBe('unknown');
  });

  it('reads memory, disk, and cores', () => {
    expect(memoryUse('MemTotal:  4000 kB\nMemFree: 100 kB\nMemAvailable:  3000 kB\n'))
      .toEqual({ totalBytes: 4_096_000, usedBytes: 1_024_000, cacheBytes: 2_969_600 });
    expect(diskUse('rchar: 9\nread_bytes: 4096\nwrite_bytes: 8192\n'))
      .toEqual({ readBytes: 4096, writeBytes: 8192 });
    expect(diskUse('')).toEqual({ readBytes: null, writeBytes: null });
    const core = (user: number, idle: number) => ({
      times: {
        user, nice: 0, sys: 0, idle, irq: 0,
      },
    });
    expect(coreUse([core(0, 0), core(5, 5)], [core(25, 75), core(5, 5)])).toEqual([25, 0]);
    expect(coreUse([], [core(1, 1)])).toEqual([]);
  });

  it('reads once for every page, sends only what changed, and nothing without a page (040/AC-001.3)', async () => {
    const asked: string[][] = [];
    let version = 1;
    const hub = new Hub(async (follow, seen) => {
      asked.push(follow);
      return { at: 5, changed: seen.host === version ? {} : { host: { version, value: version } } };
    });
    await Bun.sleep(20);
    expect(asked).toEqual([]);
    const sent: unknown[] = [];
    const pages = [1, 2].map(() => ({ send: (text: string) => { sent.push(JSON.parse(text)); } }));
    pages.forEach((page) => hub.follow(page, ['host']));
    await Bun.sleep(20);
    const state = { type: 'state', at: 5, topics: { host: 1 } };
    expect([asked, sent]).toEqual([[['host']], [state, state]]);
    await Bun.sleep(1100);
    expect([asked.length, sent.length]).toEqual([2, 2]);
    hub.follow(pages[0]!, []);
    version = 2;
    await Bun.sleep(1100);
    expect(sent.slice(2)).toEqual([{ ...state, topics: { host: 2 } }]);
    pages.forEach((page) => hub.leave(page));
    await Bun.sleep(1100);
    const after = asked.length;
    await Bun.sleep(1100);
    expect(asked).toHaveLength(after);
  });

  it('tells the pages once that the server does not answer', async () => {
    const hub = new Hub(async () => { throw new Error('no agent'); });
    const sent: string[] = [];
    const page = { send: (text: string) => { sent.push(text); } };
    hub.follow(page, ['host']);
    await Bun.sleep(1100);
    hub.leave(page);
    expect(sent).toEqual(['{"type":"unavailable"}']);
  });
});

describe('releases, database, and nginx (035/AC-017.6 to AC-017.9)', () => {
  const file = (name: string) => (
    readFileSync(path.join(import.meta.dir, `../../../infra/server/files/nginx/${name}.conf`), 'utf8'));
  const names = ['xnurse-limits', 'xnurse-server', 'xnurse-proxy', 'xnurse-upstreams',
    ...Object.values(siteNames)];

  it('changes nothing in the files of nginx with the values of the repository', () => {
    const defaults = defaultsOf(file);
    expect(Object.keys(defaults)).toHaveLength(values.length + 3);
    expect(problemOf(defaults)).toBeNull();
    names.forEach((name) => {
      expect(render(name, file(name), {})).toBe(file(name));
      expect(render(name, file(name), defaults)).toBe(file(name));
    });
  });

  it('puts each value in its place, and only there', () => {
    values.forEach(({ key, file: name, most }) => {
      const text = render(name, file(name), { [key]: most });
      expect(defaultsOf((each) => (each === name ? text : file(each)))).toEqual({
        ...defaultsOf(file), [key]: most,
      });
    });
    expect(render(siteNames.api, file(siteNames.api), { 'api.burst': 90 }).match(/burst=90 /gu))
      .toHaveLength(4);
  });

  it('closes one name for maintenance, and never the panel', () => {
    const site = render(siteNames.site, file(siteNames.site), { 'site.maintenance': true });
    expect(site.match(/return 503;/gu)).toHaveLength(1);
    expect(render(siteNames.api, file(siteNames.api), { 'site.maintenance': true }))
      .toBe(file(siteNames.api));
    expect(problemOf({ 'panel.maintenance': true })).not.toBeNull();
  });

  it('gives the files of the screens a quota of their own (040/AC-023.5)', () => {
    const [, rule = ''] = /location ~ "([^"]+)" \{[^}]*zone=panel_assets burst=300 /u
      .exec(file(siteNames.panel)) ?? [];
    // The connections of the files are counted apart, by the same names.
    const counted = `"~^painel\\.x-coach\\.app${rule.slice(1)}" $visitor;`;
    expect(file('xnurse-limits')).toContain(counted);
    expect(file('xnurse-server')).toContain('limit_conn files 300;');
    expect(file(siteNames.panel)).not.toContain('limit_conn ');
    const assets = new RegExp(rule, 'u');
    ['/painel.js', '/painel.css', '/painel-0a1b2c3d.js', '/criar.js', '/porta.js', '/icone.svg', '/flags/br.svg']
      .forEach((name) => expect(assets.test(name), name).toBe(true));
    ['/', '/vivo', '/painel-0a1b2c3d.js.map', '/painel-../x.js', '/painel-0a1b.js']
      .forEach((name) => expect(assets.test(name), name).toBe(false));
  });

  it('refuses text, other names, and numbers outside the limits', () => {
    const wrong: unknown[] = [
      null, [], 'text', { 'general.size': '1m; include /etc/shadow' }, { 'general.size': 0 },
      { 'general.size': 1.5 }, { 'general.size': 9 }, { 'general.other': 1 },
      { 'site.maintenance': 'yes' }, { 'general.size': null }, { 'general.entry': true },
    ];
    wrong.forEach((settings) => expect(problemOf(settings)).not.toBeNull());
    expect(onlyValid({ 'general.size': 2, old: 1, 'api.burst': 'x' })).toEqual({ 'general.size': 2 });
    expect(onlyValid(null)).toEqual({});
  });

  it('adds the requests of the log by name, without the address of a visitor', () => {
    const log = new TrafficLog('unused');
    const at = Date.parse('2026-12-27T11:02:30Z');
    const line = (host: string, status: number, seconds: string, time = '11:02:00') => (
      `203.0.113.9 [27/Dec/2026:${time} +0000] ${host} "GET /a "b" c" ${status} 100 ${seconds}\n`);
    const text = line('x-coach.app', 200, '0.100') + line('x-coach.app', 429, '0.000')
      + line('x-coach.app', 404, '0.100') + line('x-coach.app', 502, '2.200')
      + line('painel.x-coach.app', 101, '900.000') + line('x-coach.app', 200, '9.000', '10:40:00')
      + line('other.example', 200, '1.000');
    log.add(text.slice(0, 90));
    log.add(`${text.slice(90)}not a line\n`);
    expect(log.of('x-coach.app', at)).toEqual({
      requests: 4,
      limited: 1,
      entryLimited: 0,
      tooLarge: 0,
      late: 0,
      refused: 1,
      failed: 1,
      bytes: 400,
      averageMs: 600,
      slowestMs: 2200,
    });
    expect(log.of('painel.x-coach.app', at)).toMatchObject({ requests: 1, slowestMs: 0 });
    expect(JSON.stringify([...Object.values(siteNames)].map((name) => log.of(name, at))))
      .not.toContain('203.0');
    log.add('203.0.113.9 [27/Dec/2026:11:02:00 +0000] x-coach.app "GET /app/index.html" 200 1 0.1\n'
      + '203.0.113.9 [27/Dec/2026:11:02:00 +0000] x-coach.app "GET /apple" 200 1 0.1\n');
    expect([log.of('x-coach.app', at), log.of('x-coach.app/', at), log.of('x-coach.app/app', at)]
      .map(({ requests }) => requests)).toEqual([6, 5, 1]);
    expect(log.of('x-coach.app', at + 16 * minute).requests).toBe(0);
  });

  it('follows the log after a rotation', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'xn-log-'));
    const name = path.join(directory, 'log');
    const now = Date.parse('2026-12-27T11:02:30Z');
    const line = '203.0.113.9 [27/Dec/2026:11:02:00 +0000] x-coach.app "GET /" 200 10 0.001\n';
    const log = new TrafficLog(name);
    await expect(log.read()).rejects.toThrow('A fonte de tráfego do nginx não está disponível.');
    writeFileSync(name, line);
    await log.read();
    await log.read();
    expect(log.of('x-coach.app', now).requests).toBe(1);
    renameSync(name, `${name}.1`);
    writeFileSync(name, line);
    await log.read();
    expect(log.of('x-coach.app', now).requests).toBe(2);
    rmSync(directory, { recursive: true });
  });

  it('reads the counters of nginx', () => {
    expect(readStatus('Active connections: 3 \nserver accepts handled requests\n 10 10 25 \n'
      + 'Reading: 0 Writing: 1 Waiting: 2 \n')).toEqual({
      active: 3, reading: 0, writing: 1, waiting: 2, requests: 25,
    });
    expect(readStatus('<html>404</html>')).toBeNull();
  });

  it('measures the database between two readings, and never reads a query', () => {
    const reading: Reading = {
      at: 1000,
      version: '16.4',
      startedAt: 0,
      connections: {
        active: 1, idle: 2, held: 0, most: 40,
      },
      longestSeconds: 0,
      blocked: 0,
      deadlocks: 0,
      sizeBytes: 1,
      walBytes: 1,
      tables: [],
      commits: 100,
      rollbacks: 5,
      hits: 90,
      reads: 10,
    };
    expect(databaseView(reading, null)).toMatchObject({ commitsPerSecond: null, cachePercent: 90 });
    const later = { ...reading, at: 11_000, commits: 150 };
    expect(databaseView(later, reading)).toMatchObject({
      commitsPerSecond: 5, rollbacksPerSecond: 0,
    });
    expect(databaseView({ ...later, commits: 3 }, reading).commitsPerSecond).toBeNull();
    expect(databaseView({ ...reading, hits: 0, reads: 0 }, null).cachePercent).toBeNull();
    expect(query).not.toMatch(/\bquery\b/u);
  });

  it('lists the copies of the database, the newest first, and nothing else of the directory', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'xn-copies-'));
    expect(await readBackups(path.join(directory, 'none'))).toEqual([]);
    [['xnurse-20260101T000000Z.dump.age', 'a'], ['xnurse-20260102T000000Z.dump.age', 'bb'],
      ['xnurse-20260102T000000Z.meta.age', 'ccc'], ['last-failure', '1']].forEach(([name, text]) => (
      writeFileSync(path.join(directory, name!), text!)));
    expect((await readBackups(directory)).map(({ bytes }) => bytes)).toEqual([2, 1]);
    rmSync(directory, { recursive: true });
    expect(commands.backup.at(-1)!.slice(-2)).toEqual(['start', 'xnurse-backup.service']);
  });

  it('reads the results and the steps of a release, and puts them in Portuguese', () => {
    expect(readLines<{ a: number }>('{"a":1}\n{"a":\nnull\n7\n{"a":2}')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(readSteps('{"MESSAGE":"the database is ready","__REALTIME_TIMESTAMP":"5000000"}\n{}'))
      .toEqual([{ at: 5000, text: 'the database is ready' }]);
    expect(translate('the database is ready')).toBe('Banco pronto');
    expect(translate(`${'a'.repeat(40)} is in use`)).toBe('Versão aaaaaaaa em uso');
    expect(translate('something new')).toBe('something new');
  });

  it('says of each app and service what the owner has to know', () => {
    const quiet = {
      requests: 0,
      refused: 0,
      limited: 0,
      entryLimited: 0,
      tooLarge: 0,
      late: 0,
      failed: 0,
      bytes: 0,
      averageMs: 0,
      slowestMs: 0,
    };
    const now = Date.parse('2026-12-27T11:00:00Z');
    const available = Object.fromEntries([
      'server', 'nginx', 'database', 'cache', 'mail', 'guard', 'data',
      'site', 'api', 'app', 'office', 'panel',
    ].map((key) => [key, { up: true }]));
    const world = (change: object = {}, published = true) => ({
      at: now,
      uptime: available,
      host: {
        bootedAt: now - minute,
        cpuPercent: 3,
        perCore: [3],
        load: [0, 0, 0],
        memory: { totalBytes: 100, usedBytes: 20, processBytes: 1 },
        disks: [{ path: '/', totalBytes: 100, usedBytes: 10 }],
      },
      processes: ['api', 'api', 'site'].map((service) => ({ service, status: 'online' })),
      services: Object.fromEntries(['api', 'site', 'database', 'nginx', 'cache', 'mail', 'guard', 'firewall', 'panel', 'data']
        .map((name) => [name, 'active'])),
      release: {
        current: 'a'.repeat(40), automatic: true, newest: { at: now, commit: null, state: 'current' }, running: null,
      },
      database: {
        connections: {
          active: 1, idle: 1, held: 0, most: 40,
        },
        sizeBytes: 1,
        startedAt: now,
      },
      backup: { at: now, bytes: 1 },
      backups: [{ at: now, bytes: 1 }],
      nginx: {
        status: { active: 1 },
        requestsPerSecond: 1,
        settings: {},
        defaults: defaultsOf(file),
        pages: quiet,
        app: quiet,
        sites: Object.entries(siteNames).map(([key, name]) => ({
          key, name, published, certificateEnds: published ? now + minute : null, traffic: quiet,
        })),
      },
      cache: {
        usedBytes: 1, mostBytes: 128, entries: 3, hitPercent: 90, dropped: 0,
      },
      pages: {
        complete: true, count: 560, running: null, endedAt: now, failures: [],
      },
      jobs: { active: 9, failed: [] },
      mailWaiting: 0,
      ...change,
    }) as unknown as Snapshot;
    const tones = (view: Snapshot) => [...appsOf(view, view.at), ...servicesOf(view, view.at)]
      .filter(({ state }) => state[1] !== 'good').map(({ name, state }) => `${name}: ${state[0]}`);
    expect(tones(world())).toEqual([]);
    expect(appsOf(world(), now).map(({ address }) => address)).toEqual([
      'https://x-coach.app/', 'https://x-coach.app/app/', 'https://api.x-coach.app/v1/health',
      'https://office.x-coach.app/', 'https://painel.x-coach.app/',
    ]);
    const down = { ...available, api: { up: false }, mail: { up: false } };
    expect(tones(world({ uptime: down }))).toEqual(['API: Fora do ar', 'E-mail do servidor: Fora do ar']);
    // Missing monitoring stays explicit while unrelated source cards remain visible.
    expect(appsOf(world({ uptime: undefined }), now).every(({ state }) => state[0] === 'Sem leitura'))
      .toBe(true);
    // No address is on, the panel's own included.
    expect(tones(world({}, false))).toHaveLength(5);
    expect(appsOf(world({}, false), now).every(({ address }) => address === undefined)).toBe(true);
    expect(tones(world({ release: { ...world().release, current: null } }))[0])
      .toBe('Site: Sem versão instalada');
    expect(tones(world({ backup: null, jobs: { active: 8, failed: ['device-alerts'] } })))
      .toEqual(['Cópia do banco: Atrasada', 'Tarefas agendadas: 1 falhou']);
    const failed = { ...world().pages, failures: [{ path: '/peptideos', reason: 'the page is empty' }] };
    expect(tones(world({ pages: failed }))).toEqual(['Páginas do site: 1 falha']);
    // A version from before the pages works as it did.
    expect(tones(world({ pages: null }))).toEqual(['Páginas do site: Versão antiga']);
    // 040/FR-017: one unavailable secondary source never hides the other live services.
    const partial = world({ pages: undefined, cache: undefined, jobs: undefined });
    expect(servicesOf(partial, now).map(({ key }) => key)).toContain('server');
    expect(servicesOf(partial, now).find(({ key }) => key === 'pages')?.state)
      .toEqual(['Sem leitura', 'warn']);
    expect(appsOf(world({ uptime: undefined }), now)).toHaveLength(5);
    const partialUptime = { ...available, mail: undefined };
    expect(servicesOf(world({ uptime: partialUptime }), now)
      .find(({ key }) => key === 'mail')?.state).toEqual(['Sem leitura', 'warn']);
    expect(appsOf(world({ uptime: {} }), now).every(({ state }) => state[0] === 'Sem leitura'))
      .toBe(true);
    const failedUnits = { ...world().services, api: 'failed', firewall: 'inactive' };
    expect(appsOf(world({ services: failedUnits }), now)
      .find(({ key }) => key === 'api')?.state).toEqual(['Fora do ar', 'bad']);
    expect(servicesOf(world({ services: failedUnits }), now)
      .find(({ key }) => key === 'guard')?.state).toEqual(['Fora do ar', 'bad']);
    ['host', 'nginx', 'uptime', 'services', 'release', 'jobs', 'database', 'cache', 'pages',
      'backup', 'mailWaiting'].forEach((source) => {
      const cards = servicesOf(world({ [source]: undefined }), now);
      expect(cards).toHaveLength(11);
      expect(cards.flatMap(({ lines }) => lines).join(' ')).not.toContain('undefined');
    });
  });

  it('040/FR-017 AC-017.1 never reports an unverified individual service as available', () => {
    const now = Date.now();
    const { views } = readUnits([
      'Id=postfix@-.service\nActiveState=failed',
      'Id=postgresql@16-main.service\nActiveState=inactive',
      'Id=xnurse-pg-view.service\nActiveState=activating',
      'Id=redis-server.service\nActiveState=deactivating',
    ].join('\n\n'), now, null);
    const services = Object.fromEntries(views.map(({ key, state }) => [key, state]));
    const cards = servicesOf({ services }, now);
    const state = (key: string) => cards.find((card) => card.key === key)?.state;
    expect(state('mail')).toEqual(['Fora do ar', 'bad']);
    expect(state('database')).toEqual(['Fora do ar', 'bad']);
    expect(state('cache')).toEqual(['Fora do ar', 'bad']);
    expect(state('data')).toEqual(['Iniciando', 'warn']);
    expect(state('guard')).toEqual(['Sem leitura', 'warn']);
    expect(servicesOf({ services: { mail: 'active' } }, now)
      .find(({ key }) => key === 'mail')?.state).toEqual(['Sem leitura', 'warn']);
    const transitions: readonly (readonly [string, string])[] = [
      ['reloading', 'Atualizando'], ['maintenance', 'Em manutenção'], ['unknown', 'Sem leitura'],
    ];
    transitions.forEach(([unit, label]) => {
      expect(servicesOf({ services: { mail: unit } }, now)
        .find(({ key }) => key === 'mail')?.state).toEqual([label, 'warn']);
    });
  });

  it('039/FR-001, FR-006 — reads the state of the pages and the counters of the cache', () => {
    expect(cacheView('')).toBeNull();
    expect(cacheView('# Server\r\nredis_version:7.0.15\r\nused_memory:1000\r\nmaxmemory:4000\r\n'
      + 'keyspace_hits:3\r\nkeyspace_misses:1\r\nevicted_keys:2\r\ndb0:keys=7,expires=7,avg_ttl=1\r\n')).toEqual({
      usedBytes: 1000,
      mostBytes: 4000,
      entries: 7,
      hitPercent: 75,
      dropped: 2,
      lookups: 4,
      lookupsPerSecond: null,
    });
    expect(cacheView('redis_version:7.0.15\r\n')).toMatchObject({ entries: 0, hitPercent: null });
    expect(pagesView('not json')).toBeNull();
    expect(pagesView(JSON.stringify({
      complete: true,
      pages: 560,
      running: { done: 1, total: 9, reason: 'daily' },
      last: { finishedAt: '2026-12-27T11:00:00.000Z' },
      failures: [{ path: '/a', reason: 'b' }],
    }))).toEqual({
      complete: true,
      count: 560,
      running: { done: 1, total: 9 },
      endedAt: Date.parse('2026-12-27T11:00:00Z'),
      failures: [{ path: '/a', reason: 'b' }],
    });
    expect(pagesView('{}')).toEqual({
      complete: false, count: 0, running: null, endedAt: null, failures: [],
    });
  });
});

describe('slow statements and fields that explain themselves (035/AC-017.11, AC-017.12)', () => {
  const measured: QueryView = {
    id: '1', text: '', verb: 'Lê', tables: ['products'], calls: 10, meanMs: 300, maxMs: 900, totalMs: 3000, sharePercent: 10, rowsEach: 3, blocksEach: 10, diskPercent: 0, spills: false,
  };

  it('shows the shape of a statement, and never a value', () => {
    const text = shapeOf("SELECT a1, 'it''s ana@example.test' -- Ana\n FROM \"exam2\" /* 77 */ WHERE x = $1 AND y > 12.5 AND z = 'cut");
    expect(text).toBe('SELECT a1, ? FROM "exam2" WHERE x = $1 AND y > ? AND z = ?');
    expect(shapeOf('x '.repeat(900)).length).toBeLessThanOrEqual(700);
  });

  it('says in words what a statement does and on which tables', () => {
    expect(subjectOf('SELECT * FROM "public"."products" AS p LEFT JOIN "texts" ON ? WHERE EXTRACT(DAY FROM at) FOR UPDATE'))
      .toEqual({ verb: 'Lê', tables: ['products', 'texts'] });
    expect(subjectOf('WITH due AS (SELECT id FROM doses) SELECT * FROM due').tables).toEqual(['doses']);
    expect(subjectOf('INSERT INTO "logs" (a) VALUES ($1) ON CONFLICT (a) DO UPDATE SET a = $1'))
      .toEqual({ verb: 'Grava em', tables: ['logs'] });
    expect(subjectOf('UPDATE "doses" SET a = $1')).toEqual({ verb: 'Altera', tables: ['doses'] });
    expect(subjectOf('DELETE FROM doses')).toEqual({ verb: 'Apaga de', tables: ['doses'] });
    expect(subjectOf('SELECT $1').tables).toEqual([]);
  });

  it('gives a cause and a repair for each way of being slow', () => {
    const reason = (change: Partial<QueryView>) => reasonOf({ ...measured, ...change });
    expect(reason({ spills: true }).text).toContain('usa o disco');
    expect(reason({ blocksEach: 5000 })).toEqual({
      text: 'Percorre 39 MB para usar 3 linhas.',
      fix: 'Falta um índice em products nas colunas do filtro.',
    });
    expect(reason({ rowsEach: 5000, blocksEach: 1200 }).text).toContain('5.000 linhas');
    expect(reason({ diskPercent: 40 }).text).toContain('vieram do disco');
    expect(reason({}).text).toContain('Lê pouco');
    expect(reason({ meanMs: 5, maxMs: 2000 }).text).toContain('uma vez levou 2,0 s');
    expect(reason({ meanMs: 5, maxMs: 90, calls: 90_000 }).text).toContain('90.000 vezes');
  });

  it('counts only the statements of the product, and keeps every value out of the view', () => {
    ['postgres', 'xnurse_owner', 'xnurse_backup'].forEach((role) => expect(statements).toContain(`'${role}'`));
    const { slow } = queriesView({ since: 1, seen: 4, slow: [{ ...measured, text: "SELECT 'Ana' FROM people" }] });
    expect(JSON.stringify(slow)).not.toContain('Ana');
    expect(slow[0]).toMatchObject({ verb: 'Lê', tables: ['people'] });
  });

  const file = (name: string) => (
    readFileSync(path.join(import.meta.dir, `../../../infra/server/files/nginx/${name}.conf`), 'utf8'));
  const nginxWith = (change: Partial<Traffic>, key = 'site', active = 1) => {
    const quiet = {
      requests: 1000,
      refused: 0,
      limited: 0,
      entryLimited: 0,
      tooLarge: 0,
      late: 0,
      failed: 0,
      bytes: 0,
      averageMs: 1,
      slowestMs: 5,
    };
    return {
      status: {
        active, reading: 0, writing: 0, waiting: 0,
      },
      requestsPerSecond: 1,
      pages: quiet,
      app: quiet,
      passing: null,
      settings: {},
      defaults: defaultsOf(file),
      sites: Object.entries(siteNames).map(([each, name]) => ({
        key: each,
        name,
        published: true,
        certificateEnds: null,
        routes: [],
        traffic: each === key ? { ...quiet, ...change } : quiet,
      })),
    } as NginxView;
  };

  it('explains every field, in a group, and suggests nothing without a measure', () => {
    values.forEach(({ does }) => expect(does.length).toBeGreaterThan(30));
    expect(topics.flatMap(([, keys]) => keys).sort()).toEqual(
      values.map(({ key }) => key).filter((key) => key.startsWith('general.')).sort(),
    );
    expect(suggestionsOf(nginxWith({}))).toEqual([]);
  });

  it('suggests a value that the form accepts, and only for people', () => {
    const suggested = (nginx: NginxView) => suggestionsOf(nginx)
      .map(({ key, advice }) => [key, advice.suggest]);
    expect(suggested(nginxWith({ limited: 5 }))).toEqual([['site.burst', 120]]);
    expect(suggested(nginxWith({ limited: 900 }))).toEqual([]);
    expect(adviceOf('site.burst', 60, nginxWith({ limited: 900 })).why).toContain('robô');
    expect(suggested(nginxWith({ limited: 5, entryLimited: 5 }, 'api'))).toEqual([]);
    expect(adviceOf('api.entry', 10, nginxWith({ limited: 5, entryLimited: 5 }, 'api')).use)
      .toBe('5 tentativas barradas em 15 min.');
    expect(suggested(nginxWith({ late: 2 }, 'api'))).toEqual([['general.answer', 90]]);
    expect(suggested(nginxWith({}, 'site', 900))).toEqual([['general.server', 2000]]);
    expect(adviceOf('site.burst', 1000, nginxWith({ limited: 5 })).suggest).toBeNull();
    expect(adviceOf('site.burst', 700, nginxWith({ limited: 5 })).suggest).toBe(1000);
  });

  it('says first what needs the owner, and nothing when all is well', () => {
    const now = Date.parse('2026-12-27T11:00:00Z');
    const world = {
      at: now,
      services: { nginx: 'active', database: 'active', cache: 'active' },
      cache: {
        usedBytes: 1, mostBytes: 128, entries: 3, hitPercent: 90, dropped: 0,
      },
      pages: {
        complete: true, count: 560, running: null, endedAt: now, failures: [],
      },
      host: {
        cpuPercent: 1, perCore: [1, 1], load: [0, 0, 0], memory: { totalBytes: 100, usedBytes: 20, processBytes: 1 }, disks: [{ path: '/', totalBytes: 100, usedBytes: 10 }],
      },
      processes: [{ name: 'api', id: 0, status: 'online' }],
      backup: { at: now, bytes: 1 },
      nginx: nginxWith({}),
      database: {
        connections: {
          active: 1, idle: 1, held: 0, most: 40,
        },
        blocked: 0,
        longestSeconds: 0,
        queries: { since: 0, seen: 1, slow: [] },
      },
    } as unknown as Snapshot;
    const all = (view: Snapshot) => [
      ...serverProblems(view), ...databaseProblems(view), ...nginxProblems(view),
    ].map(({ text }) => text);
    expect(all(world)).toEqual([]);
    expect(all({
      ...world,
      backup: null,
      nginx: nginxWith({ failed: 1 }, 'api'),
      processes: world.processes.map((each) => ({ ...each, status: 'errored' })),
      database: {
        ...world.database!,
        blocked: 1,
        longestSeconds: 40,
        queries: { since: 0, seen: 1, slow: [measured] },
      },
    })).toEqual([
      'O processo api 0 não está no ar.', '1 sessão espera por outra gravação.', 'Uma consulta roda há 40 s.',
      '1 consulta lenta', 'Ainda não há cópia do banco.',
      'api.x-coach.app: 1 pedido falhou no serviço em 15 min.',
    ]);
    expect(all({
      ...world,
      nginx: { ...nginxWith({ failed: 9 }), settings: { 'site.maintenance': true } },
    })).toEqual(['x-coach.app mostra a página de manutenção.']);
    expect(all({ ...world, database: null, services: { cache: 'active' } })).toHaveLength(2);
    expect(all({
      ...world,
      cache: null,
      pages: { ...world.pages!, endedAt: now - 3 * 86_400_000, failures: [{ path: '/a', reason: 'b' }] },
    })).toEqual([
      'O Redis não responde.', '1 página do site não foi gerada: /a, b.',
      'As páginas do site não são geradas há mais de dois dias.',
    ]);
    expect(all({ ...world, cache: { ...world.cache!, usedBytes: 127, dropped: 5 } }))
      .toEqual(['O Redis está cheio e solta respostas antes da hora.']);
  });

  it('keeps the question about a session out of the narrow limit of the sign-in', () => {
    const entry = (asked: string) => readRequest(
      `203.0.113.9 [27/Dec/2026:11:02:00 +0000] api.x-coach.app "${asked}" 429 1 0.1`,
    )?.entry;
    expect(entry('GET /v1/app/auth/session')).toBe(false);
    expect(entry('POST /v1/app/auth/sign-in')).toBe(true);
    expect(entry('GET /v1/app/foods')).toBe(false);
    expect(file(siteNames.api)).toContain('location = /v1/app/auth/session {');
  });

  it('refuses the names that only robots ask for, and none of the site', () => {
    const [, source] = /location ~\* (\S+) \{/u.exec(file(siteNames.site))!;
    const refused = new RegExp(source!, 'iu');
    ['/.env', '/.git/HEAD', '/wp-admin/setup-config.php', '/dump.sql', '/backup.tar.gz', '/a/.ssh/id_rsa',
      '/terraform.tfstate', '/docker-compose.yml'].forEach((name) => expect(refused.test(name)).toBe(true));
    ['/', '/peptideos', '/_next/static/chunks/a.b.js', '/icon.svg', '/sitemap.xml', '/robots.txt',
      '/manifest.webmanifest', '/guia/log', '/catalog-art/a.png'].forEach((name) => (
      expect(refused.test(name)).toBe(false)));
  });
});
