import type { LabAnswer, LabBook } from '@x-nurse/application';
import { editLabResultSchema, newLabResultSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Lab results (012/FR-020, FR-021). The gate opens to `member` and the use case scopes the
 * records a linked member may see (decision 0011). No course-of-action text anywhere.
 */
export default class LabsController {
  readonly #book: LabBook;

  readonly #gate: CustomerGate;

  constructor(book: LabBook, gate: CustomerGate) {
    this.#book = book;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const result = await this.#book.list(customer, request.query.get('memberId') ?? undefined);
      if (result.status !== 'ok') {
        return LabsController.#answer(result);
      }
      return {
        status: 200,
        body: { memberId: result.value.memberId, results: result.value.results },
      };
    }, 'member');
  }

  one(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(
      request,
      async (customer) => LabsController.#answer(
        await this.#book.one(customer, request.params?.id ?? ''),
      ),
      'member',
    );
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = newLabResultSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return LabsController.#answer(await this.#book.add(customer, input.data), 201);
    }, 'member');
  }

  edit(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = editLabResultSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      return LabsController.#answer(
        await this.#book.edit(customer, request.params?.id ?? '', input.data),
      );
    }, 'member');
  }

  remove(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const removed = await this.#book.remove(customer, request.params?.id ?? '');
      if (removed.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 204, body: undefined };
    }, 'member');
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
