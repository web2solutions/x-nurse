import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'bun:test';
import ProviderCli from './cli.ts';

const sha = '0f855d4ddcebf7cbf1cd492d62c18696b8626331';
const before = 'a'.repeat(40);
const tested = 'b'.repeat(40);
const workflow = '0f5127c5-d37b-4ab6-89ee-a0d84aaee289';
const job = 'acb6ae0f-df57-4052-97d8-c2cc7413f201';
const statusUrl = `https://app.circleci.com/workflow/${workflow}/job/${job}`;
const secrets = { owner: 'sentinel-owner', circle: 'sentinel-circle', actions: 'sentinel-actions' };

// Recorded on 2026-12-16 from the refused CircleCI job of this repository.
const noCredit = {
  type: 'error',
  message: 'This job has been blocked because no credits are available on your plan. Please upgrade to continue building.',
  reason: 'free-plan-no-credits-available',
};
// Recorded on 2026-12-14 from GitHub Actions run 49401559275 of this repository.
const billing = 'The job was not started because recent account payments have failed or your spending'
  + " limit needs to be increased. Please check the 'Billing & plans' section in your settings";
const refusedJob = (id: number, name: string) => ({
  id, name, status: 'completed', conclusion: 'failure', runner_id: 0, runner_name: '', steps: [],
});
const refusedJobs = [refusedJob(152052481905, 'e2e'), refusedJob(152052482624, 'checks')];
const startedJob = { ...refusedJobs[0], runner_id: 21, steps: [{ name: 'Set up job' }] };
const refusedRun = { id: 49401559275, status: 'completed', conclusion: 'failure' };
const skippedRun = { id: 1, status: 'completed', conclusion: 'skipped' };
const waitingRun = { id: 2, status: 'queued', conclusion: null };
const waitingJob = {
  id: 3, name: 'coverage-order', status: 'queued', conclusion: null, runner_id: null, steps: [],
};

type World = {
  provider?: string | undefined;
  messages?: unknown;
  runs: unknown[];
  jobs: Record<number, unknown[]>;
  annotations: string[] | number;
  heads: string[];
  workflowState: string;
  statuses: Record<string, string>;
  commits: Record<string, { tree: string; parents: string[] }>;
  runsOf: Record<string, unknown[]>;
  /** Jobs of earlier attempts, by run. */
  attempts: Record<number, unknown[]>;
  down?: string;
};

/** Both services with recorded answers. It keeps every write and every credential it received. */
class Services {
  readonly writes: string[] = [];

  readonly credentials = new Map<string, string>();

  pauses = 0;

  onPause?: () => void;

  constructor(readonly world: World) {}

  static with(changes: Partial<World> = {}): Services {
    return new Services({
      provider: 'circleci',
      messages: [noCredit],
      runs: [skippedRun],
      jobs: { [refusedRun.id]: refusedJobs, [waitingRun.id]: [waitingJob] },
      annotations: [billing],
      heads: ['feature'],
      workflowState: 'active',
      statuses: {},
      commits: { [sha]: { tree: 'one', parents: [before] } },
      runsOf: {},
      attempts: {},
      ...changes,
    });
  }

  private circle(route: string): unknown {
    if (route === `/api/v2/workflow/${workflow}/job`) {
      return { items: [{ id: 'other', job_number: 1 }, { id: job, job_number: 4120 }] };
    }
    if (route === '/api/v2/project/gh/web2solutions/x-nurse/job/4120') return { messages: this.world.messages };
    return undefined;
  }

  private github(route: string): unknown {
    const { world } = this;
    const path = route.replace('/repos/web2solutions/x-nurse/', '');
    if (path === 'actions/variables/CI_PROVIDER') return world.provider && { name: 'CI_PROVIDER', value: world.provider };
    if (path === 'actions/workflows/ci.yml') return { state: world.workflowState };
    if (path === `commits/${sha}/branches-where-head`) return world.heads.map((name) => ({ name }));
    if (path.startsWith(`actions/workflows/ci.yml/runs?head_sha=${sha}`)) {
      return {
        workflow_runs: world.runs.map((run) => ({
          head_branch: 'main', event: 'push', head_repository: { full_name: 'web2solutions/x-nurse' }, ...run as object,
        })),
      };
    }
    if (path.startsWith(`commits/${sha}/status`)) {
      return {
        statuses: Object.entries(world.statuses).map(([name, state]) => ({ context: `ci/circleci: ${name}`, state })),
      };
    }
    const commit = /^git\/commits\/([a-f0-9]{40})$/u.exec(path);
    if (commit) {
      const found = world.commits[commit[1]!];
      const parents = found?.parents.map((parent) => ({ sha: parent }));
      return found && { tree: { sha: found.tree }, parents };
    }
    const other = /^actions\/workflows\/ci\.yml\/runs\?head_sha=([a-f0-9]{40})/u.exec(path);
    if (other) {
      return {
        workflow_runs: (world.runsOf[other[1]!] ?? []).map((run) => ({
          head_branch: 'dev', event: 'push', head_repository: { full_name: 'web2solutions/x-nurse' }, ...run as object,
        })),
      };
    }
    const run = /^actions\/runs\/(\d+)\/jobs/u.exec(path);
    if (run) {
      const latest = world.jobs[Number(run[1])];
      if (!path.includes('filter=all')) return { jobs: latest };
      const all = [...latest ?? [], ...world.attempts[Number(run[1])] ?? []];
      return { jobs: all.slice(0, 100), total_count: all.length };
    }
    if (path.startsWith('check-runs/')) {
      return typeof world.annotations === 'number'
        ? world.annotations : world.annotations.map((message) => ({ message }));
    }
    return undefined;
  }

  readonly fetch = async (address: string, init: RequestInit): Promise<Response> => {
    const url = new URL(address);
    const route = `${url.pathname}${url.search}`;
    const headers = new Headers(init.headers);
    const name = `${init.method} ${route.split('?')[0]}`;
    this.credentials.set(name, headers.get('authorization') ?? headers.get('circle-token') ?? '');
    if (this.world.down && address.includes(this.world.down)) {
      return new Response('upstream failure sentinel-body', { status: 503 });
    }
    if (init.method !== 'GET') {
      this.writes.push(`${init.method} ${url.pathname.split('/actions/')[1]} ${init.body}`);
      if (init.method === 'PATCH') this.world.provider = JSON.parse(String(init.body)).value;
      return new Response(null, { status: 204 });
    }
    const body = url.host === 'circleci.com' ? this.circle(route) : this.github(route);
    if (typeof body === 'number') return new Response('', { status: body });
    return body === undefined ? new Response('', { status: 404 }) : Response.json(body);
  };

  run(...args: string[]): Promise<string> {
    return new ProviderCli({
      CIRCLECI_READ_TOKEN: secrets.circle,
      XNU_CI_PROVIDER_TOKEN: secrets.owner,
      GH_TOKEN: secrets.actions,
      STATUS_SHA: sha,
      STATUS_URL: statusUrl,
      XNU_CI_SHA: sha,
    }, this.fetch, async () => { this.pauses += 1; this.onPause?.(); }).execute(args);
  }
}

const toActions = 'PATCH variables/CI_PROVIDER {"name":"CI_PROVIDER","value":"actions"}';
const toCircle = 'PATCH variables/CI_PROVIDER {"name":"CI_PROVIDER","value":"circleci"}';
const start = (branch: string) => `POST workflows/ci.yml/dispatches {"ref":"${branch}"}`;

describe('CircleCI to GitHub Actions (026/FR-003)', () => {
  it('026/AC-003.1 moves on the recorded refusal and verifies the same commit', async () => {
    const services = Services.with();
    expect(await services.run('switch')).toContain('GitHub Actions verifies feature');
    expect(services.writes).toEqual([toActions, start('feature')]);
  });

  it('026/AC-003.1 starts the integration branches first when several share the commit', async () => {
    const services = Services.with({ heads: ['feature', 'dev', 'main'] });
    await services.run('switch');
    expect(services.writes).toEqual([toActions, start('main')]);
  });

  it('026/AC-003.1 recognizes the refusal of a paid plan and no other reason', async () => {
    const moved = await Promise.all([
      'performance-plan-no-credits-available', 'no-credits-available', 'no-credits-available-soon', 'plan-blocked', 7,
    ].map(async (reason) => {
      const services = Services.with({ messages: [{ ...noCredit, reason }] });
      await services.run('switch');
      return services.writes.length > 0;
    }));
    expect(moved).toEqual([true, true, false, false, false]);
  });

  it('026/AC-003.2 stays on CircleCI after a red test', async () => {
    await Promise.all([[], undefined, [{ type: 'warning', message: 'no credits are available', reason: 'other' }]].map(async (messages) => {
      const services = Services.with({ messages });
      expect(await services.run('switch')).toContain('does not move verification');
      expect(services.writes).toEqual([]);
    }));
  });

  it('026/AC-003.2 changes nothing when an API is down or its answer is unreadable', async () => {
    await Promise.all([
      { down: 'circleci.com' }, { down: 'api.github.com' }, { messages: 'blocked' }, { messages: [7] },
      { provider: 'travis' },
    ].map(async (changes) => {
      const services = Services.with(changes);
      const error = await services.run('switch').then(() => '', String);
      expect(error, JSON.stringify(changes)).toMatch(/answered HTTP 503|Unexpected answer|must be "circleci" or "actions"/u);
      expect(services.writes).toEqual([]);
    }));
  });

  it('026/AC-003.2 refuses a status that does not link to a job of CircleCI', async () => {
    const services = Services.with();
    const run = (url: string) => new ProviderCli({
      CIRCLECI_READ_TOKEN: 'a', XNU_CI_PROVIDER_TOKEN: 'b', GH_TOKEN: 'c', STATUS_SHA: sha, STATUS_URL: url,
    }, services.fetch).execute(['switch']);
    await expect(run(`https://app.circleci.com.example.test/workflow/${workflow}/job/${job}`)).rejects.toThrow('does not link');
    await expect(run(`https://app.circleci.com/workflow/${workflow}/job/${workflow}`)).rejects.toThrow('does not list');
    expect(services.writes).toEqual([]);
  });

  it('026/AC-003.3 starts one verification for several refused jobs of a commit', async () => {
    const services = Services.with();
    await services.run('switch');
    services.world.runs = [waitingRun, skippedRun];
    services.onPause = () => { services.world.jobs[waitingRun.id] = [startedJob]; };
    expect(await services.run('switch')).toContain('already has a verification');
    expect(services.writes).toEqual([toActions, start('feature')]);
  });

  it('026/AC-003.1 waits until the run of the push is known to be skipped', async () => {
    const services = Services.with({ runs: [waitingRun] });
    services.onPause = () => { services.world.runs = [skippedRun]; };
    await services.run('switch');
    expect(services.pauses).toBe(1);
    expect(services.writes).toEqual([toActions, start('feature')]);
  });

  it('026/AC-005.1 never retries a commit that GitHub Actions refused too', async () => {
    const services = Services.with({ provider: 'actions', runs: [refusedRun, skippedRun] });
    expect(await services.run('switch')).toContain('already has a verification');
    expect(services.writes).toEqual([]);
  });

  it('026/FR-005 a run that never starts ends the wait without a second one', async () => {
    const services = Services.with({ provider: 'actions', runs: [waitingRun] });
    await services.run('switch');
    expect(services.pauses).toBe(8);
    expect(services.writes).toEqual([]);
  });

  it('026/AC-007.1 does nothing while the owner has not turned the switch on', async () => {
    const services = Services.with({ provider: undefined });
    expect(await services.run('switch')).toBe('The provider switch is off.');
    expect(services.writes).toEqual([]);
  });

  it('026/FR-003 leaves an older commit and a disabled workflow alone', async () => {
    const older = Services.with({ heads: [] });
    expect(await older.run('switch')).toContain('newer commit');
    const disabled = Services.with({ workflowState: 'disabled_manually' });
    await expect(disabled.run('switch')).rejects.toThrow('disabled');
    expect([...older.writes, ...disabled.writes]).toEqual([]);
  });
});

describe('GitHub Actions to CircleCI (026/FR-004)', () => {
  const active = (changes: Partial<World>) => Services.with({ provider: 'actions', ...changes });

  it('026/AC-007.1 keeps CircleCI without reading any run when it is active or the switch is off', async () => {
    await Promise.all(['circleci', undefined].map(async (provider) => {
      const services = Services.with({ provider });
      expect(await services.run('decide')).toBe('circleci');
      expect(services.credentials.size).toBe(1);
    }));
  });

  it('026/AC-002.2 stops when a job of the commit started', async () => {
    const jobs = { [refusedRun.id]: [startedJob, refusedJobs[1]] };
    const services = active({ runs: [refusedRun], jobs });
    expect(await services.run('decide')).toBe('actions');
    expect(services.writes).toEqual([]);
  });

  it('026/AC-004.1 returns on the recorded refusal, with or without its annotation', async () => {
    await Promise.all([[billing], 403].map(async (annotations) => {
      const services = active({ runs: [refusedRun], annotations });
      expect(await services.run('decide')).toBe('circleci');
      expect(services.writes).toEqual([toCircle]);
    }));
  });

  it('026/AC-004.1 waits for a queued run that is then refused', async () => {
    const services = active({ runs: [waitingRun] });
    services.onPause = () => { services.world.runs = [refusedRun]; };
    expect(await services.run('decide')).toBe('circleci');
    expect(services.pauses).toBe(1);
  });

  it('026/AC-004.2 does not move for a failure that is not a refusal', async () => {
    await Promise.all([
      { annotations: ['The runner image is not available'] },
      { annotations: 500 },
      { down: 'api.github.com' },
      { jobs: { [refusedRun.id]: [] } },
      { jobs: { [refusedRun.id]: 'none' as unknown as unknown[] } },
    ].map(async (changes) => {
      const services = active({ runs: [refusedRun], ...changes });
      const error = await services.run('decide').then(() => '', String);
      expect(error, JSON.stringify(changes)).toMatch(/not for credit|HTTP 50[03]|Unexpected answer/u);
      expect(services.writes).toEqual([]);
    }));
  });

  it('026/AC-004.2 leaves a queued or cancelled run with GitHub Actions', async () => {
    const queued = active({ runs: [waitingRun] });
    expect(await queued.run('decide')).toBe('actions');
    expect(queued.pauses).toBe(16);
    const cancelled = active({ runs: [{ ...waitingRun, status: 'completed', conclusion: 'cancelled' }] });
    expect(await cancelled.run('decide')).toBe('actions');
    expect([...queued.writes, ...cancelled.writes]).toEqual([]);
  });

  it('026/AC-004.2 fails when GitHub Actions has no run of the commit', async () => {
    const services = active({ runs: [] });
    await expect(services.run('decide')).rejects.toThrow('no verification of this commit');
    expect(services.writes).toEqual([]);
  });
});

describe('required gate (026/FR-006)', () => {
  const green = { checks: 'success', e2e: 'success', 'zap-baseline': 'success' };
  const run = { id: 9, status: 'completed', conclusion: 'success' };
  const jobs = (states: Record<string, string>) => ({
    9: Object.entries(states).map(([name, conclusion]) => ({ ...startedJob, name, conclusion })),
  });
  const verified = (changes: Partial<World>) => Services.with(changes).run('gate', sha);

  it('026/AC-006.1 accepts all three gates of one provider', async () => {
    expect(await verified({ statuses: green })).toBe('circleci');
    expect(await verified({ runs: [run], jobs: jobs(green) })).toBe('actions');
    expect(await verified({ runs: [skippedRun, run], jobs: jobs(green) })).toBe('actions');
  });

  it('026/AC-006.1 rejects split, skipped, missing, failed and repeated gates', async () => {
    const { checks, ...rest } = green;
    expect(await verified({ statuses: { checks }, runs: [run], jobs: jobs(rest) })).toBe('none');
    expect(await verified({ runs: [skippedRun], statuses: rest })).toBe('none');
    await Promise.all(['skipped', 'failure', 'cancelled', 'neutral'].map(async (state) => {
      expect(await Promise.all([
        verified({ runs: [run], jobs: jobs({ ...green, checks: state }) }),
        verified({ statuses: { ...green, e2e: state } }),
      ])).toEqual(['none', 'none']);
    }));
    const twice = { 9: [...jobs(green)[9], ...jobs({ checks: 'failure' })[9]] };
    expect(await verified({ runs: [run], jobs: twice })).toBe('none');
  });

  it('019/AC-009.1 asks the same provider for the hosted refresh before a deploy', async () => {
    const hosted = (changes: Partial<World>) => Services.with(changes).run('gate', sha, '--hosted');
    const refresh = 'hosted-catalog-seed';
    const all = { ...green, [refresh]: 'success' };
    expect(await hosted({ statuses: all })).toBe('circleci');
    expect(await hosted({ runs: [run], jobs: jobs(all) })).toBe('actions');
    expect(await hosted({ runs: [{ ...run, head_branch: 'dev' }], jobs: jobs(all) })).toBe('none');
    expect(await hosted({ runs: [run], jobs: jobs(green) })).toBe('none');
    await Promise.all(['failure', 'pending', 'skipped'].map(async (state) => {
      const waiting = { ...green, [refresh]: state };
      expect(await hosted({ statuses: waiting })).toBe('none');
      expect(await hosted({ runs: [run], jobs: jobs(waiting) })).toBe('none');
      // The commit itself stays verified for the merge rule.
      expect(await verified({ statuses: waiting })).toBe('circleci');
    }));
    expect(await hosted({ statuses: green, runs: [run], jobs: jobs({ [refresh]: 'success' }) }))
      .toBe('none');
    // A failed dev sync stops nothing.
    expect(await hosted({ runs: [run], jobs: jobs({ ...all, 'sync-dev': 'failure' }) })).toBe('actions');
    await expect(Services.with().run('gate', sha, '--host')).rejects.toThrow('--hosted');
    await expect(Services.with().run('gate', sha, '--hosted=vercel')).rejects.toThrow('--hosted');
  });

  it('019/AC-011.1 lends a run that skipped the refresh no success of the other provider', async () => {
    const all = { ...green, 'hosted-catalog-seed': 'success' };
    const skipped = { ...green, 'hosted-catalog-seed': 'skipped' };
    const asked = (only: string, changes: Partial<World>) => (
      Services.with(changes).run('gate', sha, `--hosted=${only}`)
    );
    const paused = { statuses: all, runs: [run], jobs: jobs(skipped) };
    expect(await asked('actions', paused)).toBe('none');
    expect(await asked('actions', { ...paused, jobs: jobs(all) })).toBe('actions');
    expect(await asked('circleci', { statuses: skipped, runs: [run], jobs: jobs(all) })).toBe('none');
    expect(await asked('circleci', { statuses: all })).toBe('circleci');
  });

  it('026/AC-006.2 ignores green gates that the pull request of a fork reports', async () => {
    const fork = { head_repository: { full_name: 'someone/x-nurse' } };
    await Promise.all([
      { event: 'pull_request', ...fork }, { event: 'push', ...fork }, { event: 'pull_request' },
      { event: 'pull_request_target' }, { head_repository: null },
    ].map(async (origin) => {
      expect(await verified({ runs: [{ ...run, ...origin }], jobs: jobs(green) }), JSON.stringify(origin)).toBe('none');
    }));
    // It does not hide the real run either.
    const forged = {
      id: 10, status: 'completed', conclusion: 'success', event: 'pull_request', ...fork,
    };
    expect(await verified({ runs: [forged, run], jobs: { ...jobs(green), 10: [] } })).toBe('actions');
    expect(await verified({ runs: [{ ...run, event: 'workflow_dispatch' }], jobs: jobs(green) })).toBe('actions');
  });

  it('026/AC-012.3 does not count the run of a branch, which may have left jobs out', async () => {
    const branch = { ...run, id: 9, head_branch: 'feature' };
    expect(await verified({ runs: [branch], jobs: jobs(green) })).toBe('none');
    expect(await verified({ runs: [{ ...run, head_branch: 'dev' }], jobs: jobs(green) })).toBe('actions');
  });

  it('026/AC-006.1 lets the newest run decide', async () => {
    const newest = { id: 10, status: 'in_progress', conclusion: null };
    expect(await verified({ runs: [newest, run], jobs: { ...jobs(green), 10: [waitingJob] } })).toBe('none');
  });

  it('026/AC-006.1 keeps the verified run of main when sync-dev starts a run on dev', async () => {
    const synced = {
      id: 10, status: 'in_progress', conclusion: null, head_branch: 'dev',
    };
    const waiting = { 10: [waitingJob] };
    expect(await verified({ runs: [synced, run], jobs: { ...jobs(green), ...waiting } })).toBe('actions');
    // Gates split between the runs of two branches do not add up to one verification.
    const { checks, ...rest } = green;
    const split = { ...jobs(rest), 10: [{ ...startedJob, name: 'checks', conclusion: checks }] };
    expect(await verified({ runs: [synced, run], jobs: split })).toBe('none');
  });
});

describe('the same files are verified once (026/FR-015, XNU-562)', () => {
  const states = { checks: 'success', e2e: 'success', 'zap-baseline': 'success' };
  const listed = (changes: Record<string, string> = {}) => Object.entries({ ...states, ...changes })
    .map(([name, conclusion]) => ({ ...startedJob, name, conclusion }));
  const devRun = { id: 9, status: 'completed', conclusion: 'success' };
  // The run of main that reused the proof: `scope` passed and the gates were left out.
  const reused = { id: 10, status: 'completed', conclusion: 'success' };
  const leftOut = listed({ checks: 'skipped', e2e: 'skipped', 'zap-baseline': 'skipped' });
  const promotion = {
    commits: { [sha]: { tree: 'one', parents: [before, tested] }, [tested]: { tree: 'one', parents: [before] } },
    runs: [reused],
    runsOf: { [tested]: [devRun] },
    jobs: { 9: listed(), 10: leftOut },
  };
  const ask = async (changes: Partial<World> = {}) => Promise.all([
    Services.with({ ...promotion, ...changes }).run('proof', sha),
    Services.with({ ...promotion, ...changes }).run('gate', sha),
  ]);

  it('026/AC-015.1 a promotion takes the proof of the commit of dev with the same files', async () => {
    expect(await ask()).toEqual([tested, 'actions']);
    // Before the run of main ends, or before it exists.
    expect(await ask({ runs: [] })).toEqual([tested, 'actions']);
    // After sync-dev, dev has the commit of main too.
    expect(await ask({ runs: [{ ...reused, head_branch: 'dev' }] })).toEqual([tested, 'actions']);
  });

  it('026/AC-015.2 no proof with other files, another shape of commit, or a gate that did not pass', async () => {
    const none: [string, string] = ['none', 'none'];
    const { commits } = promotion;
    expect(await ask({ commits: { ...commits, [tested]: { tree: 'two', parents: [] } } })).toEqual(none);
    expect(await ask({ commits: { [sha]: { tree: 'one', parents: [tested] } } })).toEqual(none);
    expect(await ask({ commits: { [sha]: { tree: 'one', parents: [before, tested, before] } } })).toEqual(none);
    expect(await ask({ runsOf: {} })).toEqual(none);
    expect(await ask({ runsOf: { [tested]: [{ ...devRun, head_branch: 'feature' }] } })).toEqual(none);
    // A person started the newest run of dev, alone or after the one of the push.
    const manual = { ...devRun, id: 12, event: 'workflow_dispatch' };
    const manualJobs = { ...promotion.jobs, 12: listed() };
    expect(await ask({ runsOf: { [tested]: [manual] }, jobs: manualJobs })).toEqual(none);
    expect(await ask({ runsOf: { [tested]: [manual, devRun] }, jobs: manualJobs })).toEqual(none);
    await Promise.all(['failure', 'skipped', 'cancelled'].map(async (state) => {
      expect(await ask({ jobs: { 9: listed({ e2e: state }), 10: leftOut } })).toEqual(none);
    }));
  });

  it('026/AC-015.2 a failure of the commit itself is never hidden, and a failed dev sync is none', async () => {
    const own = (name: string, conclusion: string) => ({
      jobs: { 9: listed(), 10: [...leftOut, { ...startedJob, name, conclusion }] },
    });
    expect(await ask(own('verification (0)', 'failure'))).toEqual(['none', 'none']);
    expect(await ask(own('verification (0)', 'timed_out'))).toEqual(['none', 'none']);
    expect(await ask({ statuses: { checks: 'failure' } })).toEqual(['none', 'none']);
    // A newer run of the same branch, still in progress, does not cover the failure before it.
    expect(await ask({
      runs: [{ id: 11, status: 'in_progress', conclusion: null }, { ...reused, conclusion: 'failure' }],
      jobs: { ...own('verification (0)', 'failure').jobs, 11: [waitingJob] },
    })).toEqual(['none', 'none']);
    // The same run started again: only its earlier attempt failed.
    const attempts = { 10: [{ ...startedJob, name: 'e2e-main (0)', conclusion: 'failure' }] };
    expect(await ask({ attempts })).toEqual(['none', 'none']);
    expect(await ask({ runs: [{ ...reused, conclusion: 'startup_failure' }] })).toEqual(['none', 'none']);
    // A run of the same commit on another branch, and one that did not end by itself.
    const branch = { ...reused, id: 13, head_branch: 'feature' };
    const broken = [{ ...startedJob, name: 'verification (0)', conclusion: 'failure' }];
    expect(await ask({
      runs: [reused, { ...branch, conclusion: 'failure' }], jobs: { ...promotion.jobs, 13: broken },
    })).toEqual(['none', 'none']);
    expect(await ask({ runs: [reused, branch], jobs: { ...promotion.jobs, 13: listed() } }))
      .toEqual([tested, 'actions']);
    await Promise.all(['cancelled', 'timed_out', 'action_required', 'stale'].map(async (conclusion) => {
      expect(await ask({ runs: [{ ...reused, conclusion }] }), conclusion).toEqual(['none', 'none']);
      expect(await ask(own('verification (0)', conclusion)), conclusion).toEqual(['none', 'none']);
    }));
    const many = { 10: Array.from({ length: 100 }, () => leftOut[0]) };
    await expect(ask({ attempts: many })).rejects.toThrow('more jobs than one answer');
    expect(await ask(own('sync-dev', 'failure'))).toEqual([tested, 'actions']);
  });

  it('026/AC-015.2 an answer that fails proves nothing, and the hosted refresh borrows no proof', async () => {
    await expect(Services.with({ ...promotion, commits: {} }).run('proof', sha)).rejects.toThrow('HTTP 404');
    await expect(Services.with({ ...promotion, down: 'api.github.com' }).run('gate', sha)).rejects.toThrow('HTTP 503');
    expect(await Services.with(promotion).run('gate', sha, '--hosted')).toBe('none');
  });
});

describe('credentials and input (026/NFR-001)', () => {
  it('sends each credential only where it belongs', async () => {
    const services = Services.with();
    await services.run('switch');
    const base = '/repos/web2solutions/x-nurse/actions';
    expect(services.credentials.get(`PATCH ${base}/variables/CI_PROVIDER`)).toBe(`Bearer ${secrets.owner}`);
    expect(services.credentials.get(`POST ${base}/workflows/ci.yml/dispatches`)).toBe(`Bearer ${secrets.actions}`);
    expect(services.credentials.get(`GET /api/v2/workflow/${workflow}/job`)).toBe(secrets.circle);
  });

  it('never repeats a credential or an answer body in an error', async () => {
    await Promise.all(['circleci.com', 'api.github.com'].map(async (down) => {
      const error = await Services.with({ down }).run('switch').then(() => '', String);
      expect(error).toContain('HTTP 503');
      expect(error).not.toContain('sentinel');
    }));
  });

  it('refuses a missing credential, a short commit and an unknown command', async () => {
    await expect(new ProviderCli({}).execute(['switch'])).rejects.toThrow('CIRCLECI_READ_TOKEN is required');
    await expect(Services.with().run('gate', 'main')).rejects.toThrow('full commit SHA');
    await expect(Services.with().run()).rejects.toThrow('Expected decide');
    const result = spawnSync(process.execPath, ['tools/ci-provider/src/cli.ts', 'gate'], {
      encoding: 'utf8', env: { PATH: process.env.PATH, GH_TOKEN: 'sentinel' },
    });
    expect([result.status, result.stdout]).toEqual([1, '']);
    expect(result.stderr).toBe('ci-provider: Expected a full commit SHA.\n');
  });
});
