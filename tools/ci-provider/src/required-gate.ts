import type GitHubRepository from './github-repository.ts';
import type { Job, Provider, Run } from './github-repository.ts';

/** The gates of a verified commit (026/FR-006). */
export const REQUIRED = ['checks', 'e2e', 'zap-baseline'];

/** A commit is verified when one provider alone ran every required gate to success. */
export default class RequiredGate {
  constructor(private readonly repository: GitHubRepository) {}

  async verifiedBy(sha: string): Promise<Provider | undefined> {
    const statuses = await this.repository.statuses(sha);
    if (REQUIRED.every((gate) => statuses.get(`ci/circleci: ${gate}`) === 'success')) return 'circleci';
    const newest = await this.newestRuns(sha);
    const jobs = await Promise.all(newest.map((run) => this.repository.jobs(run.id)));
    return jobs.some(RequiredGate.green) ? 'actions' : undefined;
  }

  /**
   * The newest real run of each branch: an older green run does not hide a later failure of its
   * branch. Branches count apart, because sync-dev moves `dev` to the tested commit of `main`
   * and that starts a second run while the first one is still ending.
   */
  private async newestRuns(sha: string): Promise<Run[]> {
    const newest = new Map<string, Run>();
    (await this.repository.runs(sha)).filter((run) => run.conclusion !== 'skipped').forEach((run) => {
      if (!newest.has(run.branch)) newest.set(run.branch, run);
    });
    return [...newest.values()];
  }

  /** One run holds every gate exactly once, and each succeeded. */
  private static green(jobs: Job[]): boolean {
    return REQUIRED.every((gate) => {
      const named = jobs.filter((job) => job.name === gate);
      return named.length === 1 && named[0]!.conclusion === 'success';
    });
  }
}
