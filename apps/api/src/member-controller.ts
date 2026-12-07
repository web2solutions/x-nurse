import type {
  DoseSchedule, MemberDirectory, MemberResult, ScheduleResult,
} from '@x-nurse/application';
import { acceptInvitationSchema, assignMemberSchema, memberInputSchema } from '@x-nurse/contracts';
import type { z } from 'zod';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Members, the single-use invitation, and the cycle's member (XNU-56, 001/FR-004, decision 0011).
 * Every route is the owner's except accepting, which any signed-in account may call.
 */
export default class MemberController {
  readonly #directory: MemberDirectory;

  readonly #schedule: DoseSchedule;

  readonly #gate: CustomerGate;

  constructor(directory: MemberDirectory, schedule: DoseSchedule, gate: CustomerGate) {
    this.#directory = directory;
    this.#schedule = schedule;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: { members: await this.#directory.members(customer) },
    }));
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => MemberController.#parsed(
      memberInputSchema,
      request.body,
      async (input) => MemberController.#answer(await this.#directory.add(customer, input), 201),
    ));
  }

  change(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => MemberController.#parsed(
      memberInputSchema,
      request.body,
      async (input) => MemberController.#answer(
        await this.#directory.change(customer, request.params?.id ?? '', input),
      ),
    ));
  }

  invite(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#directory.invite(customer, request.params?.id ?? '');
      return result.status === 'ok'
        ? {
          status: 201,
          body: { token: result.value.token, expiresAt: result.value.expiresAt.toISOString() },
        }
        : MemberController.#answer(result);
    });
  }

  accept(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => MemberController.#parsed(
      acceptInvitationSchema,
      request.body,
      async (input) => {
        const result = await this.#directory.accept(customer.accountId, input.token);
        return result.status === 'ok'
          ? { status: 200, body: { accepted: true } }
          : MemberController.#answer(result);
      },
    ), 'member');
  }

  assign(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => MemberController.#parsed(
      assignMemberSchema,
      request.body,
      async (input) => MemberController.#scheduled(
        await this.#schedule.assign(customer, request.params?.id ?? '', input.memberId),
      ),
    ));
  }

  static async #parsed<S extends z.ZodTypeAny>(
    schema: S,
    body: unknown,
    work: (input: z.infer<S>) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const input = schema.safeParse(body);
    return input.success
      ? work(input.data)
      : fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
  }

  static #answer<T>(result: MemberResult<T>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: result.value };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    if (result.status === 'invalid') {
      return fail(400, 'validation_failed', result.fields);
    }
    return fail(409, result.code);
  }

  static #scheduled<T>(result: ScheduleResult<T>): ApiResponse {
    if (result.status === 'ok') {
      return { status: 200, body: result.value };
    }
    return result.status === 'not_found' ? fail(404, 'not_found') : fail(409, result.code);
  }
}
