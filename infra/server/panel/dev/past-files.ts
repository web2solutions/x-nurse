/**
 * The files that the releases, the load tests, and the copies leave on a server, for the
 * laboratory only.
 */
import {
  chownSync, statSync, utimesSync, writeFileSync,
} from 'node:fs';
import { failed, past, shaOf } from './commits.ts';
import type { LoadRun } from '../views.ts';

const day = 86_400_000;
const now = Date.now();

// The releases, in the file that `xnurse-release` writes.
const state = '/var/lib/xnurse';
const long = {
  package: 9, backup: 22, migrate: 31, seed: 12, trial: 108, swap: 24, prepare: 3, back: 11,
} as const;
writeFileSync(`${state}/releases.jsonl`, past.map((ago, index) => {
  const bad = index === failed;
  const keys: readonly (keyof typeof long)[] = bad ? ['package', 'backup', 'migrate', 'seed', 'trial', 'swap', 'back'] : ['package', 'backup', 'migrate', 'seed', 'trial', 'swap'];
  const seconds = keys.reduce((sum, key) => sum + long[key] + index, 0);
  const at = Math.round(now - ago * day);
  let next = at - seconds * 1000;
  return JSON.stringify({
    at,
    kind: 'release',
    commit: shaOf(index),
    code: bad ? 3 : 0,
    seconds,
    text: bad ? `the former version is back in 11 s: ${shaOf(index - 1)}` : `${shaOf(index)} is in use`,
    stages: keys.map((key) => {
      const began = next; next += (long[key]
        + index) * 1000; return { key, at: began };
    }),
  });
}).join('\n').concat('\n'));

// Three tests of the load, each better than the one before.
const run = (ago: number, best: number, end: LoadRun['end']): LoadRun => ({
  job: '',
  at: Math.round(now - ago * day),
  visitors: 160,
  seconds: 20,
  end,
  steps: [5, 10, 20, 40, 80, 160].filter((visitors) => visitors <= best * 2).map((visitors) => {
    const load = visitors / best;
    const slowMs = Math.round(120 + 900 * load ** 3);
    return {
      visitors,
      seconds: 20,
      requests: Math.round(visitors * 38),
      failed: load > 1.5 ? Math.round(visitors * 3) : 0,
      halfMs: Math.round(slowMs * 0.4),
      slowMs,
      parts: { site: Math.round(slowMs * 0.5), app: Math.round(slowMs * 0.2), api: slowMs },
      cpuPercent: Math.min(99, 14 + 62 * load),
      ownPercent: Math.min(20, visitors / 9),
      memoryPercent: 24 + 14 * load,
      held: load <= 1.5,
    };
  }),
});
writeFileSync('/var/lib/xnurse-load/runs.jsonl', `${[run(20, 40, 'limit'), run(8, 60, 'limit'), run(1, 90, 'limit')].map((each) => JSON.stringify(each)).join('\n')}\n`);

// A copy for each night, but two.
const { uid, gid } = statSync(`${state}/backups`);
Array.from({ length: 24 }, (_, index) => index).filter((ago) => ago !== 6 && ago !== 13)
  .forEach((ago) => {
    const at = new Date(now - ago * day);
    at.setUTCHours(6, 0, 12, 0);
    if (at.getTime() > now) return;
    const file = `${state}/backups/xnurse-${at.toISOString().replaceAll(/[-:]/gu, '').slice(0, 15)}Z.dump.age`;
    writeFileSync(
      file,
      Buffer.alloc(Math.round((19 - ago * 0.31 + ((ago * 7) % 5) * 0.12) * 1_000_000)),
    );
    chownSync(file, uid, gid);
    utimesSync(file, at, at);
  });
