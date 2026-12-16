import { createHash } from 'node:crypto';
import type {
  DeskResult, DoseSchedule, IdempotencyDeps, ProtocolDesk, ScheduleResult,
} from '@x-nurse/application';
import { idempotencyHeader, runOnce } from '@x-nurse/application';
import {
  batchSchema, editDoseSchema, editProtocolDetailSchema, editProtocolSchema, newProtocolSchema,
} from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const protocolStates = { pause: 'paused', resume: 'active', complete: 'completed' } as const;

/** The request fingerprint of decision 0019 item 8: verb, path, and body. */
export function requestHash(request: ApiRequest): string {
  return createHash('sha256')
    .update(`${request.method.toUpperCase()} ${request.path}\n${JSON.stringify(request.body ?? null)}`)
    .digest('hex');
}

/** Protocol and dose routes (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019). */
export default class ScheduleController {
  readonly #schedule: DoseSchedule;

  readonly #desk: ProtocolDesk;

  readonly #gate: CustomerGate;

  readonly #idempotency: IdempotencyDeps | null;

  constructor(
    schedule: DoseSchedule,
    desk: ProtocolDesk,
    gate: CustomerGate,
    idempotency: IdempotencyDeps | null = null,
  ) {
    this.#schedule = schedule;
    this.#desk = desk;
    this.#gate = gate;
    this.#idempotency = idempotency;
  }

  protocols(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: { protocols: await this.#schedule.protocols(customer) },
    }));
  }

  create(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = newProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(await this.#schedule.create(customer, input.data), 201);
    });
  }

  edit(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      // The edit schema adds the adjustment reason of 012/FR-004 to the protocol fields.
      const input = editProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.edit(customer, request.params?.id ?? '', input.data),
      );
    });
  }

  /** The detail fields of 012/FR-001: description, notes, and the planned end. */
  detail(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = editProtocolDetailSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const id = request.params?.id ?? '';
      const saved = await this.#desk.updateDetail(customer, id, {
        description: input.data.description,
        notes: input.data.notes ?? null,
        plannedEnd: input.data.plannedEnd ?? null,
      });
      if (saved.status !== 'ok') {
        return ScheduleController.#deskAnswer(saved);
      }
      const protocol = (await this.#schedule.protocols(customer)).find((row) => row.id === id);
      return protocol ? { status: 200, body: protocol } : fail(404, 'not_found');
    });
  }

  /** The adherence of the last 30 days (012/FR-003). */
  adherence(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#desk.adherence(customer, request.params?.id ?? '');
      if (result.status !== 'ok') {
        return ScheduleController.#deskAnswer(result);
      }
      return { status: 200, body: result.value };
    });
  }

  /** The dose adjustments of the protocol, newest first (012/FR-004). */
  adjustments(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { adjustments: await this.#desk.adjustments(customer, request.params?.id ?? '') },
    }));
  }

  remove(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.remove(customer, request.params?.id ?? ''),
    ));
  }

  reuse(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.reuse(customer, request.params?.id ?? ''),
      201,
    ));
  }

  setState(request: ApiRequest, action: keyof typeof protocolStates): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule.setState(customer, request.params?.id ?? '', protocolStates[action]),
    ));
  }

  today(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: await this.#schedule.today(customer),
    }), 'member');
  }

  editDose(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = editDoseSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.editDose(customer, request.params?.id ?? '', input.data),
      );
    });
  }

  batch(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = batchSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(await this.#schedule.recordBatch(customer, input.data));
    });
  }

  decide(request: ApiRequest, action: 'confirm' | 'reject' | 'undo'): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const run = () => this.#schedule[action](customer, request.params?.id ?? '');
      // The dose confirmation is the mutating customer flow of 002/T-109: with an
      // Idempotency-Key the replay answers the stored response and the same key carrying a
      // different request is a 422 (decision 0019 item 8).
      const key = (request.headers[idempotencyHeader.toLowerCase()] ?? '').trim();
      if (action !== 'confirm' || !this.#idempotency || key.length === 0) {
        return ScheduleController.#answer(await run());
      }
      const outcome = await runOnce(this.#idempotency, {
        groupId: customer.groupId,
        key,
        requestHash: requestHash(request),
        run,
      });
      if (outcome.status === 'conflict') {
        return fail(422, 'idempotency_conflict');
      }
      return ScheduleController.#answer(outcome.value);
    }, 'member');
  }

  static #answer<T>(result: ScheduleResult<T>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: result.value };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.code);
  }

  static #deskAnswer(result: DeskResult<unknown>): ApiResponse {
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(409, result.status === 'refused' ? result.code : 'internal');
  }
}
