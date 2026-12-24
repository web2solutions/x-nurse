import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import ReadmeCli from './cli.ts';
import LinearStatus from './linear-status.ts';
import StatusBoard from './status-board.ts';

const issue = (name: string, type: string) => ({ state: { name, type } });
const page = (nodes: unknown[], endCursor: string | null = null) => ({
  data: { issues: { nodes, pageInfo: { hasNextPage: endCursor !== null, endCursor } } },
});
const answering = (...pages: unknown[]) => {
  const requests: Array<{ authorization: string | null; variables: unknown }> = [];
  const status = new LinearStatus('sentinel-key', async (_url, init) => {
    requests.push({
      authorization: new Headers(init.headers).get('authorization'),
      variables: JSON.parse(String(init.body)).variables,
    });
    const next = pages[requests.length - 1];
    return typeof next === 'number' ? new Response('sentinel-key', { status: next }) : Response.json(next);
  });
  return { status, requests };
};
const commit = 'a3334a05'.padEnd(40, '0');
const time = new Date('2026-12-24T21:04:59.000Z');
const temporary = <T>(use: (directory: string) => T): T => {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu-board-'));
  try { return use(directory); } finally { rmSync(directory, { recursive: true, force: true }); }
};

describe('task board (026/FR-009)', () => {
  it('026/AC-009.1 counts every page by state in workflow order', async () => {
    const { status, requests } = answering(
      page([issue('Done', 'completed'), issue('Todo', 'unstarted'), issue('Parked', 'paused')], 'next'),
      page([issue('Done', 'completed'), issue('In Review', 'started'), issue('In Progress', 'started'),
        issue('In Progress', 'started')]),
    );
    expect(await status.read()).toEqual({
      total: 7,
      states: [
        { name: 'Todo', type: 'unstarted', count: 1 },
        { name: 'In Progress', type: 'started', count: 2 },
        { name: 'In Review', type: 'started', count: 1 },
        { name: 'Done', type: 'completed', count: 2 },
        { name: 'Parked', type: 'paused', count: 1 },
      ],
    });
    expect(requests).toEqual([
      { authorization: 'sentinel-key', variables: {} },
      { authorization: 'sentinel-key', variables: { after: 'next' } },
    ]);
  });

  it('026/AC-009.1 draws counts, total, time and commit for both color schemes', () => {
    const svg = new StatusBoard({
      total: 200,
      states: [{ name: 'Todo', type: 'unstarted', count: 1 }, { name: 'Done', type: 'completed', count: 199 }],
    }).render(commit, time);
    ['200 issues by state', '>Todo</text>', '>1<tspan', '0.5%', '>199<tspan', '99.5%',
      'Generated 2026-12-24 21:04 UTC for main commit a3334a05', 'prefers-color-scheme: dark',
      '<desc id="description">Todo 1, Done 199.'].forEach((text) => expect(svg).toContain(text));
    // The smallest state stays visible and the largest fills the scale.
    expect([...svg.matchAll(/class="bar"[^>]* width="(\d+)"/gu)].map(([, width]) => width)).toEqual(['4', '400']);
  });

  it('026/NFR-001 escapes state names and refuses a commit that is not a full SHA', () => {
    const board = new StatusBoard({
      total: 1, states: [{ name: '<script>&"', type: 'started', count: 1 }],
    });
    expect(board.render(commit, time)).toContain('&#60;script&#62;&#38;&#34;');
    expect(board.render(commit, time)).not.toContain('<script');
    expect(() => board.render('main', time)).toThrow('full commit SHA');
  });

  it('026/AC-010.1 fails on an error, a refusal and an empty team, without the key', async () => {
    const failure = (answer: unknown) => answering(answer).status.read().then(() => '', String);
    expect(await failure(503)).toBe('Error: Linear answered HTTP 503.');
    expect(await failure({ errors: [{ message: 'sentinel-key' }] })).toBe('Error: Linear refused the query.');
    expect(await failure({})).toBe('Error: Linear refused the query.');
    expect(await failure(page([]))).toBe('Error: Linear returned no issues for team XNU.');
  });

  it('026/NFR-001 finds the key in the environment or in a token file', () => temporary((home) => {
    writeFileSync(path.join(home, 'token'), 'from-file\n');
    writeFileSync(path.join(home, '.linear'), 'from-home\n');
    expect(LinearStatus.key({ LINEAR_API_KEY: ' from-env\n' }, home)).toBe('from-env');
    expect(LinearStatus.key({ LINEAR_TOKEN_FILE: path.join(home, 'token') }, home)).toBe('from-file');
    expect(LinearStatus.key({}, home)).toBe('from-home');
    expect(() => LinearStatus.key({}, path.join(home, 'none'))).toThrow('Set LINEAR_API_KEY');
  }));

  it('026/AC-009.1 writes the board of the checked-out commit', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'xnu-board-'));
    try {
      const file = path.join(directory, 'board.svg');
      const { status } = answering(page([issue('Todo', 'unstarted')]));
      expect(await new ReadmeCli(() => status).execute([file])).toBe('1 issues of team XNU drawn.');
      const head = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.slice(0, 8);
      expect(readFileSync(file, 'utf8')).toContain(`main commit ${head}`);
      const refused = path.join(directory, 'refused.svg');
      const failing = new ReadmeCli(() => answering(503).status).execute([refused]);
      await expect(failing).rejects.toThrow('HTTP 503');
      expect(existsSync(refused)).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('026/AC-010.1 leaves no image when the command fails', () => temporary((home) => {
    const file = path.join(home, 'board.svg');
    const run = (...args: string[]) => spawnSync(process.execPath, ['tools/readme/src/cli.ts', ...args], {
      encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home },
    });
    expect(run().stderr).toBe('readme:linear: Expected an output file.\n');
    const failed = run(file);
    expect([failed.status, existsSync(file)]).toEqual([1, false]);
    expect(failed.stderr).toContain('Set LINEAR_API_KEY');
  }));
});

describe('board branch (026/FR-010)', () => {
  it('026/AC-010.2 writes only the image and leaves main, dev and the checkout alone', () => temporary((cwd) => {
    const env = {
      HOME: cwd,
      PATH: process.env.PATH,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_ALLOW_PROTOCOL: 'file',
      GIT_AUTHOR_NAME: 'Board test',
      GIT_AUTHOR_EMAIL: 'board@example.test',
      GIT_COMMITTER_NAME: 'Board test',
      GIT_COMMITTER_EMAIL: 'board@example.test',
    };
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.trim();
    };
    git('init', '--bare', 'server.git');
    git('init', '-b', 'main');
    git('remote', 'add', 'origin', path.join(cwd, 'server.git'));
    const base = git('commit-tree', git('write-tree'), '-m', 'initial');
    git('update-ref', 'refs/heads/main', base);
    git('push', 'origin', `${base}:refs/heads/main`, `${base}:refs/heads/dev`);
    const image = path.join(cwd, 'image.svg');
    const publish = (content: string) => {
      writeFileSync(image, content);
      return spawnSync('bash', [path.resolve('tools/readme/publish-status.sh'), image], { cwd, env, encoding: 'utf8' });
    };
    const remote = (...args: string[]) => git('--git-dir=server.git', ...args);
    expect(publish('<svg one/>').status).toBe(0);
    const first = remote('rev-parse', 'readme-status');
    expect(publish('<svg two/>').status).toBe(0);
    expect(remote('rev-parse', 'readme-status^')).toBe(first);
    expect(remote('ls-tree', '-r', '--name-only', 'readme-status')).toBe('linear-status.svg');
    expect(remote('show', 'readme-status:linear-status.svg')).toBe('<svg two/>');
    expect(remote('log', '-1', '--format=%s', 'readme-status')).toContain('[skip ci]');
    const last = remote('rev-parse', 'readme-status');
    expect(publish('error page').status).toBe(1);
    expect(remote('for-each-ref', '--format=%(refname:short) %(objectname)').split('\n')).toEqual([
      `dev ${base}`, `main ${base}`, `readme-status ${last}`,
    ]);
    expect(git('symbolic-ref', '--short', 'HEAD')).toBe('main');
    expect(git('rev-parse', 'HEAD')).toBe(base);
  }));

  it('026/AC-010.1 draws before it publishes, so a failure keeps the previous image', () => {
    const workflow = readFileSync('.github/workflows/readme-status.yml', 'utf8');
    const draw = workflow.indexOf('tools/readme/src/cli.ts "$RUNNER_TEMP/linear-status.svg"');
    expect(draw).toBeGreaterThan(0);
    expect(workflow.indexOf('publish-status.sh "$RUNNER_TEMP/linear-status.svg"')).toBeGreaterThan(draw);
    expect(workflow).toMatch(/push:\n\s+branches: \[main\]\n/u);
    expect(workflow).not.toContain('continue-on-error');
  });
});
