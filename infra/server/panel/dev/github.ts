/**
 * 040/FR-030, FR-031: GitHub in the laboratory, alive. A push starts the real jobs of the
 * project, ten times faster,
 * and then the package. The third push of each four fails in one job. The next push comes some
 * minutes after the last
 * version entered. The programs `git` and `curl` of the laboratory ask it too, so the real
 * release programs run.
 */
import { readlinkSync } from 'node:fs';
import {
  past, people, shaOf, titles,
} from './commits.ts';

const second = 1000;
const day = 86_400_000;
const start = Date.now();
type Push = { index: number; sha: string; at: number; bad: boolean };
const pushes: Push[] = past.map((ago, index) => ({
  index, sha: shaOf(index), at: Math.round(start - ago * day - 560 * second), bad: false,
}));
const push = () => {
  const index = pushes.length;
  pushes.push({
    index, sha: shaOf(index), at: Date.now(), bad: index % 4 === 3,
  });
};

type Plan = { name: string; from: number; to: number; steps: readonly string[]; skipped?: true };
const set = ['Set up job', 'Checkout', 'Set up Bun', 'Restore the cache'] as const;
// From a real run of the project, in seconds of the laboratory.
const checks: readonly Plan[] = [
  {
    name: 'scope', from: 2, to: 5, steps: ['Set up job', 'Which paths changed'],
  },
  {
    name: 'coverage-order', from: 2, to: 6, steps: ['Set up job', 'Order the suites'],
  },
  {
    name: 'verification (0)', from: 7, to: 84, steps: [...set, 'Install', 'Unit tests', 'Coverage'],
  },
  {
    name: 'verification (1)', from: 7, to: 52, steps: [...set, 'Install', 'Unit tests', 'Coverage'],
  },
  {
    name: 'verification (2)', from: 7, to: 34, steps: [...set, 'Install', 'Lint', 'Types'],
  },
  ...[92, 81, 104, 96].map((to, index): Plan => ({
    name: `e2e-main (${index})`, from: 6, to, steps: [...set, 'Install', 'PostgreSQL', 'Build', 'Playwright'],
  })),
  {
    name: 'e2e-isolated', from: 6, to: 70, steps: [...set, 'Install', 'PostgreSQL', 'Playwright'],
  },
  {
    name: 'panel-e2e', from: 6, to: 74, steps: [...set, 'Start the server', 'Journeys', 'Performance'],
  },
  {
    name: 'zap-baseline', from: 6, to: 48, steps: [...set, 'Start the product', 'Scan'],
  },
  {
    name: 'stop-after-zap-baseline', from: 48, to: 48, steps: [], skipped: true,
  },
  {
    name: 'checks', from: 85, to: 88, steps: ['Set up job', 'Every check passed'],
  },
  {
    name: 'e2e', from: 105, to: 112, steps: ['Set up job', 'Join the reports'],
  },
  {
    name: 'sync-dev', from: 113, to: 115, steps: ['Set up job', 'Move dev'],
  },
];
const packing: readonly Plan[] = [
  {
    name: 'verified', from: 118, to: 122, steps: ['Set up job', 'Require a commit of main with every gate'],
  },
  {
    name: 'build', from: 123, to: 138, steps: ['Set up job', 'Checkout', 'Build the package', 'Keep the package'],
  },
  {
    name: 'publish', from: 139, to: 146, steps: ['Set up job', 'Compare with its checksum', 'Attest', 'Publish the package'],
  },
];
const wrong = 'panel-e2e';
const time = (at: number) => new Date(at).toISOString();

const jobOf = (each: Push, id: number, plan: Plan) => {
  const at = (value: number) => each.at + value * second;
  const now = Date.now();
  const bad = each.bad && plan.name === wrong;
  const state = (from: number, to: number, fails: boolean) => ({
    status: (now < from && 'queued') || (now < to && 'in_progress') || 'completed',
    conclusion: now < to ? null : (plan.skipped && 'skipped') || (fails && 'failure') || 'success',
    started_at: now < from ? null : time(from),
    completed_at: now < to ? null : time(to),
  });
  const each1 = (plan.to - plan.from) / Math.max(1, plan.steps.length + 2);
  const last = plan.steps.length - 1;
  return {
    id,
    name: plan.name,
    ...state(at(plan.from), at(plan.to), bad),
    steps: plan.steps.map((name, index) => ({
      name,
      ...state(
        at(plan.from + index * each1),
        at(index === last ? plan.to : plan.from + (index + 1) * each1),
        bad && index === last,
      ),
    })),
  };
};
const plansOf = (each: Push, kind: number) => (kind === 1 ? checks.filter(({ name }) => !each.bad || !['checks', 'e2e', 'sync-dev'].includes(name)) : packing);
const runOf = (each: Push, kind: number) => {
  const now = Date.now();
  const plans = plansOf(each, kind);
  const [from, to] = [
    Math.min(...plans.map((plan) => plan.from)),
    Math.max(...plans.map((plan) => plan.to)),
  ];
  if (kind === 2 && (each.bad || now < each.at + from * second)) return null;
  const done = now >= each.at + to * second;
  return {
    id: (each.index + 1) * 10 + kind,
    name: kind === 1 ? 'CI' : 'Release package',
    path: `.github/workflows/${kind === 1 ? 'ci' : 'release-package'}.yml`,
    display_title: titles[each.index % titles.length],
    head_branch: 'main',
    head_sha: each.sha,
    event: kind === 1 ? 'push' : 'workflow_run',
    status: done ? 'completed' : 'in_progress',
    conclusion: done ? (each.bad && 'failure') || 'success' : null,
    created_at: time(each.at),
    run_started_at: time(each.at + (kind === 1 ? 0 : from * second)),
    updated_at: time(Math.min(now, each.at + to * second)),
  };
};
const runsOf = (each: Push) => [runOf(each, 2), runOf(each, 1)].filter((run) => run !== null);
const isPublished = (sha: string) => {
  const found = pushes.find((each) => each.sha === sha);
  return found !== undefined && !found.bad && Date.now() >= found.at + 146 * second;
};
const compare = (pair: string) => {
  const [from, to] = pair.split('...').map((sha) => pushes.findIndex((each) => each.sha === sha));
  const between = pushes.slice((from ?? -1) + 1, (to ?? -1) + 1);
  const commits = between.flatMap((each) => [2, 1, 0].map((part) => ({
    sha: part === 0 ? each.sha : shaOf(each.index * 40 + part + 200),
    commit: {
      message: titles[(each.index + part * 2) % titles.length],
      author: {
        name: people[(each.index + part) % people.length],
        date: time(each.at - part * 5_400_000),
      },
    },
  })));
  return {
    total_commits: commits.length,
    commits,
    files: [
      ...(between.some(({ index }) => index % 2 === 1) ? ['packages/database/migrations/0042_meal_index.sql'] : []), 'apps/web/src/diary.tsx', 'README.md',
    ].map((filename) => ({ filename })),
  };
};
const logOf = (id: number) => {
  const run = Math.floor(id / 100);
  const each = pushes[Math.floor(run / 10) - 1];
  const plan = each ? plansOf(each, run % 10)[(id % 100) - 1] : undefined;
  if (!each || !plan) return null;
  const lines = plan.steps.flatMap((name, step) => [`##[group]${name}`, ...Array.from({ length: 5 }, (_, index) => `${step * 5 + index + 1} of ${plan.steps.length * 5} done in ${40 + index * 7} ms`), '##[endgroup]']);
  return [...lines, ...(each.bad && plan.name === wrong ? ['\u001b[31m✗ the origin list opens the firewall\u001b[0m', 'Error: expected "Bloqueados" to be visible', '##[error]Process completed with exit code 1.'] : ['✓ all passed'])]
    .map((line, index) => `${time(each.at + plan.from * second + index * 300)} ${line}`).join('\n');
};

let since = Date.now();
setInterval(() => {
  const last = pushes.at(-1)!;
  let inUse = '';
  try { inUse = readlinkSync('/opt/xnurse/current').split('/').at(-1)!; } catch { /* Nothing is in use yet. */ }
  const settled = last.bad ? Date.now() - last.at > 200 * second : inUse === last.sha;
  if (!settled) since = Date.now();
  else if (Date.now() - since > 150 * second) { push(); since = Date.now(); }
}, 5000);
setTimeout(push, 20 * second);

Bun.serve({
  hostname: '127.0.0.1',
  port: 8097,
  fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/lab/main') return new Response(pushes.at(-1)!.sha);
    if (pathname === '/lab/push') { push(); return new Response(pushes.at(-1)!.sha); }
    const wanted = /^\/lab\/package\/(\w+)$/u.exec(pathname)?.[1];
    if (wanted) return new Response(null, { status: isPublished(wanted) ? 200 : 404 });
    if (request.method === 'POST') return new Response(null, { status: 204 });
    const pair = /\/compare\/(.+)$/u.exec(pathname)?.[1];
    if (pair) return Response.json(compare(pair));
    const log = /\/jobs\/(\d+)\/logs$/u.exec(pathname)?.[1];
    if (log) {
      const text = logOf(Number(log)); return text === null
        ? new Response(null, { status: 404 })
        : new Response(text);
    }
    const id = Number(/\/runs\/(\d+)\/jobs$/u.exec(pathname)?.[1] ?? 0);
    if (id > 0) {
      const each = pushes[Math.floor(id / 10) - 1]!;
      const jobs = plansOf(each, id % 10)
        .map((plan, index) => jobOf(each, id * 100 + index + 1, plan));
      return Response.json({ total_count: jobs.length, jobs });
    }
    if (pathname.endsWith('/workflows')) return Response.json({ workflows: [{ path: '.github/workflows/stress.yml' }] });
    const sha = searchParams.get('head_sha');
    const runs = [...pushes].reverse().filter((each) => sha === null || each.sha === sha)
      .flatMap(runsOf);
    return Response.json({ total_count: runs.length, workflow_runs: runs.slice(0, Number(searchParams.get('per_page') ?? 20)) });
  },
});
