import { readFile } from 'node:fs/promises';
import { Agent, request } from 'node:https';
import { cpus } from 'node:os';
import {
  badReadings, isBad, stepOf, stepsUpTo, type Answer, type Host, type LoadLine,
} from './load-steps.ts';
import { coreUse, memoryUse } from './metrics.ts';
import type { LoadEnd, LoadPart } from './views.ts';

/**
 * 035/AC-017.16, AC-017.18 (T-042): the load of the stress test, in the unit xnurse-load. It opens
 * the public names by the local address that nginx does not count (xnurse-limits.conf), checks
 * their certificates as a browser does, and only reads. It writes its state every two seconds.
 * Usage: bun --use-system-ca load-generator.js VISITORS SECONDS
 */
const address = '127.0.0.2';
const readingMs = 2000;
const longestMs = 10_000;
const site = 'x-coach.app';
const api = 'api.x-coach.app';
const pages: readonly (readonly [LoadPart, string, string])[] = [
  ['site', site, '/pt'],
  ['api', api, '/v1/health'],
  ['app', site, '/app/'],
  ['site', site, '/pt/exercises'],
  ['api', api, '/v1/public/exercicios'],
  ['site', site, '/pt/guide'],
  ['api', api, '/v1/public/catalog/categories'],
  ['site', site, '/en/supplements'],
  ['api', api, '/v1/public/alimentos'],
  ['app', site, '/app/'],
  ['site', site, '/pt/glossary'],
  ['api', api, '/v1/public/harm-control'],
];

const [most = 0, seconds = 0] = process.argv.slice(2).map(Number);
const agents = Object.fromEntries([site, api].map((name) => [
  name, new Agent({ keepAlive: true, maxSockets: Infinity, servername: name }),
]));

let answers: Answer[] = [];
let wanted = 0;
let end: LoadEnd | null = null;

function ask([part, name, path]: (typeof pages)[number]): Promise<Answer> {
  const since = performance.now();
  return new Promise((resolve) => {
    const finish = (ok: boolean) => resolve({ part, ok, ms: performance.now() - since });
    const asked = request({
      host: address,
      port: 443,
      servername: name,
      path,
      agent: agents[name],
      signal: AbortSignal.timeout(longestMs),
      headers: { host: name, 'accept-encoding': 'gzip', 'user-agent': 'xnurse-load' },
    }, (answer) => {
      answer.on('error', () => finish(false));
      answer.on('end', () => finish(answer.statusCode === 200));
      answer.resume();
    });
    asked.on('error', () => finish(false));
    asked.end();
  });
}

/** One visitor: the next page when the last one arrived. Each begins at another page. */
async function visit(place: number): Promise<void> {
  for (let count = place; place < wanted && end === null; count += 1) {
    // eslint-disable-next-line no-await-in-loop
    const answer = await ask(pages[count % pages.length]!);
    answers.push(answer);
    if (!answer.ok) {
      // A refusal comes at once, and a loop of them would measure nothing.
      // eslint-disable-next-line no-await-in-loop
      await Bun.sleep(200);
    }
  }
}

let cores = cpus();
let used = process.cpuUsage();
let measured = performance.now();
async function host(): Promise<Host> {
  const now = cpus();
  const own = process.cpuUsage(used);
  const past = performance.now() - measured;
  const each = coreUse(cores, now);
  const { usedBytes, totalBytes } = memoryUse(await readFile('/proc/meminfo', 'utf8'));
  cores = now;
  used = process.cpuUsage();
  measured = performance.now();
  return {
    cpuPercent: each.reduce((sum, value) => sum + value, 0) / Math.max(1, each.length),
    ownPercent: ((own.user + own.system) / 1000 / past / Math.max(1, now.length)) * 100,
    memoryPercent: totalBytes === 0 ? 0 : (usedBytes / totalBytes) * 100,
  };
}

const line: LoadLine = { steps: [], end: null };
const tell = () => { process.stdout.write(`${JSON.stringify({ ...line, end })}\n`); };

process.on('SIGTERM', () => { end ??= 'stopped'; });

/* One step after the other, and one reading after the other: the order is the measure itself. */
/* eslint-disable no-await-in-loop, no-restricted-syntax */
for (const visitors of stepsUpTo(most)) {
  const former = wanted;
  wanted = visitors;
  Array.from({ length: visitors - former }, (_, index) => visit(former + index));
  const since = performance.now();
  const all: Answer[] = [];
  const hosts: Host[] = [];
  let bad = 0;
  while (end === null && performance.now() - since < seconds * 1000) {
    answers = [];
    await Bun.sleep(readingMs);
    const reading = answers;
    all.push(...reading);
    hosts.push(await host());
    bad = isBad(reading) ? bad + 1 : 0;
    if (bad === badReadings) {
      end ??= 'limit';
    }
    line.steps = [
      ...line.steps.filter((step) => step.visitors !== visitors),
      stepOf(visitors, performance.now() - since, all, hosts, end !== 'limit' && !isBad(all)),
    ];
    tell();
  }
  if (end !== null) {
    break;
  }
}
/* eslint-enable no-await-in-loop, no-restricted-syntax */
end ??= 'done';
tell();
process.exit();
