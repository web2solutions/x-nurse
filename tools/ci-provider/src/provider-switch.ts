import type CircleCiJobs from './circleci-jobs.ts';
import type GitHubRepository from './github-repository.ts';
import type { Job, Provider, Run } from './github-repository.ts';

const BILLING = /account payments have failed|spending limit needs to be increased/u;
const PRIORITY = ['main', 'dev'];
export type Wait = { attempts: number; pause: () => Promise<void> };

/** 026/FR-003–FR-005. Moves verification only on proof that a provider refused for credit. */
export default class ProviderSwitch {
  /**
   * `variables` holds the owner's credential, which reads and writes the provider variable.
   * `actions` holds the credential that reads runs and may start one.
   */
  constructor(
    private readonly variables: GitHubRepository,
    private readonly actions: GitHubRepository,
  ) {}

  /** Runs on GitHub Actions after a failed CircleCI status. Returns what happened. */
  async leaveCircleCi(
    circle: CircleCiJobs,
    sha: string,
    statusUrl: string,
    wait: Wait,
  ): Promise<string> {
    const active = await this.variables.provider();
    if (!active) return 'The provider switch is off.';
    if (!await circle.refusedForCredit(statusUrl)) {
      return 'CircleCI ran this job; its failure does not move verification.';
    }
    const heads = await this.actions.heads(sha);
    const branch = PRIORITY.find((name) => heads.includes(name)) ?? heads[0];
    if (!branch) return 'A newer commit replaced this one; nothing to verify.';
    if (!await this.actions.workflowActive()) {
      throw new Error('The GitHub Actions workflow CI is disabled; verification cannot move there.');
    }
    if (active !== 'actions') await this.variables.activate('actions');
    if (await this.alreadyVerifying(sha, wait)) {
      return 'GitHub Actions already has a verification of this commit.';
    }
    await this.actions.startVerification(branch);
    return `CircleCI has no credit; GitHub Actions verifies ${branch}.`;
  }

  /**
   * The push that CircleCI refused also created an Actions run, which skips every job when it
   * was evaluated before the move. Wait until that is known. A refused or finished run counts
   * as a verification, so a second refusal never starts a retry loop.
   */
  private async alreadyVerifying(sha: string, wait: Wait): Promise<boolean> {
    for (let attempt = 0; attempt < wait.attempts; attempt += 1) {
      // eslint-disable-next-line no-await-in-loop
      const runs = (await this.actions.runs(sha)).filter((run) => !ProviderSwitch.skipped(run));
      if (!runs.length) return false;
      if (runs.some((run) => run.status === 'completed')) return true;
      // eslint-disable-next-line no-await-in-loop
      const jobs = await Promise.all(runs.map((run) => this.actions.jobs(run.id)));
      if (jobs.flat().some(ProviderSwitch.started)) return true;
      // eslint-disable-next-line no-await-in-loop
      await wait.pause();
    }
    return true;
  }

  /** Runs in the CircleCI decision job. Returns the provider that verifies this commit. */
  async decide(sha: string, wait: Wait): Promise<Provider> {
    if (await this.variables.provider() !== 'actions') return 'circleci';
    let found = false;
    for (let attempt = 0; attempt < wait.attempts; attempt += 1) {
      // Each look depends on the time since the last one; they cannot run together.
      // eslint-disable-next-line no-await-in-loop
      const run = (await this.actions.runs(sha)).find((item) => !ProviderSwitch.skipped(item));
      if (run) {
        found = true;
        // eslint-disable-next-line no-await-in-loop
        const jobs = (await this.actions.jobs(run.id)).filter((job) => job.conclusion !== 'skipped');
        if (run.conclusion === 'cancelled' || jobs.some(ProviderSwitch.started)) return 'actions';
        // eslint-disable-next-line no-await-in-loop
        if (await this.refused(run, jobs)) {
          // eslint-disable-next-line no-await-in-loop
          await this.variables.activate('circleci');
          return 'circleci';
        }
        if (run.status === 'completed') {
          throw new Error('GitHub Actions ended without starting a job, and not for credit.');
        }
      }
      // eslint-disable-next-line no-await-in-loop
      await wait.pause();
    }
    if (!found) throw new Error('GitHub Actions is active but has no verification of this commit.');
    return 'actions';
  }

  private async refused(run: Run, jobs: Job[]): Promise<boolean> {
    if (run.status !== 'completed' || run.conclusion !== 'failure' || !jobs.length
      || jobs.some((job) => job.status !== 'completed' || job.conclusion !== 'failure')) return false;
    const messages = await this.actions.annotations(jobs[0]!.id);
    return messages === undefined || messages.some((message) => BILLING.test(message));
  }

  private static started(job: Job): boolean {
    return job.runner > 0 || job.steps > 0;
  }

  private static skipped(run: Run): boolean {
    return run.status === 'completed' && run.conclusion === 'skipped';
  }
}
