import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { YAML } from 'bun';
import { describe, expect, it } from 'bun:test';

type Environment = Record<string, string>;
type CircleRun = { name: string; command: string; environment?: Environment; when?: string };
type CircleStep = { run?: CircleRun; store_artifacts?: { path: string } };
type CircleFilter = {
  requires?: string[];
  filters?: string | { branches: { only: string } };
};
type Circle = {
  jobs: Record<string, { steps: CircleStep[]; environment?: Environment; parallelism?: number }>;
  workflows: { CI: { jobs: Array<string | Record<string, CircleFilter>> } };
};
type ActionsStep = {
  name?: string; run?: string; env?: Environment; if?: string; uses?: string;
  with?: Record<string, string | number | boolean>;
};
type Actions = {
  permissions: Environment;
  jobs: Record<string, {
    steps: ActionsStep[]; env?: Environment; needs?: string[]; if?: string;
    strategy?: { 'fail-fast'?: boolean; matrix: { slice: number[] } }; permissions?: Environment;
    environment?: string;
  }>;
};
type Job = {
  slices: number; needs: string[]; mainOnly: boolean; environment: Environment;
  steps: string[]; artifacts: string[];
};

// A parsed anchor is one shared object; the copy lets a test change a single job.
const load = <T>(file: string) => JSON.parse(
  JSON.stringify(YAML.parse(readFileSync(file, 'utf8'))),
) as T;
const wholeCircleFile = () => load<Circle>('.circleci/pipeline.yml');
/** GitHub Actions keeps these two checks in workflows of their own (026/FR-017). */
const CHECKS = ['only-dev', 'dev-verified'];
/** The package of a release is in release-package.yml there (035/FR-018). */
const PACKAGE = ['release-build', 'release-publish'];
const PACKAGE_FILTER = ['pipeline.git.branch == "main"', 'pipeline.parameters.release-package']
  .join(' and ');
const circleFile = (): Circle => {
  const file = wholeCircleFile();
  const others = [...CHECKS, ...PACKAGE];
  const jobs = Object.entries(file.jobs).filter(([name]) => !others.includes(name));
  return { ...file, jobs: Object.fromEntries(jobs) };
};
const wholeActionsFile = () => load<Actions>('.github/workflows/ci.yml');
/** CircleCI has no counterpart of the jobs that stop a run (026/FR-011). */
const stopsRun = (job: string) => job.startsWith('stop-after-');
/** CircleCI chooses in its setup job and filters its jobs: no job of its own (026/FR-016). */
const CHOICE = 'scope';
const actionsFile = (): Actions => {
  const file = wholeActionsFile();
  return {
    ...file,
    jobs: Object.fromEntries(Object.entries(file.jobs)
      .filter(([name]) => !stopsRun(name) && name !== CHOICE)),
  };
};

/** Actions names its secrets and slices in the file; CircleCI injects both from outside. */
const own = (environment: Environment = {}) => Object.fromEntries(Object.entries(environment)
  .filter(([, value]) => !/^\$\{\{ (?:secrets|strategy|vars)\./u.test(value)).sort());
const readToken = ['$', '{{ github.token }}'].join('');
const step = (name: string, command: string, environment?: Environment, always = false) => (
  JSON.stringify([name, command.trim(), own(environment), always])
);

const mainBranchOf = (entry?: CircleFilter) => {
  if (typeof entry?.filters === 'object') return entry.filters.branches.only;
  return entry?.filters?.startsWith('pipeline.git.branch == "main"') ? 'main' : undefined;
};

function fromCircle(file: Circle): Record<string, Job> {
  const placed = new Map<string, CircleFilter>(file.workflows.CI.jobs.flatMap((entry) => (
    typeof entry === 'string' ? [] : Object.entries(entry))));
  return Object.fromEntries(Object.entries(file.jobs).map(([name, job]) => [name, {
    slices: job.parallelism ?? 1,
    needs: [...placed.get(name)?.requires ?? []].sort(),
    mainOnly: mainBranchOf(placed.get(name)) === 'main',
    environment: own(job.environment),
    steps: job.steps.flatMap(({ run }) => (run
      ? [step(run.name, run.command, run.environment, run.when === 'always')] : [])),
    artifacts: job.steps.flatMap((item) => item.store_artifacts?.path ?? []),
  }]));
}

function fromActions(file: Actions): Record<string, Job> {
  return Object.fromEntries(Object.entries(file.jobs).map(([name, job]) => [name, {
    slices: job.strategy?.matrix.slice.length ?? 1,
    needs: (job.needs ?? []).filter((need) => need !== CHOICE).sort(),
    mainOnly: Boolean(job.if?.includes("github.ref == 'refs/heads/main'")),
    environment: own(job.env),
    steps: job.steps.flatMap((item) => (item.run
      ? [step(
        item.name ?? '',
        item.run,
        item.run === 'bash .circleci/restore-timings.sh' && item.env?.GH_TOKEN === readToken
          ? Object.fromEntries(Object.entries(item.env).filter(([key]) => key !== 'GH_TOKEN')) : item.env,
        item.if === 'always()',
      )] : [])),
    artifacts: job.steps.filter((item) => item.uses?.startsWith('actions/upload-artifact@'))
      // The mirror names the sanitized reports by pattern (browser-reporter.test.ts).
      .flatMap((item) => String(item.with?.path).trim().replace('/*.json', '').split('\n')),
  }]));
}

/** Every difference between the two providers, in both directions. */
function differences(circle: Circle, actions: Actions): string[] {
  const [left, right] = [fromCircle(circle), fromActions(actions)];
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap((name) => {
    const [a, b] = [left[name], right[name]];
    if (!a || !b) return [`${name}: missing on ${a ? 'GitHub Actions' : 'CircleCI'}`];
    const found = (['slices', 'needs', 'mainOnly', 'environment'] as const)
      .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key])).map((key) => `${name}: ${key}`);
    if (a.steps.join('\n') !== b.steps.join('\n')) {
      const only = [
        ...a.steps.filter((item) => !b.steps.includes(item)).map((item) => `only on CircleCI ${item}`),
        ...b.steps.filter((item) => !a.steps.includes(item)).map((item) => `only on GitHub Actions ${item}`),
      ];
      found.push(...(only.length ? only : ['steps in another order']).map((text) => `${name}: ${text}`));
    }
    return [...found, ...a.artifacts.filter((item) => !b.artifacts.includes(item))
      .map((item) => `${name}: GitHub Actions does not keep ${item}`)];
  });
}

describe('two providers, one verification (026/FR-001, 010/FR-008)', () => {
  it('026/AC-001.1 has the same jobs, slices, order, environment and commands', () => {
    expect(differences(circleFile(), actionsFile())).toEqual([]);
  });

  it('026/AC-001.1 fails when either provider loses a job', () => {
    Object.keys(circleFile().jobs).forEach((name) => {
      const circle = circleFile();
      delete circle.jobs[name];
      expect(differences(circle, actionsFile())).toContain(`${name}: missing on CircleCI`);
      const actions = actionsFile();
      delete actions.jobs[name];
      expect(differences(circleFile(), actions)).toContain(`${name}: missing on GitHub Actions`);
    });
  });

  it('026/AC-001.1 fails when either provider loses or changes any command', () => {
    let compared = 0;
    const circleSteps = Object.entries(circleFile().jobs)
      .flatMap(([name, job]) => job.steps.map(({ run }, index) => ({ name, run, index })));
    circleSteps.forEach(({ name, run, index }) => {
      if (!run) return;
      compared += 1;
      const circle = circleFile();
      circle.jobs[name]!.steps.splice(index, 1);
      expect(differences(circle, actionsFile()).join()).toContain(`${name}: only on GitHub Actions`);
      const changed = circleFile();
      changed.jobs[name]!.steps[index]!.run!.command += ' || true';
      expect(differences(changed, actionsFile()).join()).toContain(`${name}: only on CircleCI`);
    });
    const actionsSteps = Object.entries(actionsFile().jobs)
      .flatMap(([name, job]) => job.steps.map(({ run }, index) => ({ name, run, index })));
    actionsSteps.forEach(({ name, run, index }) => {
      if (!run) return;
      compared -= 1;
      const actions = actionsFile();
      actions.jobs[name]!.steps.splice(index, 1);
      expect(differences(circleFile(), actions).join()).toContain(`${name}: only on CircleCI`);
    });
    expect(compared).toBe(0);
  });

  it('026/AC-001.1 fails on another slice count, dependency, branch rule or variable', () => {
    const broken = (change: (file: Actions) => void) => {
      const actions = actionsFile();
      change(actions);
      return differences(circleFile(), actions);
    };
    expect(broken(({ jobs }) => jobs['e2e-main']!.strategy!.matrix.slice.pop())).toEqual(['e2e-main: slices']);
    expect(broken(({ jobs }) => jobs.e2e!.needs!.pop())).toEqual(['e2e: needs']);
    expect(broken(({ jobs }) => Reflect.deleteProperty(jobs['sync-dev']!, 'if'))).toEqual(['sync-dev: mainOnly']);
    expect(broken(({ jobs }) => Object.assign(jobs['e2e-main']!.env!, { E2E_SITE_PRODUCTION: '0' })))
      .toEqual(['e2e-main: environment']);
  });
});

describe('a failure stops the run (026/FR-011, XNU-446)', () => {
  it('026/AC-011.1 stops the other slices of the job', () => {
    const matrices = Object.values(actionsFile().jobs).filter((job) => job.strategy);
    expect(matrices).toHaveLength(2);
    matrices.forEach((job) => expect(job.strategy!['fail-fast']).toBe(true));
  });

  it('026/AC-011.1 stops every other job, with a token that runs no code of the repository', () => {
    const { jobs } = wholeActionsFile();
    const stops = Object.entries(jobs).filter(([name]) => stopsRun(name));
    expect(stops.map(([, job]) => job.needs)).toEqual([
      ['checks'], ['e2e-main'], ['e2e-isolated'], ['panel-e2e'], ['e2e'], ['zap-baseline'],
    ]);
    // Each job is watched, or comes before a watched one. The other two start after all of them.
    const covered = (name: string): string[] => (
      [name, ...(jobs[name]?.needs ?? []).flatMap(covered)]
    );
    const watched = stops.flatMap(([, job]) => job.needs!.flatMap(covered));
    expect(Object.keys(actionsFile().jobs).filter((name) => !watched.includes(name)))
      .toEqual(['hosted-catalog-seed', 'sync-dev']);
    stops.forEach(([, job]) => {
      expect(job.if).toBe('failure()');
      expect(job.permissions).toEqual({ actions: 'write' });
      expect(job.steps).toEqual([{
        name: 'Stop the rest of the run',
        env: { GH_TOKEN: readToken, RUN: ['$', '{{ github.run_id }}'].join('') },
        run: 'gh run cancel "$RUN" --repo "$GITHUB_REPOSITORY"',
      }]);
    });
  });
});

describe('workflow supply chain (026/NFR-002)', () => {
  const directory = '.github/workflows';
  const workflows = readdirSync(directory).filter((file) => file.endsWith('.yml')).sort();

  it('pins every action to a commit and limits the default permissions', () => {
    expect(workflows).toContain('ci.yml');
    workflows.forEach((file) => {
      const source = readFileSync(path.join(directory, file), 'utf8');
      [...source.matchAll(/uses: (\S+@\S+)(.*)$/gmu)].forEach(([, action, comment]) => {
        expect(`${file} ${action}`).toMatch(/@[a-f0-9]{40}$/u);
        expect(`${file} ${action}${comment}`).toMatch(/ # v\d+/u);
      });
      const { permissions } = load<Actions>(path.join(directory, file));
      expect(permissions, file).toBeDefined();
      expect(Object.values(permissions), file).not.toContain('write');
    });
  });

  it('grants a write permission only to the job that needs it', () => {
    const writes = workflows.flatMap((file) => Object
      .entries(load<Actions>(path.join(directory, file)).jobs)
      .flatMap(([job, { permissions = {} }]) => Object.entries(permissions)
        .filter(([, access]) => access === 'write').map(([scope]) => `${file} ${job} ${scope}`)));
    expect(writes.sort()).toEqual([
      'ci-provider.yml leave-circleci actions',
      'ci.yml stop-after-checks actions', 'ci.yml stop-after-e2e actions',
      'ci.yml stop-after-e2e-isolated actions',
      'ci.yml stop-after-e2e-main actions', 'ci.yml stop-after-panel-e2e actions',
      'ci.yml stop-after-zap-baseline actions',
      'readme-status.yml board contents',
      'release-package.yml publish attestations', 'release-package.yml publish contents',
      'release-package.yml publish id-token',
      'stress.yml stress id-token',
    ]);
  });

  it('026/NFR-004 reads a credential only inside an environment limited to main', () => {
    // VERCEL_TOKEN and NAME_GUARD_PATTERNS were repository secrets before spec 026.
    const older = ['VERCEL_TOKEN', 'NAME_GUARD_PATTERNS'];
    const placed = workflows.flatMap((file) => Object
      .entries(load<Actions>(path.join(directory, file)).jobs)
      .flatMap(([job, content]) => {
        const names = [...JSON.stringify(content).matchAll(/secrets\.(\w+)/gu)]
          .map(([, name]) => name!).filter((name) => !older.includes(name));
        return names.length ? [`${file} ${job}: ${content.environment}`] : [];
      }));
    expect(placed.sort()).toEqual([
      'ci-provider.yml leave-circleci: x-nurse-ci-provider',
      'ci.yml hosted-catalog-seed: x-nurse-hosted-catalog',
      'ci.yml sync-dev: x-nurse-dev-sync',
      'readme-status.yml board: x-nurse-readme-status',
      'release-package.yml publish: x-nurse-release',
    ]);
  });

  it('026/NFR-005 gives the pull request of a fork no credential and no trusted run', () => {
    const parsed = workflows.map((file) => ({
      file, ...load<Actions & { on: Record<string, unknown> }>(path.join(directory, file)),
    }));
    const by = (event: string) => parsed.filter(({ on }) => event in on);
    expect(by('pull_request').map(({ file }) => file)).toEqual([]);
    // These events run with the credentials of this repository, also when a fork caused them.
    expect(by('pull_request_target').map(({ file }) => file)).toEqual(['main-source.yml']);
    by('pull_request_target').forEach(({ permissions, jobs }) => {
      expect(permissions).toEqual({});
      Object.values(jobs).forEach((job) => {
        expect(job.permissions).toBeUndefined();
        expect(JSON.stringify(job)).not.toMatch(/secrets\.|github\.token/u);
        job.steps.forEach((item) => {
          expect(item.uses).toBeUndefined();
          expect(item.run).not.toContain('${{');
        });
      });
    });
    ['issue_comment', 'issues', 'pull_request_review', 'pull_request_review_comment', 'discussion', 'discussion_comment', 'fork']
      .forEach((event) => expect(by(event), event).toEqual([]));
    expect(by('workflow_run').map(({ file }) => file)).toEqual(['deploy-vercel.yml', 'release-package.yml']);
    expect(JSON.stringify(parsed)).not.toContain('self-hosted');
  });

  it('026/FR-007 keeps the mirror off until the owner names a provider', () => {
    const { jobs } = actionsFile();
    const active = "vars.CI_PROVIDER == 'actions' || github.event_name == 'workflow_dispatch'";
    const whole = wholeActionsFile().jobs;
    const first = Object.entries(whole).filter(([, job]) => !job.needs);
    expect(first.map(([name, job]) => [name, job.if])).toEqual([[CHOICE, active]]);
    // 026/FR-012: only these jobs may be left out, and only by the choice of the files.
    const chosen = Object.entries(jobs)
      .filter(([, job]) => job.needs?.includes(CHOICE) && job.needs.length === 1);
    expect(chosen.map(([name, job]) => [name, job.if])).toEqual([
      ['coverage-order', `(${active}) && needs.scope.outputs.proven == ''`],
      ...[['e2e-main', 'product'], ['e2e-isolated', 'product'], ['panel-e2e', 'panel'], ['zap-baseline', 'product']]
        .map(([name, area]) => [name!, `(${active}) && needs.scope.outputs.${area} == 'true'`]),
    ]);
    expect(jobs.e2e!.if).toContain("needs.scope.outputs.product == 'true'");
    expect(jobs.e2e!.if).toContain("(needs.panel-e2e.result == 'skipped' && needs.scope.outputs.panel == 'false')");
    // 026/AC-015.1: the dev sync waits for the three gates, or for the proof that stands for them.
    expect(jobs['sync-dev']!.if).toBe("!cancelled() && vars.CI_PROVIDER == 'actions' && github.ref == 'refs/heads/main' "
      + "&& (needs.scope.outputs.proven != '' || (needs.checks.result == 'success' "
      + "&& needs.e2e.result == 'success' && needs.zap-baseline.result == 'success'))");
    const choice = whole[CHOICE]!;
    expect(choice.permissions).toEqual({ contents: 'read', actions: 'read', statuses: 'read' });
    const proof = choice.steps.find(({ run }) => run?.includes('cli.ts proof'))!;
    // A person who starts the workflow and the hosted refresh always get the whole run.
    expect(proof.if).toBe("github.event_name == 'push' && vars.HOSTED_DATABASE_REFRESH != 'on' "
      + "&& (github.ref == 'refs/heads/main' || github.ref == 'refs/heads/dev')");
    expect(proof.run).toContain('|| commit=none');
    // 019/FR-011: only the owner's variable lets the pipeline write to the hosted database.
    expect(jobs['hosted-catalog-seed']!.if).toBe(
      "vars.CI_PROVIDER == 'actions' && vars.HOSTED_DATABASE_REFRESH == 'on' && github.ref == 'refs/heads/main'",
    );
    expect(Object.values(jobs).filter((job) => job.if?.includes('refs/heads/main'))).toHaveLength(2);
  });
});

it('010/AC-007.3 T-361c shares measured dev timings outside the push branch', () => {
  const { jobs } = actionsFile();
  const order = jobs['coverage-order']!;
  expect(order.permissions).toEqual({ contents: 'read', actions: 'read' });
  const restore = order.steps.findIndex(({ run }) => run === 'bash .circleci/restore-timings.sh');
  const freeze = order.steps.findIndex(({ run }) => run?.includes('cli.ts order'));
  expect(restore).toBeGreaterThan(0);
  expect(restore).toBeLessThan(freeze);
  expect(order.steps[restore]?.env).toEqual({ GH_TOKEN: readToken });
  const publish = jobs.checks!.steps.find(({ with: input }) => input?.name === 'bun-timings-dev');
  expect(publish?.if).toBe("github.ref == 'refs/heads/dev'");
  expect(publish?.with?.path).toBe('~/.cache/xnu-bun-timings-v1/last.json');
});

it('010/AC-006.2 T-361b runs the API and Next on Bun', () => {
  const api = load<{ scripts: { start: string } }>('apps/api/package.json');
  const site = load<{ scripts: { start: string } }>('apps/site/package.json');
  expect(api.scripts.start).toStartWith('bun ');
  expect(site.scripts.start).toStartWith('bun --bun ');
  const deploy = readFileSync('.github/workflows/deploy-vercel.yml', 'utf8');
  expect(deploy).toContain('bunx --bun vercel deploy');
});

it('026/T-355 AC-006.1 verifies the pushed dev commit with one complete provider', () => {
  const gate = load<Actions & { on: unknown }>('.github/workflows/dev-verified.yml');
  expect(gate.on).toEqual({ push: { branches: ['dev'] } });
  expect(gate.permissions).toEqual({ actions: 'read', contents: 'read', statuses: 'read' });
  const job = gate.jobs['dev-verified']!;
  expect(job.if).toBeUndefined();
  const verifyStep = job.steps.at(-1)!;
  expect(verifyStep.env).toEqual({ GH_TOKEN: readToken, SHA: ['$', '{{ github.sha }}'].join('') });
  expect(verifyStep.run).toContain('bun run --silent ci:gate "$SHA"');
  expect(verifyStep.run).toContain('actions|circleci) exit 0');
  expect(verifyStep.run?.trim().endsWith('exit 1')).toBe(true);
});

const circleFilters = () => Object.fromEntries(wholeCircleFile().workflows.CI.jobs
  .flatMap((entry) => (typeof entry === 'string' ? [] : Object.entries(entry)))
  .map(([name, value]) => [name, value.filters]));

it('026/AC-016.1 AC-016.3 leaves out on CircleCI the jobs that the files cannot break', () => {
  const { parameters } = load<{ parameters: unknown }>('.circleci/pipeline.yml');
  expect(parameters).toEqual({
    product: { type: 'boolean', default: true },
    panel: { type: 'boolean', default: true },
    'hosted-refresh': { type: 'boolean', default: false },
    'release-package': { type: 'boolean', default: false },
  });
  const product = 'pipeline.parameters.product';
  const filtered = Object.entries(circleFilters()).filter(([, filter]) => typeof filter === 'string');
  // A filtered job publishes no status, so its commit is not verified (FR-006).
  expect(Object.fromEntries(filtered)).toEqual({
    'e2e-main': product,
    'e2e-isolated': product,
    'panel-e2e': 'pipeline.parameters.panel',
    // CircleCI ignores a dependency that a filter left out, so the gate has a filter of its own.
    e2e: product,
    'zap-baseline': product,
    // 019/FR-011: left out until the owner turns the hosted refresh on.
    'hosted-catalog-seed': 'pipeline.git.branch == "main" and pipeline.parameters.hosted-refresh',
    // 035/FR-018: off until the context of the key is proven.
    'release-build': PACKAGE_FILTER,
    'release-publish': PACKAGE_FILTER,
    'only-dev': 'pipeline.git.branch == "dev"',
    'dev-verified': 'pipeline.git.branch == "dev" and pipeline.parameters.product and pipeline.parameters.panel',
  });
});

it('026/AC-017.1 verifies a commit of dev on CircleCI only after all three gates', () => {
  const { jobs, workflows } = wholeCircleFile();
  const entry = workflows.CI.jobs.find((job) => typeof job !== 'string' && 'dev-verified' in job);
  expect((entry as Record<string, CircleFilter>)['dev-verified']!.requires).toEqual(['checks', 'e2e', 'zap-baseline']);
  CHECKS.forEach((name) => expect(jobs[name]!.steps).toHaveLength(1));
  expect(jobs['only-dev']!.steps[0]!.run!.command).toContain('test "$CIRCLE_BRANCH" = dev');
});
