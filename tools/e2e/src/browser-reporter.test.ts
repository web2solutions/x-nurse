import {
  afterEach, expect, test,
} from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import BrowserReporter from './browser-reporter.ts';

const roots: string[] = [];
const env = {
  XNU_CI_WORKFLOW_ID: 'flow',
  // CircleCI names the receipt folder by its workspace: the fixture must not inherit one.
  XNU_CI_WORKSPACE_ID: '',
  XNU_CI_SHA: 'a'.repeat(40),
  XNU_CI_JOB: 'e2e-main',
  XNU_CI_NODE_INDEX: '2',
  XNU_CI_NODE_TOTAL: '4',
  CI: 'true',
};

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-report-'));
  roots.push(root);
  const item = {
    id: `${'f'.repeat(20)}-${'3'.repeat(20)}`,
    location: { file: path.join(root, 'e2e/customer.spec.ts') },
    results: [{ status: 'failed', duration: 101 }, { status: 'passed', duration: 453 }],
  };
  return { root, item };
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

test('024/AC-012.1 keeps file durations, attempts and identifiers without stdout or private details', () => {
  const { root, item } = fixture();
  const source = { ...item, title: 'private' };
  BrowserReporter.publish(root, env, [source]);
  const raw = readFileSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/main-2.json'), 'utf8');
  expect(raw).not.toContain('private');
  expect(JSON.parse(raw)).toMatchObject({
    cases: [{
      file: 'e2e/customer.spec.ts', id: item.id, attempts: ['failed', 'passed'], duration: 554,
    }],
  });
  expect(() => BrowserReporter.publish(root, { ...env, XNU_CI_NODE_TOTAL: '3' }, [item])).toThrow();
  expect(() => BrowserReporter.publish(root, { ...env, XNU_CI_NODE_INDEX: '4' }, [item])).toThrow();
  expect(() => BrowserReporter.publish(root, { ...env, XNU_CI_JOB: 'unknown' }, [item])).toThrow();
});

test('024/AC-012.1 discovery is independent from actual browser execution', () => {
  const { root, item } = fixture();
  BrowserReporter.publish(root, { ...env, XNU_BROWSER_DISCOVERY: '1' }, [{ ...item, results: [] }]);
  expect(existsSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/inventory-main.json'))).toBe(true);
  expect(existsSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/main-2.json'))).toBe(false);
  expect(BrowserReporter.lane({ ...env, XNU_CI_JOB: 'e2e' })).toBe('legal');
  expect(BrowserReporter.lane({ ...env, XNU_CI_JOB: 'e2e-isolated', E2E_SUITE: 'guide-seed' })).toBe('guide-seed');
  expect(BrowserReporter.lane({ ...env, XNU_CI_JOB: 'e2e-main (3)' })).toBe('main-2');
});

test('027/FR-004 an empty slice fails without masking diagnostics as rejected', async () => {
  const { root } = fixture();
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [] });
  const savedEnv = { ...process.env };
  const savedWrite = process.stderr.write.bind(process.stderr);
  let message = '';
  process.stderr.write = ((chunk: string | Uint8Array) => {
    message += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    Object.assign(process.env, env, { XNU_BROWSER_EVIDENCE: '1', XNU_BROWSER_JUNIT: '1' });
    const result = await reporter.onEnd({ startTime: new Date(), duration: 12, status: 'passed' });
    expect(result.status).toBe('failed');
    expect(message).toContain('No browser tests ran');
    expect(message).not.toContain('diagnostics or evidence rejected');
  } finally {
    process.stderr.write = savedWrite;
    ['XNU_BROWSER_EVIDENCE', 'XNU_BROWSER_JUNIT'].forEach((key) => {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    });
  }
});

test('024/AC-004.1 reporter preserves an interrupted run and rejects any write error', async () => {
  const { root, item } = fixture();
  const reporter = new BrowserReporter();
  const saved = { ...process.env };
  try {
    delete process.env.CI;
    delete process.env.XNU_BROWSER_JUNIT;
    expect(BrowserReporter.reporters('results')).toBe('list');
    Object.assign(process.env, env, { XNU_BROWSER_EVIDENCE: '1' });
    delete process.env.XNU_BROWSER_DISCOVERY;
    const safe: ReturnType<typeof BrowserReporter.reporters> = [
      ['./tools/e2e/src/browser-reporter.ts', { suite: 'guide-seed' }],
    ];
    expect(BrowserReporter.reporters('playwright-report-guide-seed')).toEqual(safe);
    delete process.env.XNU_BROWSER_EVIDENCE;
    expect(BrowserReporter.reporters('playwright-report-guide-seed')).toEqual(safe);
    process.env.XNU_BROWSER_EVIDENCE = '1';
    reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
    const result = { startTime: new Date(), duration: 32 };
    expect((await reporter.onEnd({ ...result, status: 'interrupted' })).status).toBe('interrupted');
    expect((await reporter.onEnd({ ...result, status: 'passed' })).status).toBe('passed');
    expect((await reporter.onEnd({ ...result, status: 'passed' })).status).toBe('failed');
  } finally {
    [...Object.keys(env), 'XNU_BROWSER_EVIDENCE', 'XNU_BROWSER_DISCOVERY', 'XNU_BROWSER_JUNIT']
      .forEach((key) => {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      });
  }
});

test('027/AC-007.1 writes browser JUnit for a local Smarter Testing run', () => {
  const { root, item } = fixture();
  const saved = { ...process.env };
  try {
    delete process.env.CI;
    process.env.XNU_BROWSER_JUNIT = '1';
    expect(BrowserReporter.reporters('playwright-report')).toEqual([
      ['./tools/e2e/src/browser-reporter.ts', { suite: 'main' }],
    ]);
    BrowserReporter.writeResults(root, { XNU_BROWSER_LANE: 'e2e-main' }, [{
      ...item,
      results: [{ status: 'failed', duration: 40 }],
    }]);
    const xml = readFileSync(path.join(root, 'browser-junit/e2e-main.xml'), 'utf8');
    expect(xml).toContain('file="e2e/customer.spec.ts"');
    expect(xml).toContain('<failure/>');
  } finally {
    ['CI', 'XNU_BROWSER_JUNIT'].forEach((key) => {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    });
  }
});

test('024/FR-013 CI publishes only allowlisted browser diagnostics', () => {
  const circle = readFileSync('.circleci/pipeline.yml', 'utf8');
  const github = readFileSync('.github/workflows/ci.yml', 'utf8');
  expect(circle.match(/path: playwright-report\/diagnostics$/gmu)).toHaveLength(3);
  expect(github).toContain('path: playwright-report/diagnostics/*.json');
  [circle, github].forEach((config) => {
    expect(config).not.toMatch(/^\s*(?:path: )?(?:playwright-report(?:-[\w-]+)?|test-results)\/?$/mu);
  });
});

test('024/FR-013 a failed attempt keeps its location and timing without private payloads', async () => {
  const { root, item } = fixture();
  const sentinel = 'private-credential-and-response';
  const source = {
    ...item,
    title: sentinel,
    location: { ...item.location, line: 27, column: 3 },
    results: [{
      status: 'failed',
      duration: 34,
      stdout: [sentinel],
      stderr: [sentinel],
      attachments: [{ name: 'trace', body: Buffer.from(sentinel) }],
      errors: [{ message: sentinel, stack: sentinel }],
    }],
  };
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [source] });
  reporter.onTestEnd(source, source.results[0]!);
  const result = await reporter.onEnd({ startTime: new Date(), duration: 51, status: 'failed' });
  expect(result.status).toBe('failed');
  const report = readFileSync(path.join(root, 'playwright-report/diagnostics/main.json'), 'utf8');
  expect(report).not.toContain(sentinel);
  expect(JSON.parse(report)).toMatchObject({
    status: 'failed',
    duration: 51,
    cases: [{
      id: item.id,
      file: 'e2e/customer.spec.ts',
      line: 27,
      attempts: [{ status: 'failed', duration: 34 }],
    }],
  });
  expect(existsSync(path.join(root, 'tools/e2e/.e2e-receipts'))).toBe(false);
});

test('024/FR-013 unsafe metadata cannot enter diagnostics', async () => {
  const { root, item } = fixture();
  const unsafe = [
    { ...item, id: 'unexpected token' },
    { ...item, location: { file: '/private/catalog.ts' } },
    { ...item, location: { ...item.location, line: -1 } },
    { ...item, results: [{ status: 'private message', duration: 10 }] },
    { ...item, results: [{ status: 'passed', duration: Number.NaN }] },
  ];
  const check = async (entry: typeof item) => {
    const reporter = new BrowserReporter();
    reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [entry] });
    const result = await reporter.onEnd({ startTime: new Date(), duration: 41, status: 'passed' });
    expect(result.status).toBe('failed');
  };
  await Promise.all(unsafe.map(check));
  const invalidSuite = new BrowserReporter({ suite: '../other' });
  invalidSuite.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
  const result = await invalidSuite.onEnd({ startTime: new Date(), duration: 41, status: 'passed' });
  expect(result.status).toBe('failed');
  expect(existsSync(path.join(root, 'playwright-report/other.json'))).toBe(false);
  expect(existsSync(path.join(root, 'playwright-report/diagnostics/main.json'))).toBe(false);
});

test('024/FR-013 Playwright keeps retry diagnostics and never publishes the original failure payload', () => {
  const { root } = fixture();
  const sentinel = 'test-only-private-response';
  mkdirSync(path.join(root, 'tools/e2e'), { recursive: true });
  symlinkSync(path.resolve('tools/e2e/src'), path.join(root, 'tools/e2e/src'), 'dir');
  symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'dir');
  mkdirSync(path.join(root, 'e2e'));
  writeFileSync(path.join(root, 'playwright.config.ts'), `
    import BrowserReporter from './tools/e2e/src/browser-reporter.ts';
    export default {
      testDir: 'e2e',
      retries: 1,
      reporter: BrowserReporter.reporters('playwright-report'),
    };
  `);
  writeFileSync(path.join(root, 'e2e/nutrition-privacy.spec.ts'), `
    import { test } from '@playwright/test';
    test('${sentinel}', async ({}, info) => {
      console.log('${sentinel}');
      console.error('${sentinel}');
      await info.attach('state', { body: Buffer.from('${sentinel}') });
      await test.step('AC-015.4/read', async () => {
        if (info.retry === 0) throw new Error('click: Error: strict mode violation: ${sentinel}');
      });
    });
  `);
  // 024/AC-012.1: a serial retry replays past successes and runs deferred cases.
  writeFileSync(path.join(root, 'e2e/serial.spec.ts'), `
    import { test, expect } from '@playwright/test';
    test.describe.configure({ mode: 'serial' });
    test('earlier', () => expect(true).toBe(true));
    test('trigger', async ({}, info) => expect(info.retry).toBe(1));
    test('deferred', async ({}, info) => expect(info.retry).toBe(1));
  `);
  const child = spawnSync(process.execPath, [
    '--no-orphans', '--no-env-file', '--preload', path.resolve('tools/toolchain/runtime.cjs'),
    path.resolve('node_modules/@playwright/test/cli.js'), 'test', '--workers=1',
  ], {
    cwd: root,
    encoding: 'utf8',
    timeout: 45_000,
    env: {
      ...process.env,
      ...env,
      XNU_BROWSER_DISCOVERY: '0',
      XNU_BROWSER_EVIDENCE: '1',
      // Bun parallel workers export this Jest marker. The child is the Playwright CLI.
      JEST_WORKER_ID: '',
    },
  });
  expect(child.status, child.stderr).toBe(0);
  expect(child.stdout.match(/AC-015\.4 failed stage read/g)).toHaveLength(1);
  expect(child.stdout).toContain('e2e/nutrition-privacy.spec.ts:3');
  expect(child.stdout).toMatch(/Browser failure location: e2e\/nutrition-privacy\.spec\.ts [a-f0-9-]+ line=[1-9][0-9]* column=[1-9][0-9]*/u);
  expect(child.stdout).toMatch(/Browser failure kind: e2e\/nutrition-privacy\.spec\.ts [a-f0-9-]+ selector-ambiguity/u);
  expect(child.stdout + child.stderr).not.toContain(sentinel);
  const safe = readFileSync(path.join(root, 'playwright-report/diagnostics/main.json'), 'utf8');
  expect(safe).not.toContain(sentinel);
  const report = JSON.parse(safe);
  expect(report.status).toBe('passed');
  expect(report.cases[0]).toMatchObject({
    line: 3, attempts: [{ status: 'failed' }, { status: 'passed' }],
  });
  const receipt = readFileSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/main-2.json'), 'utf8');
  expect(receipt).not.toContain(sentinel);
  expect(JSON.parse(receipt)).toMatchObject({
    cases: [
      { attempts: ['failed', 'passed'] },
      { attempts: ['passed', 'passed'] },
      { attempts: ['failed', 'passed'] },
      { attempts: ['skipped', 'passed'] },
    ],
  });
  expect(existsSync(path.join(root, 'playwright-report/index.html'))).toBe(false);
}, 60_000);

test('024/T-019 AC-012.1 a failed meal step exposes only a fixed stage code', () => {
  const bad = { category: 'test.step', title: 'private value', error: { message: 'secret' } };
  const write = { ...bad, title: 'AC-015.4/write' };
  expect(BrowserReporter.failureStage([{ ...bad, title: 'AC-015.4/frozen-time' }])).toBe('frozen-time');
  expect(BrowserReporter.failureStage([bad, write])).toBe('write');
  expect(BrowserReporter.failureStage([bad])).toBeUndefined();
  expect(BrowserReporter.failureStage([{ ...write, error: undefined }])).toBeUndefined();
  expect(BrowserReporter.failureStage([{ ...write, category: 'hook' }])).toBeUndefined();
  expect(BrowserReporter.failureStage([{ ...write, title: 'AC-015.4/write password' }]))
    .toBeUndefined();
});

test('024/T-011 XNU-363 reports fixed catalog stages and durations only', () => {
  const ready = { category: 'test.step', title: '007/mobile-ready', duration: 120 };
  expect(BrowserReporter.catalogTimes([
    ready,
    { ...ready, title: '007/mobile-ready private' },
    { ...ready, title: '007/mobile-capture', duration: -1 },
    { ...ready, duration: Number.NaN },
    { ...ready, category: 'hook' },
    { ...ready, title: '007/desktop-capture', error: { message: 'private' } },
  ])).toEqual(['mobile-ready=120ms', 'desktop-capture=120ms']);
});

test('024/FR-013 browser failures expose only validated current-test source positions', () => {
  const { root, item } = fixture();
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
  const secret = 'private-diagnostic-payload';
  const location = { file: item.location.file, line: 17, column: 9 };
  const hostile = Object.defineProperty({}, 'location', { get() { throw new Error(secret); } });
  let lineReads = 0;
  const changing = Object.defineProperty({ file: item.location.file, column: 9 }, 'line', {
    get() {
      lineReads += 1;
      return lineReads <= 5 ? 17 : secret;
    },
  });
  const errors = [
    { location: changing },
    {
      location, message: secret, stack: secret, snippet: secret, cause: secret,
    },
    { location: { ...location, file: 'e2e/customer.spec.ts' } },
    { location: { ...location, file: path.join(root, `e2e/${secret}.spec.ts`) } },
    { location: { ...location, file: `${root}/e2e/sub/../customer.spec.ts` } },
    { location: { ...location, file: '../../outside.spec.ts' } },
    ...[0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, secret]
      .map((line) => ({ location: { ...location, line } })),
    ...[undefined, 0, -1, 1.5, secret].map((column) => ({ location: { ...location, column } })),
    { location: null }, { location: secret }, {}, null, hostile,
  ];
  const savedWrite = process.stdout.write;
  let output = '';
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  try {
    reporter.onTestEnd(item, { status: 'failed', duration: 10, errors });
    reporter.onTestEnd(item, { status: 'passed', duration: 11, errors });
  } finally {
    process.stdout.write = savedWrite;
  }
  expect(output).toBe(
    `Browser failure location: e2e/customer.spec.ts ${item.id} line=17 column=9\n`
      + `Browser failure kind: e2e/customer.spec.ts ${item.id} other\n`
      + `e2e/customer.spec.ts:0 ${item.id} failed 10ms\n`
      + `e2e/customer.spec.ts:0 ${item.id} passed 11ms\n`,
  );
  expect(output).not.toContain(secret);
  expect(lineReads).toBe(1);
});

test('024/FR-013 bounds locations without changing attempts', async () => {
  const { root, item } = fixture();
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
  const errors = [1, 2, 3, 4, 5].map((line) => ({
    location: { file: item.location.file, line, column: 1 },
  }));
  const savedWrite = process.stdout.write;
  let output = '';
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  try {
    reporter.onTestEnd(item, { status: 'timedOut', duration: 30, errors });
  } finally {
    process.stdout.write = savedWrite;
  }
  expect(output.match(/Browser failure location:/gu)).toHaveLength(3);
  expect(output).toContain(`e2e/customer.spec.ts:0 ${item.id} timedOut 30ms`);
  expect(output).not.toContain('line=4');
  const savedCI = process.env.CI;
  try {
    delete process.env.CI;
    reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, {
      allTests: () => [{ ...item, results: [{ status: 'timedOut', duration: 30, errors }] }],
    });
    await reporter.onEnd({ status: 'timedout', duration: 30, startTime: new Date() });
    const raw = readFileSync(path.join(root, 'playwright-report/diagnostics/main.json'), 'utf8');
    expect(JSON.parse(raw).cases[0].attempts).toEqual([{ status: 'timedOut', duration: 30 }]);
    expect(raw).not.toContain('location');
  } finally {
    if (savedCI === undefined) delete process.env.CI;
    else process.env.CI = savedCI;
  }
});

test('024/T-056 024/FR-013 classifies only anchored Playwright failure prefixes', () => {
  const cases = [
    ['Error: locator.click: Error: strict mode violation: private locator', 'selector-ambiguity'],
    ['Error: locator.fill: Error: strict mode violation: private locator', 'selector-ambiguity'],
    ['Error: click: Error: strict mode violation: private locator', 'selector-ambiguity'],
    ['TimeoutError: click: Timeout 100ms exceeded.\nprivate call log', 'timeout'],
    ['Error: click: Target page, context or browser has been closed', 'target-closed'],
    ['TimeoutError: locator.click: Timeout 30000ms exceeded.\nprivate call log', 'timeout'],
    ['Error: locator.click: Test timeout of 120000ms exceeded.\nprivate call log', 'timeout'],
    ['Test timeout of 120000ms exceeded.', 'timeout'],
    ['Error: page.goto: Target page, context or browser has been closed\nprivate call log', 'target-closed'],
    ['Error: locator.click: Target page, context or browser has been closed', 'target-closed'],
  ] as const;
  cases.forEach(([message, kind]) => expect(BrowserReporter.failureKind({ message })).toBe(kind));
  [
    'private locator strict mode violation: private value',
    'Error: expect(locator).toHaveText: strict mode violation: private value',
    'Error: private Timeout 30000ms exceeded.',
    'Error: locator.click: private failure\nError: strict mode violation: private value',
    'Error: locator.click: private failure\nTimeout 30000ms exceeded.',
    'Error: private: Error: strict mode violation: private locator',
    'Error: locator.privateMethod: Error: strict mode violation: private locator',
    'TimeoutError: locator.privateMethod: Timeout 100ms exceeded.',
    'Error: page.privateMethod: Target page, context or browser has been closed',
    'Error: click: private failure\nError: strict mode violation: private locator',
    'Error: locator.click: Target page, context or browser has been closed private suffix',
    'TimeoutError: locator.click: Timeout -1ms exceeded.',
    'TimeoutError: locator.click: Timeout 9999999999ms exceeded.',
    'Error: locator.click: Error: strict mode violation',
    'Error: locator.click: Error: strict mode violation: '.padEnd(16_385, 'x'),
    '',
  ].forEach((message) => expect(BrowserReporter.failureKind({ message })).toBe('other'));
});

test('024/T-056 024/FR-013 ignores coercion, inherited messages, accessors and proxies', () => {
  let reads = 0;
  const hostile = () => { reads += 1; throw new Error('private getter'); };
  const accessor = Object.defineProperty({}, 'message', { get: hostile });
  const inherited: unknown = Object.create(accessor);
  const boxed = { toString: hostile, valueOf: hostile, [Symbol.toPrimitive]: hostile };
  const proxy = new Proxy({}, {
    get: hostile, getOwnPropertyDescriptor: hostile, has: hostile, getPrototypeOf: hostile,
  });
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  [
    null, undefined, false, 10, 'Error: locator.click: Error: strict mode violation: private',
    {}, accessor, inherited, proxy, revoked.proxy, { message: boxed },
    { message: undefined }, { message: 2 }, { message: ['private'] },
  ].forEach((error) => expect(BrowserReporter.failureKind(error)).toBe('other'));
  expect(reads).toBe(0);
});

test('024/T-059 024/FR-013 recognizes only proved canonical bare counterparts', () => {
  const cases = [
    ['Error: fill: Error: strict mode violation: private locator', 'selector-ambiguity'],
    ['Error: goto: Target page, context or browser has been closed', 'target-closed'],
    ['TimeoutError: goto: Timeout 100ms exceeded.\nprivate call log', 'timeout'],
    ['Error: newPage: Target page, context or browser has been closed', 'target-closed'],
    ['Error: browserContext.newPage: Target page, context or browser has been closed', 'target-closed'],
    ['TimeoutError: frame.goto: Timeout 100ms exceeded.', 'timeout'],
  ] as const;
  cases.forEach(([message, kind]) => expect(BrowserReporter.failureKind({ message })).toBe(kind));
  [
    'Error: privateMethod: Error: strict mode violation: private locator',
    'Error: goto: Error: strict mode violation: private locator',
    'Error: newPage: Error: strict mode violation: private locator',
    'Error: fill: private failure\nError: strict mode violation: private locator',
    'Error: newPage: Target page, context or browser has been closed private suffix',
  ].forEach((message) => expect(BrowserReporter.failureKind({ message })).toBe('other'));
});

test('024/T-056 024/FR-013 bounds error entries and never invokes their input methods', () => {
  const { root, item } = fixture();
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
  const secret = 'private-entry-data';
  let reads = 0;
  const hostile = () => { reads += 1; throw new Error(secret); };
  const primary = { message: `Error: locator.click: Error: strict mode violation: ${secret}` };
  const entries = [primary];
  Object.defineProperty(entries, 'flatMap', { get: hostile });
  Object.defineProperty(entries, Symbol.iterator, { get: hostile });
  const accessor: unknown[] = [];
  Object.defineProperty(accessor, '0', { get: hostile });
  const proxy = new Proxy([], {
    get: hostile, getOwnPropertyDescriptor: hostile, has: hostile, getPrototypeOf: hostile,
  });
  const many: unknown[] = [];
  many.length = 1_000_000_000;
  Object.defineProperty(many, '64', { get: hostile });
  const savedWrite = process.stdout.write;
  let output = '';
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  try {
    [entries, accessor, proxy, many].forEach((errors) => {
      reporter.onTestEnd(item, { status: 'failed', duration: 11, errors });
    });
  } finally {
    process.stdout.write = savedWrite;
  }
  expect(reads).toBe(0);
  expect(output.match(/Browser failure kind:.* selector-ambiguity\n/gu)).toHaveLength(1);
  expect(output.match(/Browser failure kind:.* other\n/gu)).toHaveLength(3);
  expect(output.match(/ failed 11ms\n/gu)).toHaveLength(4);
  expect(output).not.toContain(secret);
});

test('024/T-056 024/FR-013 failure kinds stay out of receipts and retain validated identities', async () => {
  const { root, item } = fixture();
  const secret = 'private-kind-source';
  const source = {
    ...item,
    results: [{
      status: 'failed',
      duration: 10,
      errors: [{ message: `Error: locator.click: Error: strict mode violation: ${secret}` }],
    }],
  };
  const reporter = new BrowserReporter();
  reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [source] });
  const savedWrite = process.stdout.write;
  let output = '';
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  try {
    expect(() => reporter.onTestEnd({ ...source, id: secret }, source.results[0]!)).toThrow();
    expect(output).toBe('');
    reporter.onTestEnd(source, source.results[0]!);
    expect(output).toBe(`Browser failure kind: e2e/customer.spec.ts ${item.id} selector-ambiguity\n`
      + `e2e/customer.spec.ts:0 ${item.id} failed 10ms\n`);
    expect((await reporter.onEnd({ startTime: new Date(), duration: 10, status: 'failed' })).status)
      .toBe('failed');
  } finally {
    process.stdout.write = savedWrite;
  }
  const raw = readFileSync(path.join(root, 'playwright-report/diagnostics/main.json'), 'utf8');
  expect(raw).not.toContain(secret);
  expect(raw).not.toContain('selector-ambiguity');
  expect(raw).not.toContain('message');
  expect(JSON.parse(raw).cases[0].attempts).toEqual([{ status: 'failed', duration: 10 }]);
});
