import { setTimeout } from 'node:timers/promises';
import CircleCiJobs from './circleci-jobs.ts';
import GitHubRepository from './github-repository.ts';
import JsonApi, { type Fetch } from './json-api.ts';
import ProviderSwitch from './provider-switch.ts';
import RequiredGate, { HOSTED, REQUIRED } from './required-gate.ts';

type Environment = Record<string, string | undefined>;
const REPOSITORY = 'web2solutions/x-nurse';

/**
 * Commands of the two verification providers (spec 026):
 *   decide      CircleCI decision job; prints the provider that verifies the commit
 *   switch      GitHub Actions, after a failed CircleCI status
 *   gate <sha>  prints the provider that verified the commit, or none; with --hosted, the
 *               same provider must also have refreshed the hosted database (019/FR-009);
 *               --hosted=actions or --hosted=circleci asks that provider alone
 *   proof <sha> prints the commit of dev that was verified with the same files, or none
 *               (026/FR-015)
 */
export default class ProviderCli {
  constructor(
    private readonly env: Environment,
    private readonly fetcher: Fetch = fetch,
    private readonly pause = () => setTimeout<void>(15_000),
  ) {}

  private value(name: string): string {
    const value = this.env[name];
    if (!value) throw new Error(`${name} is required.`);
    return value;
  }

  private static sha(value: string): string {
    if (!/^[a-f0-9]{40}$/u.test(value)) throw new Error('Expected a full commit SHA.');
    return value;
  }

  private github(credential: string): GitHubRepository {
    const api = new JsonApi('https://api.github.com', {
      Authorization: `Bearer ${this.value(credential)}`, 'X-GitHub-Api-Version': '2022-11-28',
    }, this.fetcher);
    return new GitHubRepository(api, REPOSITORY);
  }

  async execute([command, argument = '', option = '']: string[]): Promise<string> {
    if (command === 'gate') {
      const only = (['actions', 'circleci'] as const).find((one) => option === `--hosted=${one}`);
      if (option !== '' && option !== '--hosted' && only === undefined) {
        throw new Error('Expected gate <sha> [--hosted[=actions|circleci]].');
      }
      const gate = new RequiredGate(this.github('GH_TOKEN'));
      const sha = ProviderCli.sha(argument);
      const provider = await gate.verifiedBy(sha, option === '' ? REQUIRED : HOSTED, only);
      if (provider) return provider;
      // The hosted refresh belongs to one commit, so no other commit proves it.
      return option === '' && await gate.provenBy(sha) ? 'actions' : 'none';
    }
    if (command === 'proof') {
      return await new RequiredGate(this.github('GH_TOKEN')).provenBy(ProviderCli.sha(argument)) ?? 'none';
    }
    if (command === 'decide') {
      const owner = this.github('XNU_CI_PROVIDER_TOKEN');
      return new ProviderSwitch(owner, owner)
        .decide(ProviderCli.sha(this.value('XNU_CI_SHA')), { attempts: 16, pause: this.pause });
    }
    if (command === 'switch') {
      const circle = new JsonApi('https://circleci.com/api/v2', {
        'Circle-Token': this.value('CIRCLECI_READ_TOKEN'),
      }, this.fetcher);
      return new ProviderSwitch(this.github('XNU_CI_PROVIDER_TOKEN'), this.github('GH_TOKEN'))
        .leaveCircleCi(
          new CircleCiJobs(circle, `gh/${REPOSITORY}`),
          ProviderCli.sha(this.value('STATUS_SHA')),
          this.value('STATUS_URL'),
          { attempts: 8, pause: this.pause },
        );
    }
    throw new Error('Expected decide, switch, proof <sha> or gate <sha>.');
  }
}

if (import.meta.main) {
  try {
    process.stdout.write(`${await new ProviderCli(process.env).execute(process.argv.slice(2))}\n`);
  } catch (error) {
    process.stderr.write(`ci-provider: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
