import type { z } from 'zod';
import type { ApiRequest, ApiResponse } from './router';

export const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

export const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

export const done: ApiResponse = { status: 204, body: null };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/**
 * What the member nutrition routes share (014/FR-015): the account comes from the access token
 * only, the body is checked before the work, and an id that is not one is a 404.
 */
export default class NutritionGate {
  readonly #accountOf: (token: string) => string | null;

  constructor(accountOf: (token: string) => string | null) {
    this.#accountOf = accountOf;
  }

  async member(
    request: ApiRequest,
    work: (memberId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const memberId = token ? this.#accountOf(token) : null;
    return memberId ? work(memberId) : fail(401, 'session_ended');
  }

  async write<Schema extends z.ZodType>(
    request: ApiRequest,
    schema: Schema,
    work: (memberId: string, input: z.output<Schema>) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    return this.member(request, async (memberId) => {
      const input = schema.safeParse(request.body);
      return input.success
        ? work(memberId, input.data)
        : fail(400, 'validation_failed', [
          ...new Set(input.error.issues.map((issue) => issue.path.map(String).join('.'))),
        ]);
    });
  }

  async remove(
    request: ApiRequest,
    remove: (memberId: string, id: string) => Promise<boolean>,
  ): Promise<ApiResponse> {
    return this.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      return id !== null && await remove(memberId, id) ? done : fail(404, 'not_found');
    });
  }

  static id(request: ApiRequest): string | null {
    const id = request.params?.id ?? '';
    return uuidPattern.test(id) ? id : null;
  }
}
