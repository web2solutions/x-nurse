import {
  afterEach, describe, expect, it,
} from 'bun:test';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { loadProblems } from '../../../infra/server/panel/advice.ts';
import Load, {
  loadCommand, readKeys, type LoadPorts,
} from '../../../infra/server/panel/load.ts';
import {
  isBad, stepOf, stepsUpTo, within, type Answer,
} from '../../../infra/server/panel/load-steps.ts';
import type { Snapshot } from '../../../infra/server/panel/metrics.ts';
import { mostVisitors, sizeOf, stepSeconds } from '../../../infra/server/panel/load-sizes.ts';
import { orderOf } from '../../../infra/server/panel/order.ts';
import type { LoadRun, LoadStep } from '../../../infra/server/panel/views.ts';

const now = 1_800_000_000_000;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = [{ ...publicKey.export({ format: 'jwk' }), kid: 'one' }];
const claims = {
  iss: 'https://token.actions.githubusercontent.com',
  aud: 'https://painel.x-coach.app',
  repository_id: '1476119336',
  workflow_ref: 'web2solutions/x-nurse/.github/workflows/stress.yml@refs/heads/main',
  event_name: 'workflow_dispatch',
  run_id: '77',
  jti: 'first',
  nbf: now / 1000 - 10,
  exp: now / 1000 + 300,
};

function token(changes: object = {}, head: object = {}, key: KeyObject = privateKey): string {
  const text = [{ alg: 'RS256', kid: 'one', ...head }, { ...claims, ...changes }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return `${text}.${sign('RSA-SHA256', Buffer.from(text), key).toString('base64url')}`;
}

describe('035/AC-017.17: the order of the CI', () => {
  it('accepts the job of the stress test on main', () => {
    expect(orderOf(token(), keys, now)).toEqual({
      status: 'accepted', id: 'first', ends: now + 300_000, run: '77',
    });
  });

  it.each([
    ['another issuer', { iss: 'https://example.test' }],
    ['another audience', { aud: 'https://example.test' }],
    ['another repository', { repository_id: '1' }],
    ['another workflow', { workflow_ref: 'web2solutions/x-nurse/.github/workflows/ci.yml@refs/heads/main' }],
    ['another branch', { workflow_ref: 'web2solutions/x-nurse/.github/workflows/stress.yml@refs/heads/dev' }],
    ['a pull request', { event_name: 'pull_request' }],
    ['an ended token', { exp: now / 1000 }],
    ['a token without an end', { exp: undefined }],
    ['a token of the future', { nbf: now / 1000 + 60 }],
    ['no identity', { jti: '' }],
    ['a run that is no number', { run_id: '1/../2' }],
  ])('refuses %s', (_, changes) => {
    expect(orderOf(token(changes), keys, now)).toEqual({ status: 'refused' });
  });

  it('refuses another signature, another algorithm, and a changed body', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(orderOf(token({}, {}, other), keys, now).status).toBe('refused');
    expect(orderOf(token({}, { alg: 'none' }), keys, now).status).toBe('refused');
    expect(orderOf(token({}, { alg: 'HS256' }), keys, now).status).toBe('refused');
    const [head, , signature] = token({ repository_id: '1' }).split('.');
    const [, body] = token().split('.');
    expect(orderOf(`${head}.${body}x.${signature}`, keys, now).status).toBe('refused');
    ['', 'a', 'a.b', 'a.b.c', `${token()}.d`].forEach((text) => {
      expect(orderOf(text, keys, now).status).toBe('refused');
    });
    expect(orderOf(token({}, { kid: 'two' }), keys, now).status).toBe('unknown-key');
  });

  it('accepts only the sizes of the workflow', () => {
    type Input = { options: string[] };
    const { on, jobs } = YAML.parse(readFileSync('.github/workflows/stress.yml', 'utf8')) as {
      on: { workflow_dispatch: { inputs: { visitors: Input; seconds: Input } } };
      jobs: { stress: { if: string } };
    };
    // A push or a schedule would start the load without a person.
    expect(Object.keys(on)).toEqual(['workflow_dispatch']);
    expect(jobs.stress.if).toBe("github.ref == 'refs/heads/main'");
    expect(on.workflow_dispatch.inputs.visitors.options).toEqual(mostVisitors.map(String));
    expect(on.workflow_dispatch.inputs.seconds.options).toEqual(stepSeconds.map(String));
    expect(sizeOf({ visitors: 40, seconds: 20, more: 1 })).toEqual({ visitors: 40, seconds: 20 });
    [null, false, 'a', {}, { visitors: 5000, seconds: 20 }, { visitors: '40', seconds: 20 }]
      .forEach((value) => expect(sizeOf(value)).toBeNull());
  });
});

const step = (changes: Partial<LoadStep> = {}): LoadStep => ({
  visitors: 5,
  seconds: 10,
  requests: 100,
  failed: 0,
  halfMs: 50,
  slowMs: 200,
  parts: { site: 200, app: 10, api: 90 },
  cpuPercent: 40,
  ownPercent: 5,
  memoryPercent: 50,
  held: true,
  ...changes,
});

const roots: string[] = [];
afterEach(() => { roots.splice(0).forEach((root) => rmSync(root, { recursive: true })); });

function world(start: LoadPorts['start']) {
  const root = mkdtempSync(path.join(tmpdir(), 'xnurse-load-'));
  roots.push(root);
  const state = { now, keys: keys as ReturnType<LoadPorts['keys']>, renewed: 0 };
  const ports: LoadPorts = {
    keys: () => state.keys,
    renew: async () => { state.renewed += 1; },
    start,
    file: path.join(root, 'runs.jsonl'),
    now: () => state.now,
  };
  return { state, ports, load: new Load(ports) };
}
const size = { visitors: 40, seconds: 10 };
const settled = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('035/AC-017.16, AC-017.18: the test of the server', () => {
  it('starts once for an order, follows the lines, and keeps the result', async () => {
    let tell: (text: string) => void = () => {};
    let finish: (code: number) => void = () => {};
    const { ports, load } = world((_, onText) => {
      tell = onText;
      return new Promise((resolve) => { finish = resolve; });
    });
    expect((await load.tell(token(), undefined)).status).toBe(404);
    expect((await load.tell(token(), size)).status).toBe(202);
    expect((await load.tell(token(), size)).status).toBe(403);
    expect((await load.tell(token({ jti: 'second' }), size)).status).toBe(409);
    const line = `${JSON.stringify({ steps: [step()], end: null })}\n`;
    tell(line.slice(0, 20));
    expect(load.view().now?.steps).toEqual([]);
    tell(line.slice(20));
    expect((await load.tell(token(), undefined)).load?.steps).toHaveLength(1);
    expect((await load.tell(token({ run_id: '78' }), undefined)).status).toBe(404);
    tell(`${JSON.stringify({ steps: [step()], end: 'done' })}\n`);
    finish(0);
    await settled();
    expect(load.view().now).toBeNull();
    expect(load.view().history).toMatchObject([{ job: '77', end: 'done', at: now }]);
    // A restart of the agent keeps the results.
    expect(new Load(ports).view().history).toHaveLength(1);
    expect((await load.tell(token(), undefined)).load?.end).toBe('done');
  });

  it.each([[75, 'busy'], [1, 'broken'], [0, 'broken']])('names the end of code %d', async (code, end) => {
    const { load } = world(async () => code);
    await load.tell(token(), size);
    await settled();
    expect(load.view().history[0]?.end).toBe(end as LoadRun['end']);
  });

  it('looks for new keys once a minute, whoever asks', async () => {
    const { state, load } = world(async () => 0);
    state.keys = [];
    expect((await load.tell(token(), size)).status).toBe(403);
    expect((await load.tell(token(), size)).status).toBe(403);
    expect(state.renewed).toBe(1);
    state.now += 60_000;
    state.keys = keys;
    expect((await load.tell(token({}, { kid: 'two' }), size)).status).toBe(403);
    expect(state.renewed).toBe(2);
    expect((await load.tell(token(), false)).status).toBe(400);
  });

  it('reads no key from a file that is absent or wrong', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'xnurse-load-'));
    roots.push(root);
    const file = path.join(root, 'keys.json');
    expect(readKeys(file)).toEqual([]);
    writeFileSync(file, 'null');
    expect(readKeys(file)).toEqual([]);
    writeFileSync(file, JSON.stringify({ keys }));
    expect(readKeys(file)).toHaveLength(1);
  });

  it('runs without rights or network, and never beside a release', () => {
    const command = loadCommand(size);
    expect(command).toContain('/run/xnurse-release.lock');
    expect(command).toContain('--property=IPAddressDeny=any');
    expect(command).toContain('--property=DynamicUser=yes');
    expect(command.slice(-2)).toEqual(['40', '10']);
  });
});

describe('035/AC-017.18: the steps', () => {
  const answers = (count: number, ms: number, ok = true): Answer[] => (
    Array.from({ length: count }, () => ({ part: 'site', ms, ok })));

  it('doubles the visitors up to the number of the order', () => {
    expect(stepsUpTo(40)).toEqual([5, 10, 20, 40]);
    expect(stepsUpTo(320)).toEqual([5, 10, 20, 40, 80, 160, 320]);
  });

  it('finds slow, failed, and absent answers', () => {
    expect(isBad([])).toBe(true);
    expect(isBad(answers(100, 100))).toBe(false);
    expect(isBad([...answers(95, 100), ...answers(5, 1, false)])).toBe(false);
    expect(isBad([...answers(94, 100), ...answers(6, 1, false)])).toBe(true);
    expect(isBad([...answers(95, 100), ...answers(5, 9000)])).toBe(false);
    expect(isBad([...answers(94, 100), ...answers(6, 9000)])).toBe(true);
  });

  it('measures a step by the answers that arrived', () => {
    expect(within([], 0.5)).toBe(0);
    expect(within([1, 2, 3, 4], 0.5)).toBe(2);
    expect(stepOf(5, 10_000, [...answers(9, 100), { part: 'api', ms: 5, ok: false }], [
      { cpuPercent: 20, ownPercent: 2, memoryPercent: 50 },
      { cpuPercent: 40, ownPercent: 4, memoryPercent: 60 },
    ], true)).toEqual({
      visitors: 5,
      seconds: 10,
      requests: 10,
      failed: 1,
      halfMs: 100,
      slowMs: 100,
      parts: { site: 100, app: 0, api: 0 },
      cpuPercent: 30,
      ownPercent: 3,
      memoryPercent: 60,
      held: true,
    });
  });
});

describe('035/AC-017.19: what the result means', () => {
  const words = (run: Partial<LoadRun> | null, running = false) => {
    const load = run && {
      job: '1', at: now, visitors: 40, seconds: 10, steps: [], end: 'limit' as const, ...run,
    };
    return loadProblems({
      load: { now: running ? load : null, history: load && !running ? [load] : [] },
    } as unknown as Snapshot).map(({ text, fix }) => `${text} ${fix}`).join(' ');
  };
  const slow = { visitors: 10, held: false, slowMs: 4000 };

  it('says how many visitors are held, and what the limit is', () => {
    expect(words(null)).toBe('');
    expect(words({}, true)).toContain('Um teste está em andamento');
    expect(words({ end: 'done', steps: [step()] })).toBe('');
    expect(words({ steps: [step(), step({ ...slow, cpuPercent: 95 })] }))
      .toContain('Aguenta 5 visitantes ao mesmo tempo. Com 10, as páginas passaram de 4,0 s. O limite é o processador, e o site');
    expect(words({
      steps: [step({ ...slow, cpuPercent: 95, parts: { site: 1, app: 1, api: 2 } })],
    })).toContain('Não aguentou nem o primeiro degrau');
    expect(words({ steps: [step({ ...slow, memoryPercent: 95 })] })).toContain('O limite é a memória');
    expect(words({ steps: [step({ ...slow, failed: 50 })] })).toContain('pedidos falharam');
    expect(words({ steps: [step(slow)] })).toContain('o limite é uma espera');
    expect(words({ end: 'busy' })).toContain('não começou');
    expect(words({ end: 'broken' })).toContain('interrompido');
  });
});

describe('035/AC-017.16: the protections', () => {
  it('leaves out only the local address of the load', () => {
    const limits = readFileSync('infra/server/files/nginx/xnurse-limits.conf', 'utf8');
    expect(limits).toContain('map $server_addr $visitor {\n  default $address;\n  127.0.0.2 "";\n}');
    const generator = readFileSync('infra/server/panel/load-generator.ts', 'utf8');
    expect(generator).toContain("const address = '127.0.0.2';");
    expect(generator).not.toContain('rejectUnauthorized');
  });
});
