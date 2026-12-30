import {
  createHash, generateKeyPairSync, randomBytes, sign, type KeyObject,
} from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import Access, { codes, type Account, type Invite } from '../../../infra/server/panel/access.ts';
import DeviceNotice, { type DeviceEvent } from '../../../infra/server/panel/device-notice.ts';
import { mostDevices, type Device } from '../../../infra/server/panel/devices.ts';
import Panel from '../../../infra/server/panel/panel.ts';
import TotpVerifier from '../../../packages/domain/src/totp.ts';

const origin = 'https://painel.x-coach.app';
const minute = 60_000;
const password = 'correct horse battery';
const home = '203.0.113.9';
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest();

type Lie = {
  type?: string; origin?: string; host?: string; flags?: number; count?: number;
  crossOrigin?: boolean; id?: Buffer; signer?: KeyObject;
};

/** A phone in software: it keeps a private key, and signs what a real one signs. */
class Phone {
  readonly id = randomBytes(32);

  readonly #pair: { publicKey: KeyObject; privateKey: KeyObject };

  #count = 0;

  constructor(kind: 'ec' | 'ed25519' | 'rsa' = 'ec') {
    this.#pair = {
      ec: () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' }),
      ed25519: () => generateKeyPairSync('ed25519'),
      rsa: () => generateKeyPairSync('rsa', { modulusLength: 2048 }),
    }[kind]();
  }

  static #parts(question: string, purpose: string, lie: Lie, flags: number, count: number) {
    const client = Buffer.from(JSON.stringify({
      type: lie.type ?? purpose,
      challenge: question,
      origin: lie.origin ?? origin,
      crossOrigin: lie.crossOrigin ?? false,
    }));
    const data = Buffer.alloc(37);
    digest(lie.host ?? 'painel.x-coach.app').copy(data);
    data[32] = lie.flags ?? flags;
    data.writeUInt32BE(lie.count ?? count, 33);
    return { client, data };
  }

  make(question: string, name = 'iPhone', lie: Lie = {}) {
    const { client, data } = Phone.#parts(question, 'webauthn.create', lie, 0x45, 0);
    const id = lie.id ?? this.id;
    const length = Buffer.alloc(2);
    length.writeUInt16BE(id.length);
    return {
      id: this.id.toString('base64url'),
      nome: name,
      chave: (this.#pair.publicKey.export({ type: 'spki', format: 'der' }) as Buffer).toString('base64url'),
      cliente: client.toString('base64url'),
      dados: Buffer.concat([data, Buffer.alloc(16), length, id, Buffer.alloc(77)]).toString('base64url'),
    };
  }

  sign(question: string, lie: Lie = {}) {
    this.#count += 1;
    const { client, data } = Phone.#parts(question, 'webauthn.get', lie, 0x05, this.#count);
    const key = lie.signer ?? this.#pair.privateKey;
    const signature = sign(key.asymmetricKeyType === 'ed25519' ? null : 'sha256', Buffer.concat([data, digest(client)]), key);
    return {
      id: this.id.toString('base64url'),
      cliente: client.toString('base64url'),
      dados: data.toString('base64url'),
      assinatura: signature.toString('base64url'),
    };
  }
}

function setup() {
  const world = {
    now: 1_800_000_000_000,
    step: 0,
    devices: [] as readonly Device[],
    invite: null as Invite | null,
    account: {
      email: 'owner@example.test', passwordHash: `hash of ${password}`, secret: TotpVerifier.generateSecret(),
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
      // As the file of the panel: each reading makes new objects.
      devices: () => structuredClone(world.devices),
      saveDevices: (devices) => { world.devices = devices; },
    },
    origin,
    hash: async (text) => `hash of ${text}`,
    verify: async (text, hash) => hash === `hash of ${text}`,
    now: () => world.now,
  });
  const logs: string[] = [];
  const told: DeviceEvent[] = [];
  const panel = new Panel({
    origin,
    access,
    email: () => world.account?.email ?? '',
    drawing: () => '',
    read: async () => ({ at: 1, changed: {} }),
    act: async () => ({ ok: true, message: '' }),
    ask: async () => ({ ok: true, value: null }),
    tail: async () => {},
    data: async () => new Response(''),
    load: async () => ({ status: 403, message: '', load: null }),
    notice: (event) => { told.push(event); },
    part: () => null,
    file: (name) => `${name} {{mensagem}}|{{aparelhos}}`,
    log: (text) => { logs.push(text); },
  });
  const post = async (target: string, fields: Record<string, string> = {}, cookie = '', address = home) => (
    (await panel.fetch(new Request(`${origin}${target}`, {
      method: 'POST', headers: { origin, cookie, 'x-real-ip': address }, body: new URLSearchParams(fields),
    }), { upgrade: () => true }))!);
  const json = async (answer: Response) => (
    await answer.json() as { ok: boolean; message: string; question?: string; known?: string[] });
  const cookieOf = (answer: Response) => answer.headers.get('set-cookie')?.split(';')[0] ?? '';
  const signIn = async (address = home) => {
    world.now += minute;
    const code = await codes.code(world.account!.secret, new Date(world.now));
    return cookieOf(await post('/entrar', { email: world.account!.email, senha: password, codigo: code }, '', address));
  };
  const askDevice = async (cookie: string) => {
    world.now += minute;
    const code = await codes.code(world.account!.secret, new Date(world.now));
    return json(await post('/conta/aparelho/pergunta', { senha: password, codigo: code }, cookie));
  };
  const register = async (cookie: string, phone: Phone, name?: string, lie?: Lie) => (
    json(await post('/conta/aparelho', phone.make((await askDevice(cookie)).question!, name, lie), cookie)));
  const question = async (address = home) => (await json(await post('/entrar/pergunta', {}, '', address))).question!;
  const enter = async (phone: Phone, lie: Lie = {}, address = home) => (
    post('/entrar/rosto', phone.sign(await question(address), lie), '', address));
  const inside = async (cookie: string) => (
    await (await panel.fetch(new Request(`${origin}/`, { headers: { cookie } }), { upgrade: () => true }))!.text())
    .startsWith('painel.html');
  const account = async (cookie: string) => (
    (await panel.fetch(new Request(`${origin}/conta`, { headers: { cookie } }), { upgrade: () => true }))!.text());
  return {
    world,
    access,
    panel,
    logs,
    told,
    post,
    json,
    cookieOf,
    signIn,
    askDevice,
    register,
    question,
    enter,
    inside,
    account,
  };
}

/** A panel with one registered phone, and the session of the password that registered it. */
async function owner(kind?: 'ec' | 'ed25519' | 'rsa') {
  const around = setup();
  const phone = new Phone(kind);
  const cookie = await around.signIn();
  expect(await around.register(cookie, phone)).toEqual({ ok: true, message: '' });
  return { ...around, phone, cookie };
}

describe('entry to the panel by face (047)', () => {
  it('AC-001.1, AC-001.2 — opens a session with the limits of the password, for each kind of key', async () => {
    await Promise.all((['ec', 'ed25519', 'rsa'] as const).map(async (kind) => {
      const {
        world, phone, enter, cookieOf, inside,
      } = await owner(kind);
      const cookie = cookieOf(await enter(phone));
      expect(await inside(cookie)).toBe(true);
      expect(world.devices[0]!.used).toBe(world.now);
      world.now += 31 * minute;
      expect(await inside(cookie)).toBe(false);
    }));
  });

  it('AC-001.3 — asks the same of everybody, with and without devices', async () => {
    const without = setup();
    const { post, json } = await owner();
    const [none, one] = await Promise.all([without.post('/entrar/pergunta'), post('/entrar/pergunta')]);
    expect([none.status, one.status]).toEqual([200, 200]);
    expect(Object.keys(await json(none))).toEqual(Object.keys(await json(one)));
  });

  it('AC-002.1 — registers nothing without a session, the password, and a new code', async () => {
    const {
      world, post, json, signIn, register,
    } = setup();
    expect((await post('/conta/aparelho/pergunta', { senha: password })).status).toBe(401);
    const cookie = await signIn();
    // The code of the entry is used.
    const used = await codes.code(world.account!.secret, new Date(world.now));
    expect((await json(await post('/conta/aparelho/pergunta', { senha: password, codigo: used }, cookie))).ok).toBe(false);
    world.now += minute;
    const code = await codes.code(world.account!.secret, new Date(world.now));
    expect((await json(await post('/conta/aparelho/pergunta', { senha: 'wrong', codigo: code }, cookie))).ok).toBe(false);
    expect((await json(await post('/conta/aparelho', new Phone().make('made up'), cookie))).ok).toBe(false);
    expect((await register(cookie, new Phone(), 'x', { flags: 0x41 })).ok).toBe(false);
    expect((await register(cookie, new Phone(), 'x', { id: randomBytes(32) })).ok).toBe(false);
    expect((await register(cookie, new Phone(), '   ')).ok).toBe(false);
    expect(world.devices).toEqual([]);
  });

  it('FR-002 — a question of one session registers nothing in another, nor opens the entry', async () => {
    const {
      world, post, json, signIn, askDevice, phone, cookie, question,
    } = await owner();
    const other = await signIn();
    const { question: asked } = await askDevice(cookie);
    expect((await json(await post('/conta/aparelho', new Phone().make(asked!), other))).ok).toBe(false);
    const { question: again } = await askDevice(cookie);
    expect((await post('/entrar/rosto', phone.sign(again!))).status).toBe(401);
    expect((await json(await post('/conta/aparelho', new Phone().make(await question()), cookie))).ok).toBe(false);
    expect(world.devices).toHaveLength(1);
  });

  it('AC-002.2, AC-002.3 — keeps ten devices, each one once', async () => {
    const {
      world, register, phone, cookie, askDevice,
    } = await owner();
    expect((await askDevice(cookie)).known).toEqual([phone.id.toString('base64url')]);
    expect((await register(cookie, phone)).message).toBe('Este aparelho já está cadastrado.');
    const [first] = world.devices;
    world.devices = Array.from({ length: mostDevices }, (_, index) => ({ ...first!, id: `device-${index}` }));
    expect((await register(cookie, new Phone())).message).toContain('Já são dez aparelhos');
    expect(world.devices).toHaveLength(mostDevices);
  });

  it('refuses a weak key, and a key that is none', async () => {
    const {
      world, post, json, signIn, askDevice,
    } = setup();
    const cookie = await signIn();
    const weak = generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
    const other = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
    // eslint-disable-next-line no-restricted-syntax
    for (const chave of [weak.toString('base64url'), other.toString('base64url'), 'nothing']) {
      // eslint-disable-next-line no-await-in-loop
      const made = new Phone().make((await askDevice(cookie)).question!);
      // eslint-disable-next-line no-await-in-loop
      expect((await json(await post('/conta/aparelho', { ...made, chave }, cookie))).ok).toBe(false);
    }
    expect(world.devices).toEqual([]);
  });

  it.each<[string, Lie]>([
    ['AC-003.1 — without the check of the person', { flags: 0x01 }],
    ['AC-003.1 — without the person', { flags: 0x04 }],
    ['AC-003.2 — for another address', { origin: 'https://painel.x-coach.app.example.test' }],
    ['AC-003.2 — for another name', { host: 'x-coach.app' }],
    ['AC-003.2 — inside the page of another', { crossOrigin: true }],
    ['of a registration', { type: 'webauthn.create' }],
    ['with the signature of another key', { signer: generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey }],
    ['AC-003.5 — with a count that does not grow', { count: 0 }],
  ])('refuses an answer %s', async (_, lie) => {
    const { enter, phone } = await owner();
    expect((await enter(phone)).status).toBe(200);
    const answer = await enter(phone, lie);
    expect(answer.status).toBe(401);
    expect(answer.headers.get('set-cookie')).toBeNull();
    // The present device still enters.
    expect((await enter(phone)).status).toBe(200);
  });

  it('accepts a device that never counts', async () => {
    const { enter, phone } = await owner();
    expect((await enter(phone, { count: 0 })).status).toBe(200);
    expect((await enter(phone, { count: 0 })).status).toBe(200);
  });

  it('AC-003.3, AC-006.2 — accepts an answer once, for two minutes, and counts no late one', async () => {
    const {
      world, access, phone, question, post, logs,
    } = await owner();
    const signed = phone.sign(await question());
    expect((await post('/entrar/rosto', signed)).status).toBe(200);
    expect((await post('/entrar/rosto', signed)).status).toBe(401);
    const slow = phone.sign(await question());
    world.now += 2 * minute;
    logs.length = 0;
    // eslint-disable-next-line no-restricted-syntax
    for (const each of [slow, slow, slow, slow, slow, slow]) {
      // eslint-disable-next-line no-await-in-loop
      expect((await post('/entrar/rosto', each)).status).toBe(401);
    }
    expect(access.locked(home)).toBe(false);
    // fail2ban counts `refused`, `locked`, and `ended` only.
    expect(new Set(logs)).toEqual(new Set([`/entrar/rosto late from ${home}`]));
  });

  it('AC-003.4, AC-006.1 — refuses an unknown device, and counts it with the password', async () => {
    const {
      enter, post, logs, phone,
    } = await owner();
    logs.length = 0;
    const stranger = new Phone();
    await enter(stranger);
    await enter(stranger);
    await post('/entrar', { email: 'owner@example.test', senha: 'wrong', codigo: '000000' });
    await enter(stranger);
    const last = await enter(stranger);
    expect(await last.json()).toEqual({ ok: false, message: 'Muitas tentativas. Espere 15 minutos.' });
    expect(logs).toEqual([
      `/entrar/rosto refused from ${home}`, `/entrar/rosto refused from ${home}`, `/entrar refused from ${home}`,
      `/entrar/rosto refused from ${home}`, `/entrar/rosto locked from ${home}`,
    ]);
    expect((await post('/entrar/pergunta')).status).toBe(401);
    expect((await enter(phone, {}, '203.0.113.10')).status).toBe(200);
  });

  it('AC-004.1 — a removed device opens nothing, and its sessions and open pages end', async () => {
    const {
      world, panel, post, phone, cookie, enter, cookieOf, inside, account,
    } = await owner();
    const byFace = cookieOf(await enter(phone));
    const closed: string[] = [];
    const page = (name: string, session: string) => ({
      data: { token: session.split('=')[1]!, address: home, real: home },
      close: () => { closed.push(name); },
    } as unknown as Parameters<typeof panel.websocket.open>[0]);
    panel.websocket.open(page('face', byFace));
    panel.websocket.open(page('password', cookie));
    expect(await account(cookie)).toContain('Remover iPhone');
    const answer = await post('/conta/aparelho/remover', { id: world.devices[0]!.id }, cookie);
    expect([answer.status, answer.headers.get('location')]).toEqual([303, '/conta']);
    expect(closed).toEqual(['face']);
    expect([await inside(byFace), await inside(cookie)]).toEqual([false, true]);
    expect((await enter(phone)).status).toBe(401);
    expect(await account(cookie)).toContain('Nenhum aparelho cadastrado');
    expect((await post('/conta/aparelho/remover', { id: 'none' }, cookie)).status).toBe(303);
    expect((await post('/conta/aparelho/other', {}, cookie)).status).toBe(404);
  });

  it('AC-005.1, AC-005.2 — keeps the password, and an account made again trusts no former device', async () => {
    const {
      world, access, signIn, inside, enter, phone,
    } = await owner();
    expect(await inside(await signIn())).toBe(true);
    world.invite = { email: 'owner@example.test', token: digest('link').toString('hex'), until: world.now + minute };
    const pairing = await access.create(home, 'link', password, password);
    if (pairing.status !== 'pair') throw new Error('The link must open the account.');
    await access.pair(home, pairing.ticket, await codes.code(pairing.secret, new Date(world.now)));
    expect(world.devices).toEqual([]);
    expect((await enter(phone)).status).toBe(401);
  });

  it('refuses the face when the panel has no account', async () => {
    const { world, enter, phone } = await owner();
    world.account = null;
    expect((await (await enter(phone)).json() as { message: string }).message).toContain('ainda não tem conta');
  });

  it('AC-007.1, NFR-001 — tells the name and the time, and keeps only a public key', async () => {
    const {
      world, told, post, cookie, phone,
    } = await owner();
    await post('/conta/aparelho/remover', { id: world.devices[0]!.id }, cookie);
    expect(told.map(({ kind, name }) => [kind, name])).toEqual([['added', 'iPhone'], ['removed', 'iPhone']]);
    told.forEach((event) => {
      const { subject, text } = DeviceNotice.words(DeviceNotice.read(event)!);
      expect(text).toContain('"iPhone"');
      expect(`${subject}${text}`).not.toContain(phone.id.toString('base64url'));
    });
    expect(DeviceNotice.read({ kind: 'added', name: '', at: 1 })).toBeNull();
    expect(DeviceNotice.read({ kind: 'other', name: 'x', at: 1 })).toBeNull();
    expect(DeviceNotice.read(null)).toBeNull();
    const again = await owner();
    expect(Object.keys(again.world.devices[0]!).sort()).toEqual(['added', 'count', 'id', 'key', 'name', 'used']);
  });

  it('writes the name of a device as text, and never as a part of the page', async () => {
    const { register, account, cookie } = await owner();
    await register(cookie, new Phone(), '"><script>x</script>');
    const page = await account(cookie);
    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;script>');
  });

  it('NFR-004 — a flood of questions from one address leaves the ones of the others', async () => {
    const {
      question, post, phone, world,
    } = await owner();
    const mine = phone.sign(await question());
    await Promise.all(Array.from({ length: 1500 }, () => question('198.51.100.7')));
    expect((await post('/entrar/rosto', mine)).status).toBe(200);
    // Many addresses together have a limit too: the oldest question leaves.
    const old = phone.sign(await question());
    await Promise.all(Array.from({ length: 1000 }, (_, index) => question(`10.0.${Math.floor(index / 256)}.${index % 256}`)));
    expect((await post('/entrar/rosto', old)).status).toBe(401);
    expect(world.devices).toHaveLength(1);
  });
});
