import { timingSafeEqual } from 'node:crypto';
import type { LabAnswer, LabProposals } from '@x-nurse/application';
import type { PostgresJobRuns } from '@x-nurse/adapters';
import { confirmLabProposalSchema, newLabProposalSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Sealed lab result proposals (001/FR-040, decision 0019 item 19). The gate opens to
 * `member`, the same scoping as the lab results themselves (decision 0011). No operator
 * route exists: an operator reaches health data only through a reveal. No course-of-action
 * text anywhere.
 */
export default class LabProposalsController {
  readonly #proposals: LabProposals;

  readonly #gate: CustomerGate;

  readonly #job: {
    jobSecret: string;
    jobRuns: PostgresJobRuns;
    ids: { next(): string };
    clock: { now(): Date };
  };

  constructor(
    proposals: LabProposals,
    gate: CustomerGate,
    job: {
      jobSecret: string;
      jobRuns: PostgresJobRuns;
      ids: { next(): string };
      clock: { now(): Date };
    },
  ) {
    this.#proposals = proposals;
    this.#gate = gate;
    this.#job = job;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#proposals.list(customer, request.query.get('memberId') ?? undefined);
      if (result.status !== 'ok') {
        return LabProposalsController.#answer(result);
      }
      return {
        status: 200,
        body: { memberId: result.value.memberId, proposals: result.value.proposals },
      };
    }, 'member');
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = newLabProposalSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const proposed = await this.#proposals.propose(customer, input.data);
      return LabProposalsController.#answer(proposed, 201);
    }, 'member');
  }

  confirm(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = confirmLabProposalSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return LabProposalsController.#answer(
        await this.#proposals.confirm(customer, request.params?.id ?? '', input.data),
      );
    }, 'member');
  }

  discard(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const removed = await this.#proposals.discard(customer, request.params?.id ?? '');
      if (removed.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 204, body: undefined };
    }, 'member');
  }

  /** POST /v1/jobs/exam-proposal-expiry — the daily expiry pg_cron calls; the job secret
   * authorizes it, never a member or operator token (001/FR-040, AC-040.3; 002/FR-022). */
  async sweepExpired(request: ApiRequest): Promise<ApiResponse> {
    if (!LabProposalsController.#jobAuthorized(request, this.#job.jobSecret)) {
      return fail(401, 'session_ended');
    }
    const startedAt = this.#job.clock.now();
    const affected = await this.#proposals.sweep();
    await this.#job.jobRuns.record({
      id: this.#job.ids.next(),
      job: 'exam-proposal-expiry',
      startedAt,
      finishedAt: this.#job.clock.now(),
      affected,
      failures: 0,
      status: 'succeeded',
    });
    return { status: 200, body: { affected, failures: 0 } };
  }

  /** The job routes authenticate the shared job secret only, never a user token. */
  static #jobAuthorized(request: ApiRequest, jobSecret: string): boolean {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = Buffer.from(jobSecret);
    const actual = Buffer.from(token);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  static #answer<T>(result: LabAnswer<T>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: result.value };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    if (result.code === 'file_too_large') {
      return fail(413, result.code);
    }
    return fail(409, result.code);
  }
}
