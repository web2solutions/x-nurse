import { describe, expect, it } from 'bun:test';
import {
  stageTasks, usualStages, wayOf,
} from '../../../infra/server/panel/client/screens/deploy/model.ts';
import { askOf } from '../../../infra/server/panel/asks.ts';
import Outside, { type PipelineView } from '../../../infra/server/panel/outside.ts';
import { readStages, type ReleaseEvent, type ReleaseView } from '../../../infra/server/panel/release.ts';

const sha = 'a'.repeat(40);
const second = 1000;
const start = Date.parse('2026-12-29T12:00:00Z');
const time = (after: number) => new Date(start + after * second).toISOString();
const run = (id: number, file: string, more: object = {}) => ({
  id, name: file, path: `.github/workflows/${file}.yml`, display_title: 'A change', head_branch: 'main', event: 'push', status: 'completed', conclusion: 'success', created_at: time(0), run_started_at: time(0), updated_at: time(100), ...more,
});
const job = (id: number, name: string, more: object = {}) => ({
  id, name, status: 'completed', conclusion: 'success', started_at: time(5), completed_at: time(65), steps: [], ...more,
});

/** GitHub as a map of its answers, with every address that was asked. */
function github(answers: Record<string, () => unknown>, key = 'example') {
  const asked: string[] = [];
  const clock = { now: start + 30 * second };
  const outside = new Outside({
    fetch: async (address) => {
      const path = address.replace(/^.*x-nurse/u, '');
      asked.push(path);
      const found = Object.entries(answers).find(([name]) => path.startsWith(name));
      return found ? Response.json(found[1]()) : new Response(null, { status: 404 });
    },
    linearKey: '',
    githubKey: key,
    now: () => clock.now,
  });
  return { outside, asked, clock };
}

describe('the jobs behind one version (040/FR-031)', () => {
  const list = (...runs: object[]) => () => ({ workflow_runs: runs });
  const jobs = (...all: object[]) => () => ({ total_count: all.length, jobs: all });

  it('shows the run that moves, and leaves out pull requests and other workflows', async () => {
    const { outside } = github({
      '/actions/runs?': list(
        run(1, 'ci', { conclusion: 'success' }),
        run(2, 'ci', { status: 'in_progress', conclusion: null, run_started_at: time(20) }),
        run(3, 'ci', { event: 'pull_request', run_started_at: time(25) }),
        run(4, 'readme-status'),
      ),
      '/actions/runs/2/jobs': jobs(job(21, 'e2e', { status: 'in_progress', conclusion: null, completed_at: null }), job(22, 'stop', { conclusion: 'skipped' })),
    });
    const { checks, package: made } = await outside.pipeline(sha);
    expect(checks?.id).toBe('2');
    expect(checks?.jobs.map(({ name, state, skipped }) => [name, state, skipped])).toEqual([['e2e', 'running', undefined], ['stop', 'good', true]]);
    expect(made).toBeNull();
  });

  it('keeps the check that passed when a second one of the same commit was cut after the package', async () => {
    const { outside } = github({
      '/actions/runs?': list(run(1, 'ci'), run(2, 'ci', { conclusion: 'cancelled', run_started_at: time(50) }), run(5, 'release-package', { event: 'workflow_run' })),
      '/actions/runs/1/jobs': jobs(job(11, 'e2e')),
      '/actions/runs/5/jobs': jobs(job(51, 'publish')),
    });
    const { checks, package: made } = await outside.pipeline(sha);
    expect([checks?.id, checks?.state, made?.jobs[0]?.name]).toEqual(['1', 'good', 'publish']);
  });

  it('asks the jobs again after the run ends, and then keeps them', async () => {
    let done = false;
    const { outside, asked, clock } = github({
      '/actions/runs?': () => ({ workflow_runs: [run(2, 'ci', done ? {} : { status: 'in_progress', conclusion: null })] }),
      '/actions/runs/2/jobs': () => ({ total_count: 1, jobs: [job(21, 'e2e', done ? {} : { status: 'in_progress', conclusion: null, completed_at: null })] }),
    });
    const state = async () => (await outside.pipeline(sha)).checks?.jobs[0]?.state;
    expect(await state()).toBe('running');
    done = true;
    clock.now = start + 101 * second;
    expect(await state()).toBe('good');
    clock.now = start + 170 * second;
    await state();
    const before = asked.filter((path) => path.includes('/2/jobs')).length;
    clock.now += 60 * second;
    await state();
    expect(asked.filter((path) => path.includes('/2/jobs'))).toHaveLength(before);
  });

  it('asks half as often without a key, and refuses what is no commit', async () => {
    const { outside, asked, clock } = github({ '/actions/runs?': list() }, '');
    await outside.pipeline(sha);
    clock.now += 299 * second;
    await outside.pipeline(sha);
    expect(asked).toHaveLength(1);
    await expect(outside.pipeline('main')).rejects.toThrow('A versão não é válida.');
    expect(askOf({ kind: 'pipeline', commit: sha })).toEqual({ kind: 'pipeline', commit: sha });
    [undefined, 'a'.repeat(39), `${'a'.repeat(39)}/`, 'main'].forEach((commit) => expect(askOf({ kind: 'pipeline', commit })).toBeNull());
  });
});

describe('the parts of a release on the server (040/FR-031)', () => {
  const stages = (...all: [string, number][]) => all.map(([key, at]) => (
    { key, at: start + at * second }
  ));
  const event = (more: Partial<ReleaseEvent> = {}): ReleaseEvent => ({
    at: start + 100 * second, kind: 'release', commit: sha, code: 0, seconds: 100, text: '', stages: readStages(stages(['package', 0], ['backup', 10], ['migrate', 30], ['trial', 40], ['swap', 90])), ...more,
  });
  const release = (more: Partial<ReleaseView> = {}): ReleaseView => ({
    current: 'b'.repeat(40), former: null, since: null, automatic: false, newest: null, running: null, history: [], steps: [], ...more,
  });

  it('takes only the names that the program writes', () => {
    expect(readStages([{ key: 'backup', at: 5 }, { key: '<b>', at: 5 }, { key: 'swap', at: 'x' }, null])).toEqual([{ key: 'backup', at: 5 }]);
    expect(readStages('package')).toEqual([]);
    expect(readStages(Array.from({ length: 50 }, () => ({ key: 'swap', at: 1 })))).toHaveLength(20);
  });

  it('names the part that failed, also when the former version came back', () => {
    const back = readStages(stages(['package', 0], ['trial', 10], ['swap', 20], ['back', 30]));
    const tasks = stageTasks({
      stages: back, endedAt: start + 40 * second, code: 3, usual: {}, planned: false,
    });
    expect(tasks.map(({ stage, state }) => [stage, state])).toEqual([['package', 'good'], ['trial', 'good'], ['swap', 'bad'], ['back', 'good']]);
    expect(stageTasks({
      stages: back.slice(0, 2), endedAt: start + 20 * second, code: 1, usual: {}, planned: false,
    }).at(-1)?.state).toBe('bad');
  });

  it('measures only the releases that worked', () => {
    const slow = event({ code: 3, stages: readStages(stages(['package', 0], ['swap', 90])) });
    expect(usualStages([event(), slow, event({ kind: 'return' })])).toEqual({
      package: 10_000, backup: 20_000, migrate: 10_000, trial: 50_000, swap: 10_000,
    });
    expect(usualStages([{
      at: start, kind: 'release', commit: sha, code: 0, seconds: 1, text: '',
    }])).toEqual({});
  });

  it('plans the load of the seeds only where a release already did it (019/FR-013)', () => {
    const planned = (usual: Parameters<typeof stageTasks>[0]['usual']) => stageTasks({
      stages: readStages(stages(['migrate', 0])), endedAt: null, code: 0, usual, planned: true,
    }).map(({ stage }) => stage);
    expect(planned({})).toEqual(['migrate', 'trial', 'swap']);
    expect(planned({ seed: 5 })).toEqual(['migrate', 'seed', 'trial', 'swap']);
  });

  it('foresees the end from each part, and says when nobody can know', () => {
    const running = {
      commit: sha, at: start, stages: readStages(stages(['package', 0], ['backup', 4])), pages: null,
    };
    const way = (history: ReleaseEvent[], pipeline: PipelineView | null = null) => wayOf({
      commit: sha,
      pipeline,
      before: null,
      release: release({ running, history }),
      event: undefined,
      now: start
        + 9 * second,
    });
    const good = { ...run(1, 'ci'), jobs: [] };
    const passed = {
      id: '1', name: 'CI', title: '', branch: 'main', event: 'push', state: 'good' as const, at: start, endedAt: start, url: '', jobs: [],
    };
    expect(good.id).toBe(1);
    const known = way([event()], {
      commit: sha, at: start, checks: passed, package: passed,
    });
    // The package took 4 s and not 10 s, so the 6 s that it won are not waited for.
    expect(known.endsAt).toBe(start + (9 + 15 + 10 + 50 + 10) * second);
    expect(known.tasks.map(({ state }) => state)).toEqual(['good', 'running', 'waiting', 'waiting', 'waiting']);
    expect(way([]).endsAt).toBeNull();
  });

  it('is settled in use, and after a failure', () => {
    const view = (current: string, code: number) => wayOf({
      commit: sha,
      pipeline: null,
      before: null,
      release: release({
        current,
        history: [event({ code })],
      }),
      event: event({ code }),
      now: start,
    });
    expect(view(sha, 0).phases.at(-1)?.state).toBe('good');
    const failed = view('b'.repeat(40), 1);
    expect([failed.settled, failed.endsAt, failed.phases.find(({ key }) => key === 'server')?.state]).toEqual([true, null, 'bad']);
    expect(view('b'.repeat(40), 0).phases.at(-1)?.state).toBe('cancelled');
  });
});
