import { writeFileSync } from 'node:fs';

/**
 * 040 (T-006, T-007): stands for Linear and GitHub in the panel drill. It keeps the issues that
 * the panel opens, and refuses a question without the example key. The drill completes an issue
 * by `/complete`.
 */
type Issue = {
  id: string; identifier: string; url: string; title: string; description: string;
  completedAt: string | null; state: { type: string };
};
const issues = new Map<string, Issue>();
const comments: string[] = [];
const started: unknown[] = [];
const save = () => writeFileSync('/tmp/outside.json', JSON.stringify({
  issues: [...issues.values()], comments, started,
}));

function linear({ query, variables }: { query: string; variables: Record<string, never> }): object {
  const { input, id, ids } = variables as unknown as {
    input: Record<string, string>; id: string; ids: string[];
  };
  if (query.includes('teams(')) {
    return { teams: { nodes: [{ id: 'team', states: { nodes: [{ id: 'todo', type: 'unstarted', name: 'Todo' }] }, labels: { nodes: [{ id: 'label', name: 'painel' }] } }] } };
  }
  if (query.includes('issueCreate')) {
    const number = issues.size + 1;
    issues.set(input.id!, {
      id: input.id!, identifier: `XNU-${number}`, url: `https://linear.app/example/issue/XNU-${number}`, title: input.title!, description: input.description!, completedAt: null, state: { type: 'unstarted' },
    });
    return { issueCreate: { issue: issues.get(input.id!) } };
  }
  if (query.includes('issueUpdate')) {
    Object.assign(issues.get(id)!, { completedAt: null, state: { type: 'unstarted' } });
    return { issueUpdate: { success: true } };
  }
  if (query.includes('commentCreate')) {
    comments.push(input.body!);
    return { commentCreate: { success: true } };
  }
  const nodes = [...issues.values()].filter((each) => (ids ?? [id]).includes(each.id));
  return { issues: { nodes } };
}

const at = new Date(Date.now() - 90_000).toISOString();
const run = {
  id: 77, name: 'CI', path: '.github/workflows/ci.yml', display_title: 'Example change', head_branch: 'dev', event: 'push', status: 'in_progress', conclusion: null, created_at: at, run_started_at: at, updated_at: at,
};

Bun.serve({
  hostname: '127.0.0.1',
  port: 8098,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/complete') {
      [...issues.values()].forEach((issue) => (
        Object.assign(issue, { completedAt: new Date().toISOString(), state: { type: 'completed' } })));
      save();
      return new Response('done');
    }
    if (pathname === '/linear') {
      if (request.headers.get('authorization') !== 'lin_api_example_of_the_drill') {
        return Response.json({ errors: [{ message: 'no key' }] }, { status: 401 });
      }
      const data = linear(await request.json() as Parameters<typeof linear>[0]);
      save();
      return Response.json({ data });
    }
    if (pathname.endsWith('/dispatches')) {
      started.push(await request.json());
      save();
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith('/logs')) {
      return new Response(`${at} Run example\n${at} error: example rule failed\n`);
    }
    if (pathname.includes('/compare/')) {
      const [from, to] = pathname.split('/compare/')[1]!.split('...');
      return Response.json({
        total_commits: 1,
        commits: [{ sha: to, commit: { message: `Example change after ${from}`, author: { name: 'Example', date: at } } }],
        files: [{ filename: 'apps/api/src/example.ts' }],
      });
    }
    if (pathname.endsWith('/jobs')) {
      return Response.json({
        total_count: 2,
        jobs: [{
          id: 1,
          name: 'test',
          status: 'in_progress',
          conclusion: null,
          started_at: at,
          completed_at: null,
          steps: [
            {
              name: 'Install', status: 'completed', conclusion: 'success', started_at: at, completed_at: new Date(Date.parse(at) + 30_000).toISOString(),
            },
            {
              name: 'Unit tests', status: 'in_progress', conclusion: null, started_at: at, completed_at: null,
            },
          ],
        }, {
          id: 2,
          name: 'lint',
          status: 'completed',
          conclusion: 'failure',
          started_at: at,
          completed_at: new Date(Date.parse(at) + 20_000).toISOString(),
          steps: [{
            name: 'Rules', status: 'completed', conclusion: 'failure', started_at: at, completed_at: new Date(Date.parse(at) + 20_000).toISOString(),
          }],
        }],
      });
    }
    return Response.json(pathname.endsWith('/workflows') || pathname.includes('/actions/workflows')
      ? { workflows: [{ path: '.github/workflows/stress.yml' }] } : { workflow_runs: [run] });
  },
});
