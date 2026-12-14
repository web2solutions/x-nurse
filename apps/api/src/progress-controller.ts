import type { ProgressBook, ProgressResult } from '@x-nurse/application';
import { addPhotoSchema, putWeightSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Weight records and progress photos (012/FR-010..FR-013). The owner manages any member of the
 * group; a linked member manages only their own records, so the gate opens to `member` and the
 * use case scopes (decision 0011).
 */
export default class ProgressController {
  readonly #book: ProgressBook;

  readonly #gate: CustomerGate;

  constructor(book: ProgressBook, gate: CustomerGate) {
    this.#book = book;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#book.list(
        customer,
        request.query.get('memberId') ?? undefined,
      );
      return ProgressController.#answer(result, 200);
    }, 'member');
  }

  save(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = putWeightSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const day = request.params?.day ?? '';
      const saved = await this.#book.save(customer, day, input.data);
      if (saved.status !== 'ok') {
        return ProgressController.#answer(saved);
      }
      const record = await this.#book.record(customer, input.data.memberId, day);
      return ProgressController.#answer(record);
    }, 'member');
  }

  remove(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const memberId = request.query.get('memberId') ?? '';
      if (memberId === '') {
        return fail(400, 'validation_failed', ['memberId']);
      }
      const removed = await this.#book.remove(customer, request.params?.day ?? '', memberId);
      if (removed.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 204, body: undefined };
    }, 'member');
  }

  addPhoto(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = addPhotoSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const day = request.params?.day ?? '';
      const saved = await this.#book.addPhoto(customer, day, input.data);
      if (saved.status !== 'ok') {
        return ProgressController.#answer(saved);
      }
      const record = await this.#book.record(customer, input.data.memberId, day);
      return ProgressController.#answer(record);
    }, 'member');
  }

  removePhoto(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const removed = await this.#book.removePhoto(customer, request.params?.id ?? '');
      if (removed.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 204, body: undefined };
    }, 'member');
  }

  static #answer<T>(result: ProgressResult<T>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: result.value };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    // A file over the application cap is a 413; every other refusal is a conflict (012/NFR-005).
    if (result.code === 'file_too_large') {
      return fail(413, result.code);
    }
    return fail(409, result.code);
  }
}
