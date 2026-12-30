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
    // sync-dev can verify the same SHA but only main can refresh the hosted database.
    const hosted = gates.includes('hosted-catalog-seed');
    const jobs = await this.jobsOf(sha, hosted ? ['main'] : ['main', 'dev']);
    return jobs.some((run) => RequiredGate.green(run, gates)) ? 'actions' : undefined;
  }

  /**
   * 026/FR-015. The commit of `dev` that GitHub Actions verified with exactly the files of this
   * one, when this one is a merge of it. Undefined is no proof, and the caller then runs or refuses
   * everything.
   */
  async provenBy(sha: string): Promise<string | undefined> {
    const { tree, parents } = await this.repository.commit(sha);
    const [, merged] = parents;
    if (parents.length !== 2 || !merged) return undefined;
    if ((await this.repository.commit(merged)).tree !== tree) return undefined;
    if (await this.failed(sha)) return undefined;
    return await this.verifiedBy(merged, REQUIRED, 'actions') ? merged : undefined;
  }

  /**
   * Another proof never hides a failure of this commit, in any attempt of any of its runs: a newer
   * one can still be in progress. `sync-dev` runs after the gates.
   */
  private async failed(sha: string): Promise<boolean> {
    const statuses = await this.repository.statuses(sha);
    if (REQUIRED.some((gate) => ['failure', 'error'].includes(statuses.get(`ci/circleci: ${gate}`) ?? ''))) return true;
    const runs = (await this.repository.runs(sha))
      .filter((run) => run.conclusion !== 'skipped' && ['main', 'dev'].includes(run.branch));
    if (runs.some((run) => run.conclusion === 'startup_failure')) return true;
    const jobs = await Promise.all(runs.map((run) => this.repository.everyAttempt(run.id)));
    return jobs.flat().some(({ name, conclusion }) => (
      name !== 'sync-dev' && (conclusion === 'failure' || conclusion === 'timed_out')));
  }

  /** 026/FR-012: a branch leaves out what its files cannot break, and can have the SHA of dev. */
  private async jobsOf(sha: string, branches: string[]): Promise<Job[][]> {
    const runs = (await this.newestRuns(sha)).filter((run) => branches.includes(run.branch));
    return Promise.all(runs.map((run) => this.repository.jobs(run.id)));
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
