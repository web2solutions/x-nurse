import { readFileSync } from 'node:fs';
import { safeText } from './safe-text.ts';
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
export type CiStep = { name: string; state: CiRun['state']; seconds: number | null; skipped?: true };
export type CiJob = CiStep & { id: string; startedAt: number | null; url: string; steps: CiStep[] };
/** The runs that made one version: the checks, and then the package that the server takes. */
export type PipelineView = {
  commit: string;
  at: number;
  checks: PipelineRun | null;
  package: PipelineRun | null
};
export type PipelineRun = CiRun & { jobs: CiJob[] };
/** One commit between two versions, by its first line. */
export type CommitView = { sha: string; title: string; author: string; at: number; url: string };
export type CommitsView = {
  /** The newest first. GitHub gives 250 at most, so `total` can be larger. */
  commits: CommitView[]; total: number; migrations: string[]; runtime: boolean;
};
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

  /**
   * One question for each address, however many pages are open. An answer from before `after` is
   * asked again: what a
   * run said while it moved is not what it says at its end.
   */
  async #github(target: string, keepMs: number, after = 0): Promise<unknown> {
    const { now, githubKey, github = 'https://api.github.com' } = this.#ports;
    const kept = this.#kept.get(target);
    if (kept && now() - kept.at < keepMs && kept.at >= after) {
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
        runs: (found.workflow_runs ?? []).map(Outside.#run),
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

  static #run(this: void, run: Record<string, unknown>): CiRun {
    return {
      id: String(run.id),
      name: String(run.name),
      title: String(run.display_title ?? '').slice(0, 160),
      branch: String(run.head_branch),
      event: String(run.event),
      state: stateOf(run.status, run.conclusion),
      at: Date.parse(String(run.run_started_at ?? run.created_at)),
      endedAt: run.status === 'completed' ? Date.parse(String(run.updated_at)) : null,
      url: `https://github.com/${repository}/actions/runs/${String(run.id)}`,
    };
  }

  static #record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  static #time(value: unknown): number | null {
    const at = typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(at) ? at : null;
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
      ...(value.conclusion === 'skipped' ? { skipped: true as const } : {}),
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
          id: String(job.id),
          startedAt: Outside.#time(job.started_at),
          url: `https://github.com/${repository}/actions/runs/${run}/job/${String(job.id)}`,
          steps: list.map((step) => Outside.#step(step)),
        },
      };
    });
    return { total: value.total_count, jobs, steps };
  }

  async run(id: string, keepMs = this.#pace, after = 0): Promise<CiJob[]> {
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
        keepMs,
        after,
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

  /**
   * 040/FR-031: the jobs behind one version. A commit has many runs: the ones of its branch, the
   * ones of a second try,
   * and the ones that a newer push cut. What runs now says the most, then what passed, then the
   * newest.
   */
  async pipeline(commit: string): Promise<PipelineView> {
    if (!/^[a-f\d]{40}$/u.test(commit)) throw new Error('A versão não é válida.');
    // Without a key the questions of an hour are few, and the list of the CI needs them too.
    const keepMs = this.#ports.githubKey === '' ? this.#pace * 2 : this.#pace;
    const found = await this.#github(`/actions/runs?head_sha=${commit}&per_page=50`, keepMs);
    const all = Outside.#record(found) && Array.isArray(found.workflow_runs)
      ? found.workflow_runs.filter(Outside.#record)
      : [];
    const best = async (file: string, passed: boolean): Promise<PipelineRun | null> => {
      const runs = all.filter(({ path, event }) => path === `.github/workflows/${file}` && event !== 'pull_request')
        .map(Outside.#run).sort((one, other) => other.at - one.at);
      const chosen = (passed ? undefined : runs.find(({ state }) => state === 'running' || state === 'waiting'))
        ?? runs.find(({ state }) => state === 'good') ?? runs[0];
      if (!chosen) return null;
      // A run that ended does not change, so it is asked once. GitHub closes the last jobs some
      // seconds after the run.
      const rested = (chosen.endedAt ?? Infinity) + 60_000;
      return {
        ...chosen,
        jobs: await (this.#ports.now() < rested
          ? this.run(chosen.id, keepMs)
          : this.run(chosen.id, 3_600_000, rested)),
      };
    };
    const made = await best('release-package.yml', false);
    // Once the package exists, a repeated check of the same commit decides nothing.
    return {
      commit, at: this.#ports.now(), checks: await best('ci.yml', made?.state === 'good'), package: made,
    };
  }

  /** What one version has and another does not (040/FR-028). A pair of commits never changes. */
  async commits(from: string, to: string): Promise<CommitsView> {
    if (![from, to].every((commit) => /^[a-f\d]{7,64}$/u.test(commit))) throw new Error('A versão não é válida.');
    const found = await this.#github(`/compare/${from}...${to}?per_page=100`, 24 * 3_600_000);
    if (!Outside.#record(found) || !Array.isArray(found.commits)) throw new Error('O GitHub não comparou estas versões.');
    const files = (Array.isArray(found.files) ? found.files : []).flatMap((file: unknown) => (
      Outside.#record(file) && typeof file.filename === 'string' ? [file.filename] : []));
    return {
      commits: found.commits.flatMap((each: unknown): CommitView[] => {
        if (!Outside.#record(each) || !Outside.#record(each.commit)) return [];
        const author = Outside.#record(each.commit.author) ? each.commit.author : {};
        return [{
          sha: String(each.sha),
          title: String(each.commit.message ?? '').split('\n')[0]!.slice(0, 160),
          author: String(author.name ?? '').slice(0, 80),
          at: Outside.#time(author.date) ?? 0,
          url: `https://github.com/${repository}/commit/${String(each.sha)}`,
        }];
      }).reverse(),
      total: Number(found.total_commits ?? found.commits.length),
      migrations: files.filter((file) => /(?:^|\/)migrations\/[^/]+$/u.test(file)).slice(0, 50),
      runtime: files.includes('.bun-version'),
    };
  }

  /** The end of what a job wrote. GitHub gives it only with a key. */
  async log(id: string): Promise<string[]> {
    const { githubKey, github = 'https://api.github.com' } = this.#ports;
    if (!/^[1-9]\d{0,19}$/u.test(id)) throw new Error('O identificador do job não é válido.');
    if (githubKey === '') throw new Error('O GitHub só mostra o log com a chave, e este servidor não tem.');
    const answer = await this.#ports.fetch(`${github}/repos/${repository}/actions/jobs/${id}/logs`, {
      headers: { 'user-agent': 'server-panel', authorization: `Bearer ${githubKey}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!answer.ok) throw new Error(`O GitHub respondeu ${answer.status}.`);
    return (await answer.text()).trimEnd().split('\n').slice(-80)
      // Each line starts with its time, and a colored one has the codes of a terminal.
      .map((line) => safeText(line.replace(/^\d{4}-[\dT:.]+Z /u, '').split('\u001b').map((piece, index) => (index === 0 ? piece : piece.replace(/^\[[\d;]*m/u, ''))).join(''), 400));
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
      case 'pipeline':
        return this.pipeline(String(body.commit));
      case 'commits':
        return this.commits(String(body.from), String(body.to));
      case 'log':
        return this.log(String(body.id));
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
