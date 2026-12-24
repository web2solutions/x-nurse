import type GitHubRepository from './github-repository.ts';
import type { Provider } from './github-repository.ts';

/** The gates of a verified commit (026/FR-006). */
export const REQUIRED = ['checks', 'e2e', 'zap-baseline'];

/** A commit is verified when one provider alone ran every required gate to success. */
export default class RequiredGate {
  constructor(private readonly repository: GitHubRepository) {}

  async verifiedBy(sha: string): Promise<Provider | undefined> {
    const statuses = await this.repository.statuses(sha);
    if (REQUIRED.every((gate) => statuses.get(`ci/circleci: ${gate}`) === 'success')) return 'circleci';
    // The newest real run decides: an older green run does not hide a later failure.
    const run = (await this.repository.runs(sha)).find((item) => item.conclusion !== 'skipped');
    if (!run) return undefined;
    const jobs = await this.repository.jobs(run.id);
    const green = (gate: string) => {
      const named = jobs.filter((job) => job.name === gate);
      return named.length === 1 && named[0]!.conclusion === 'success';
    };
    return REQUIRED.every(green) ? 'actions' : undefined;
  }
}
