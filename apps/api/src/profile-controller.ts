import type { ProfileBook, ProfileResult } from '@x-nurse/application';
import { profileSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

/**
 * The signed-in member's own profile (XNU-98, 001/FR-002, decision 0012). Any member reads and
 * saves their own profile; the member comes from the session, never from the request.
 */
export default class ProfileController {
  readonly #book: ProfileBook;

  readonly #gate: CustomerGate;

  constructor(book: ProfileBook, gate: CustomerGate) {
    this.#book = book;
    this.#gate = gate;
  }

  read(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ProfileController.#answer(
      await this.#book.read(customer),
    ), 'member');
  }

  save(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = profileSchema.safeParse(request.body);
      if (!input.success) {
        return {
          status: 400,
          body: { code: 'validation_failed', fields: CustomerGate.fields(input.error.issues) },
        };
      }
      return ProfileController.#answer(await this.#book.save(customer, input.data));
    }, 'member');
  }

  static #answer(result: ProfileResult): ApiResponse {
    if (result.status === 'ok') {
      return { status: 200, body: result.value };
    }
    if (result.status === 'not_found') {
      return { status: 404, body: { code: 'not_found', fields: [] } };
    }
    return { status: 400, body: { code: 'validation_failed', fields: result.fields } };
  }
}
