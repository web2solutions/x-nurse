import { readFileSync } from 'node:fs';
import type { Issue, IssueState } from './tickets.ts';

/**
 * 040/FR-012, FR-014 (decision 0069): the only program of the panel that reaches other companies.
 * It has the keys of Linear and GitHub, answers only the agent, and has no other right over the
 * server.
 */
export type CiRun = {
  id: string;
  name: string;
  title: string;
  branch: string;
  event: string;
  state: 'waiting' | 'running' | 'good' | 'bad' | 'cancelled';
  at: number;
  endedAt: number | null;
  url: string;
};
export type CiStep = { name: string; state: CiRun['state']; seconds: number | null };
export type CiJob = CiStep & { url: string; steps: CiStep[] };
export type CiView = {
  runs: CiRun[];
  /** Whether the stress test exists on `main`, which is the only one that GitHub shows. */
  stress: boolean;
  /** Whether a key can start it. */
  key: boolean;
  /** When GitHub was asked. Without a key it accepts sixty questions in an hour. */
  at: number;
  problem: string | null;
};
export type OutsidePorts = {
  fetch: (address: string, request: RequestInit) => Promise<Response>;
  linearKey: string;
  githubKey: string;
  now: () => number;
  linear?: string;
  github?: string;
};

const repository = 'web2solutions/x-nurse';
const team = 'XNU';
const label = 'painel';
const jobsPerPage = 100;
const mostRunJobs = 10_000;
const mostRunSteps = 200_000;
const incompleteJobs = 'A cobertura dos jobs mudou ou está incompleta. Atualize a execução e tente novamente.';

const stateOf = (status: unknown, conclusion: unknown): CiRun['state'] => (status !== 'completed' && (status === 'in_progress' ? 'running' : 'waiting'))
  || ((conclusion === 'success' || conclusion === 'skipped' || conclusion === 'neutral') && 'good')
  || (conclusion === 'cancelled' && 'cancelled')
  || 'bad';

type Kept = { at: number; value: unknown };

export default class Outside {
  readonly #ports: OutsidePorts;

  readonly #kept = new Map<string, Kept>();

  #team: Promise<{ id: string; todo: string; label: string }> | null = null;

  constructor(ports: OutsidePorts) {
    this.#ports = ports;
  }

  async #linear<Data>(query: string, variables: object): Promise<Data> {
    const { linearKey, linear = 'https://api.linear.app/graphql' } = this.#ports;
    if (linearKey === '') {
      throw new Error('no key');
    }
    const answer = await this.#ports.fetch(linear, {
      method: 'POST',
      headers: { authorization: linearKey, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15_000),
    });
    const { data, errors } = (await answer.json()) as {
      data?: Data;
      errors?: { message?: string }[];
    };
    if (!answer.ok || !data || errors?.length) {
      // The words of Linear never have the key.
      throw new Error(`Linear: ${answer.status} ${errors?.[0]?.message ?? ''}`.trim());
    }
    return data;
  }

  /** The team, its state Todo, and the label of the panel, which is made when it does not exist. */
  #home(): Promise<{ id: string; todo: string; label: string }> {
    this.#team ??= this.#findHome().catch((error: unknown) => {
      this.#team = null;
      throw error;
    });
    return this.#team;
  }

  async #findHome() {
    const { teams } = await this.#linear<{
      teams: {
        nodes: {
          id: string;
          states: { nodes: { id: string; type: string; name: string }[] };
          labels: { nodes: { id: string; name: string }[] };
        }[];
      };
    }>(
      `query ($key: String!, $label: String!) { teams(filter: { key: { eq: $key } }) { nodes { id
        states { nodes { id type name } } labels(filter: { name: { eq: $label } }) { nodes { id name } } } } }`,
      { key: team, label },
    );
    const [found] = teams.nodes;
    const states = found?.states.nodes.filter(({ type }) => type === 'unstarted') ?? [];
    const todo = states.find(({ name }) => name === 'Todo') ?? states[0];
    if (!found || !todo) {
      throw new Error('Linear: the team was not found');
    }
    const known = found.labels.nodes[0]?.id;
    if (known) {
      return { id: found.id, todo: todo.id, label: known };
    }
    const { issueLabelCreate } = await this.#linear<{
      issueLabelCreate: { issueLabel: { id: string } };
    }>(
      'mutation ($input: IssueLabelCreateInput!) { issueLabelCreate(input: $input) { issueLabel { id } } }',
      { input: { name: label, teamId: found.id } },
    );
    return { id: found.id, todo: todo.id, label: issueLabelCreate.issueLabel.id };
  }

  async open({
    id,
    title,
    description,
  }: {
    id: string;
    title: string;
    description: string;
  }): Promise<Issue> {
    const home = await this.#home();
    // An answer that was lost left the issue there: the same identifier finds it.
    const { issues } = await this.#linear<{ issues: { nodes: Issue[] } }>(
      'query ($id: ID!) { issues(filter: { id: { eq: $id } }) { nodes { id identifier url } } }',
      { id },
    );
    if (issues.nodes[0]) {
      return issues.nodes[0];
    }
    const { issueCreate } = await this.#linear<{ issueCreate: { issue: Issue } }>(
      'mutation ($input: IssueCreateInput!) { issueCreate(input: $input) { issue { id identifier url } } }',
      {
        input: {
          id,
          title,
          description,
          teamId: home.id,
          stateId: home.todo,
          labelIds: [home.label],
        },
      },
    );
    return issueCreate.issue;
  }

  async states(ids: readonly string[]): Promise<IssueState[]> {
    const { issues } = await this.#linear<{
      issues: {
        nodes: {
          id: string;
          completedAt: string | null;
          state: { type: string };
        }[];
      };
    }>(
      'query ($ids: [ID!]!) { issues(first: 100, filter: { id: { in: $ids } }) { nodes { id completedAt state { type } } } }',
      { ids },
    );
    return issues.nodes.map(({ id, completedAt, state }) => ({
      id,
      type: state.type,
      at: completedAt === null ? null : Date.parse(completedAt),
    }));
  }

  async comment(id: string, body: string): Promise<void> {
    await this.#linear(
      'mutation ($input: CommentCreateInput!) { commentCreate(input: $input) { success } }',
      { input: { issueId: id, body } },
    );
  }

  async reopen(id: string, body: string): Promise<void> {
    const { todo } = await this.#home();
    await this.comment(id, body);
    await this.#linear(
      'mutation ($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }',
      { id, input: { stateId: todo } },
    );
  }

  /** One question for each address, however many pages are open. */
  async #github(target: string, keepMs: number): Promise<unknown> {
    const { now, githubKey, github = 'https://api.github.com' } = this.#ports;
    const kept = this.#kept.get(target);
    if (kept && now() - kept.at < keepMs) {
      return kept.value;
    }
    const answer = await this.#ports.fetch(`${github}/repos/${repository}${target}`, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'server-panel',
        ...(githubKey === '' ? {} : { authorization: `Bearer ${githubKey}` }),
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!answer.ok) {
      throw new Error(
        answer.status === 403 || answer.status === 429
          ? 'O GitHub não aceita mais perguntas nesta hora.'
          : `O GitHub respondeu ${answer.status}.`,
      );
    }
    const value: unknown = await answer.json();
    this.#kept.set(target, { at: now(), value });
    if (this.#kept.size > 100) {
      this.#kept.delete(this.#kept.keys().next().value!);
    }
    return value;
  }

  /**
   * How long an answer of GitHub serves. Without a key there are sixty in an hour for everything.
   */
  get #pace(): number {
    return this.#ports.githubKey === '' ? 150_000 : 10_000;
  }

  async ci(): Promise<CiView> {
    const base = { key: this.#ports.githubKey !== '', at: this.#ports.now() };
    try {
      const [found, workflows] = (await Promise.all([
        this.#github('/actions/runs?per_page=20', this.#pace),
        this.#github('/actions/workflows?per_page=100', 30 * 60_000),
      ])) as [{ workflow_runs?: Record<string, unknown>[] }, { workflows?: { path?: string }[] }];
      return {
        ...base,
        runs: (found.workflow_runs ?? []).map((run) => ({
          id: String(run.id),
          name: String(run.name),
          title: String(run.display_title ?? '').slice(0, 160),
          branch: String(run.head_branch),
          event: String(run.event),
          state: stateOf(run.status, run.conclusion),
          at: Date.parse(String(run.run_started_at ?? run.created_at)),
          endedAt: run.status === 'completed' ? Date.parse(String(run.updated_at)) : null,
          url: `https://github.com/${repository}/actions/runs/${String(run.id)}`,
        })),
        stress: (workflows.workflows ?? []).some(
          (each) => each.path === '.github/workflows/stress.yml',
        ),
        problem: null,
      };
    } catch (error) {
      return {
        ...base,
        runs: [],
        stress: false,
        problem: error instanceof Error ? error.message.slice(0, 200) : 'O GitHub não respondeu.',
      };
    }
  }

  static #record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  static #step(value: unknown): CiStep {
    if (!Outside.#record(value) || typeof value.name !== 'string' || typeof value.status !== 'string'
      || !(value.conclusion == null || typeof value.conclusion === 'string')) {
      throw new Error(incompleteJobs);
    }
    const from = typeof value.started_at === 'string' ? Date.parse(value.started_at) : NaN;
    const to = typeof value.completed_at === 'string' ? Date.parse(value.completed_at) : NaN;
    return {
      name: value.name,
      state: stateOf(value.status, value.conclusion),
      seconds: Number.isFinite(from + to) ? Math.max(0, Math.round((to - from) / 1000)) : null,
    };
  }

  static #jobsPage(value: unknown, run: string): {
    total: number; jobs: { id: string; value: CiJob }[]; steps: number;
  } {
    if (!Outside.#record(value) || typeof value.total_count !== 'number'
      || !Number.isSafeInteger(value.total_count) || value.total_count < 0
      || !Array.isArray(value.jobs) || value.jobs.length > jobsPerPage) {
      throw new Error(incompleteJobs);
    }
    if (value.total_count > mostRunJobs) {
      throw new Error('A cobertura excede o limite seguro de 10.000 jobs. Consulte a execução completa no GitHub.');
    }
    let steps = 0;
    const jobs = value.jobs.map((job: unknown) => {
      if (!Outside.#record(job)
        || !(typeof job.id === 'string' || (typeof job.id === 'number' && Number.isSafeInteger(job.id)))
        || !/^[1-9]\d{0,19}$/u.test(String(job.id))
        || !(job.steps === undefined || Array.isArray(job.steps))) throw new Error(incompleteJobs);
      const list: unknown[] = job.steps ?? [];
      steps += list.length;
      if (steps > mostRunSteps) {
        throw new Error('A cobertura excede o limite seguro de 200.000 etapas. Consulte a execução completa no GitHub.');
      }
      return {
        id: String(job.id),
        value: {
          ...Outside.#step(job),
          url: `https://github.com/${repository}/actions/runs/${run}/job/${String(job.id)}`,
          steps: list.map((step) => Outside.#step(step)),
        },
      };
    });
    return { total: value.total_count, jobs, steps };
  }

  async run(id: string): Promise<CiJob[]> {
    if (!/^[1-9]\d{0,19}$/u.test(id)) throw new Error('O identificador da execução não é válido.');
    const jobs: CiJob[] = [];
    const seen = new Set<string>();
    let total: number | null = null;
    let page = 1;
    let steps = 0;
    while (total === null || jobs.length < total) {
      // Numeric pages keep credentials on the fixed repository; Link URLs are not followed.
      // eslint-disable-next-line no-await-in-loop
      const value = await this.#github(
        `/actions/runs/${id}/jobs?filter=latest&per_page=${jobsPerPage}&page=${page}`,
        this.#pace,
      );
      const found = Outside.#jobsPage(value, id);
      total ??= found.total;
      const expected = Math.min(jobsPerPage, total - jobs.length);
      if (found.total !== total || found.jobs.length !== expected) {
        throw new Error(incompleteJobs);
      }
      steps += found.steps;
      if (steps > mostRunSteps) {
        throw new Error('A cobertura excede o limite seguro de 200.000 etapas. Consulte a execução completa no GitHub.');
      }
      found.jobs.forEach((job) => {
        if (seen.has(job.id)) throw new Error(incompleteJobs);
        seen.add(job.id);
        jobs.push(job.value);
      });
      page += 1;
    }
    return jobs;
  }

  async start(visitors: number, seconds: number): Promise<void> {
    const { githubKey, github = 'https://api.github.com' } = this.#ports;
    if (githubKey === '') {
      throw new Error('Falta a chave do GitHub neste servidor.');
    }
    const answer = await this.#ports.fetch(
      `${github}/repos/${repository}/actions/workflows/stress.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'server-panel',
          authorization: `Bearer ${githubKey}`,
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: { visitors: String(visitors), seconds: String(seconds) },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (answer.status !== 204) {
      throw new Error(
        answer.status === 404
          ? 'O teste ainda não está na main, ou a chave não tem este direito.'
          : `O GitHub respondeu ${answer.status}.`,
      );
    }
    this.#kept.delete('/actions/runs?per_page=20');
  }

  /** The calls of the agent. */
  async answer(name: string, body: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'open':
        return this.open(body as { id: string; title: string; description: string });
      case 'states':
        return this.states(body.ids as string[]);
      case 'comment':
        return this.comment(String(body.id), String(body.text));
      case 'reopen':
        return this.reopen(String(body.id), String(body.text));
      case 'ci':
        return this.ci();
      case 'run':
        return this.run(String(body.id));
      case 'start':
        return this.start(Number(body.visitors), Number(body.seconds));
      default:
        throw new Error('unknown');
    }
  }
}

if (import.meta.main) {
  const directory = process.env.CREDENTIALS_DIRECTORY ?? '';
  const key = (name: string): string => {
    try {
      return readFileSync(`${directory}/${name}`, 'utf8').trim();
    } catch {
      return '';
    }
  };
  const outside = new Outside({
    fetch,
    linearKey: key('linear'),
    githubKey: key('github'),
    now: Date.now,
    ...(process.env.OUTSIDE_LINEAR ? { linear: process.env.OUTSIDE_LINEAR } : {}),
    ...(process.env.OUTSIDE_GITHUB ? { github: process.env.OUTSIDE_GITHUB } : {}),
  });
  Bun.serve({
    unix: '/run/xnurse-panel-outside/outside.sock',
    async fetch(request) {
      const name = new URL(request.url).pathname.slice(1);
      const body = Object(await request.json().catch(() => null)) as Record<string, unknown>;
      try {
        return Response.json({ value: (await outside.answer(name, body)) ?? null });
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 300) : 'failed';
        process.stderr.write(`${name}: ${message}\n`);
        return Response.json({ message }, { status: 502 });
      }
    },
  });
}
