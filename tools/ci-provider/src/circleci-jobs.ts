import type JsonApi from './json-api.ts';
import Shape from './shape.ts';

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const target = new RegExp(`^https://app\\.circleci\\.com/workflow/(${uuid})/job/(${uuid})$`, 'u');
/**
 * CircleCI recorded `free-plan-no-credits-available` on 2026-12-16 and
 * `performance-plan-no-credits-available` on 2026-12-24. The plan is part of the reason, so
 * its end decides (026/FR-003).
 */
const NO_CREDITS = /^(?:[a-z]+-)*no-credits-available$/u;

/** Asks CircleCI why a job of a commit status failed. */
export default class CircleCiJobs {
  constructor(private readonly api: JsonApi, private readonly project: string) {}

  async refusedForCredit(statusUrl: string): Promise<boolean> {
    const [, workflow, job] = target.exec(statusUrl) ?? [];
    if (!workflow || !job) throw new Error('The status does not link to a CircleCI job.');
    const jobs = Shape.object(await this.api.get(`/workflow/${workflow}/job`), 'workflow jobs');
    const found = Shape.list(jobs.items, 'items').find((item) => item.id === job);
    if (!found) throw new Error('CircleCI does not list the job of this status.');
    const number = Shape.number(found.job_number, 'job_number');
    const detail = Shape.object(await this.api.get(`/project/${this.project}/job/${number}`), 'job');
    return Shape.list(detail.messages ?? [], 'messages')
      .some(({ reason }) => typeof reason === 'string' && NO_CREDITS.test(reason));
  }
}
