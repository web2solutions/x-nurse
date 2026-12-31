import ApiError from './api-error.ts';
import type JsonApi from './json-api.ts';
import Shape from './shape.ts';

export type Provider = 'circleci' | 'actions';
export type Run = {
  id: number;
  branch: string;
  /** A push, or a person that started it. */
  event: string;
  status: string;
  conclusion: string | null;
};
export type Job = {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  runner: number;
  steps: number;
};

export type Commit = { tree: string; parents: string[] };

const VARIABLE = 'CI_PROVIDER';
const WORKFLOW = 'ci.yml';

/** The parts of the GitHub API that the provider switch and the gate use. */
export default class GitHubRepository {
  constructor(private readonly api: JsonApi, private readonly repository: string) {}

  private route(path: string): string {
    return `/repos/${this.repository}/${path}`;
  }

  /** Undefined means that the owner has not turned the switch on (026/FR-007). */
  async provider(): Promise<Provider | undefined> {
    let answer: unknown;
    try {
      answer = await this.api.get(this.route(`actions/variables/${VARIABLE}`));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    }
    const { value } = Shape.object(answer, 'variable');
    if (value !== 'circleci' && value !== 'actions') {
      throw new Error(`${VARIABLE} must be "circleci" or "actions".`);
    }
    return value;
  }

  async activate(provider: Provider): Promise<void> {
    await this.api.request('PATCH', this.route(`actions/variables/${VARIABLE}`), {
      name: VARIABLE, value: provider,
    });
  }

  async workflowActive(): Promise<boolean> {
    const workflow = Shape.object(await this.api.get(this.route(`actions/workflows/${WORKFLOW}`)), 'workflow');
    return workflow.state === 'active';
  }

  async commit(sha: string): Promise<Commit> {
    const answer = Shape.object(await this.api.get(this.route(`git/commits/${sha}`)), 'commit');
    return {
      tree: Shape.text(Shape.object(answer.tree, 'tree').sha, 'tree SHA'),
      parents: Shape.list(answer.parents, 'parents').map((parent) => Shape.text(parent.sha, 'parent SHA')),
    };
  }

  /** Branches whose newest commit is this one. An older commit is not verified again. */
  async heads(sha: string): Promise<string[]> {
    const branches = await this.api.get(this.route(`commits/${sha}/branches-where-head`));
    return Shape.list(branches, 'branches').map((branch) => Shape.text(branch.name, 'branch name'));
  }

  /**
   * Verification runs of one commit, newest first. Only a run that this repository started from
   * its own push counts: the pull request of a fork runs the workflow file of the fork, which can
   * report any gate as green (026/AC-006.2).
   */
  async runs(sha: string): Promise<Run[]> {
    const answer = Shape.object(
      await this.api.get(this.route(`actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&per_page=50`)),
      'runs',
    );
    return Shape.list(answer.workflow_runs, 'workflow_runs').filter((run) => this.owns(run)).map((run) => ({
      id: Shape.number(run.id, 'run id'),
      // GitHub answers null when it no longer knows the branch.
      branch: typeof run.head_branch === 'string' ? run.head_branch : '',
      event: Shape.text(run.event, 'run event'),
      status: Shape.text(run.status, 'run status'),
      conclusion: run.conclusion === null ? null : Shape.text(run.conclusion, 'run conclusion'),
    }));
  }

  private owns(run: Record<string, unknown>): boolean {
    if (run.event !== 'push' && run.event !== 'workflow_dispatch') return false;
    // GitHub answers null when the repository of the run no longer exists.
    if (run.head_repository === null) return false;
    const { full_name: name } = Shape.object(run.head_repository, 'run repository');
    return Shape.text(name, 'run repository name').toLowerCase() === this.repository.toLowerCase();
  }

  jobs(run: number): Promise<Job[]> {
    return this.jobsOf(run, 'latest');
  }

  /** The jobs of every attempt: a run that a person started again keeps its number. */
  everyAttempt(run: number): Promise<Job[]> {
    return this.jobsOf(run, 'all');
  }

  private async jobsOf(run: number, filter: 'latest' | 'all'): Promise<Job[]> {
    const answer = Shape.object(
      await this.api.get(this.route(`actions/runs/${run}/jobs?filter=${filter}&per_page=100`)),
      'jobs',
    );
    const jobs = Shape.list(answer.jobs, 'jobs');
    if (filter === 'all' && Shape.number(answer.total_count, 'job count') > jobs.length) {
      throw new Error('The run has more jobs than one answer holds.');
    }
    return jobs.map((job) => ({
      id: Shape.number(job.id, 'job id'),
      name: Shape.text(job.name, 'job name'),
      status: Shape.text(job.status, 'job status'),
      conclusion: job.conclusion === null ? null : Shape.text(job.conclusion, 'job conclusion'),
      // A job that is still waiting has no runner yet; GitHub answers null or zero.
      runner: typeof job.runner_id === 'number' ? job.runner_id : 0,
      steps: Shape.list(job.steps ?? [], 'steps').length,
    }));
  }

  /** Undefined when the credential may not read annotations (decision 0042). */
  async annotations(job: number): Promise<string[] | undefined> {
    try {
      const answer = await this.api.get(this.route(`check-runs/${job}/annotations`));
      return Shape.list(answer, 'annotations').map((item) => Shape.text(item.message, 'annotation'));
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) return undefined;
      throw error;
    }
  }

  async startVerification(branch: string): Promise<void> {
    await this.api.request('POST', this.route(`actions/workflows/${WORKFLOW}/dispatches`), { ref: branch });
  }

  /** The newest state of every commit status, by context. */
  async statuses(sha: string): Promise<Map<string, string>> {
    const answer = Shape.object(await this.api.get(this.route(`commits/${sha}/status?per_page=100`)), 'status');
    return new Map(Shape.list(answer.statuses, 'statuses').map((status) => [
      Shape.text(status.context, 'context'), Shape.text(status.state, 'state'),
    ]));
  }
}
