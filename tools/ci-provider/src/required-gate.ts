import type GitHubRepository from './github-repository.ts';
import type { Job, Provider, Run } from './github-repository.ts';

/** The gates of a verified commit (026/FR-006). */
export const REQUIRED = ['checks', 'e2e', 'zap-baseline'];

/** A hosted deploy also needs the hosted database migrated for that commit (019/FR-009). */
export const HOSTED = [...REQUIRED, 'hosted-catalog-seed'];

/** A commit is verified when one provider alone ran every required gate to success. */
export default class RequiredGate {
  constructor(private readonly repository: GitHubRepository) {}

  /** With `only`, the success of the other provider does not count (019/AC-011.1). */
  async verifiedBy(
    sha: string,
    gates = REQUIRED,
    only?: Provider,
  ): Promise<Provider | undefined> {
    if (only !== 'actions') {
      const statuses = await this.repository.statuses(sha);
      if (gates.every((gate) => statuses.get(`ci/circleci: ${gate}`) === 'success')) return 'circleci';
      if (only === 'circleci') return undefined;
    }
    const newest = await this.newestRuns(sha);
    // sync-dev can verify the same SHA but only main can refresh the hosted database.
    const hosted = gates.includes('hosted-catalog-seed');
    // 026/FR-012: a branch leaves out what its files cannot break, and can have the SHA of dev.
    const eligible = newest.filter((run) => run.branch === 'main' || (!hosted && run.branch === 'dev'));
    const jobs = await Promise.all(eligible.map((run) => this.repository.jobs(run.id)));
    return jobs.some((run) => RequiredGate.green(run, gates)) ? 'actions' : undefined;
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
  private static green(jobs: Job[], gates: string[]): boolean {
    return gates.every((gate) => {
      const named = jobs.filter((job) => job.name === gate);
      return named.length === 1 && named[0]!.conclusion === 'success';
    });
  }
}
