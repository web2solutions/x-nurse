import type { DoseSchedule, ScheduleResult } from '@x-nurse/application';
import { batchSchema, editDoseSchema, newProtocolSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const protocolStates = { pause: 'paused', resume: 'active', complete: 'completed' } as const;

/** Protocol and dose routes (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019). */
export default class ScheduleController {
  readonly #schedule: DoseSchedule;

  readonly #gate: CustomerGate;

  constructor(schedule: DoseSchedule, gate: CustomerGate) {
    this.#schedule = schedule;
    this.#gate = gate;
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
      const input = newProtocolSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return ScheduleController.#answer(
        await this.#schedule.edit(customer, request.params?.id ?? '', input.data),
      );
    });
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
    return this.#gate.run(request, async (customer) => ScheduleController.#answer(
      await this.#schedule[action](customer, request.params?.id ?? ''),
    ), 'member');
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
}
