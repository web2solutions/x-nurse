import type {
  HealthReveals, OperatorContext, OperatorSignIn, RevealResult,
} from '@x-nurse/application';
import { revealMinutesSchema, revealRequestSchema } from '@x-nurse/contracts';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** Every answer that carries health content is kept out of shared and browser caches. */
const noStore = { 'cache-control': 'no-store' };

/**
 * Health-data reveal routes (003/FR-012, AC-012.1). The use case gates and audits; this
 * controller parses, maps refusals, and serializes. A reveal that is no longer open answers
 * 410 reveal_expired, so the screen masks the content again.
 */
export default class RevealController {
  readonly #reveals: HealthReveals;

  readonly #operators: OperatorSignIn;

  constructor(reveals: HealthReveals, operators: OperatorSignIn) {
    this.#reveals = reveals;
    this.#operators = operators;
  }

  /** GET /v1/admin/accounts/:id/reveals */
  async list(request: ApiRequest): Promise<ApiResponse> {
    const id = RevealController.#id(request);
    if (!id) {
      return fail(404, 'not_found');
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#reveals.list(operator, id);
      if (result.status !== 'ok') {
        return RevealController.#refusal(result);
      }
      return {
        status: 200,
        body: {
          revealMinutes: result.listing.revealMinutes,
          items: result.listing.items.map((item) => ({
            ...item,
            reveal: item.reveal
              ? { id: item.reveal.id, expiresAt: item.reveal.expiresAt.toISOString() }
              : null,
          })),
        },
      };
    });
  }

  /** POST /v1/admin/accounts/:id/reveals — opens one item with a justification. */
  async reveal(request: ApiRequest): Promise<ApiResponse> {
    const id = RevealController.#id(request);
    if (!id) {
      return fail(404, 'not_found');
    }
    const input = revealRequestSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', [
        ...new Set(input.error.issues.map((issue) => String(issue.path[0] ?? 'body'))),
      ]);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#reveals.reveal(operator, { accountId: id, ...input.data });
      if (result.status !== 'revealed') {
        return RevealController.#refusal(result);
      }
      return { status: 201, body: { id: result.id, expiresAt: result.expiresAt.toISOString() } };
    });
  }

  /** GET /v1/admin/reveals/:id — the content while the reveal is open. */
  async read(request: ApiRequest): Promise<ApiResponse> {
    const id = RevealController.#id(request);
    if (!id) {
      return fail(410, 'reveal_expired');
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#reveals.read(operator, id);
      if (result.status === 'expired') {
        return fail(410, 'reveal_expired');
      }
      if (result.status !== 'ok') {
        return RevealController.#refusal(result);
      }
      return { status: 200, headers: noStore, body: { fields: result.fields } };
    });
  }

  /** PUT /v1/admin/settings/reveal-minutes */
  async setMinutes(request: ApiRequest): Promise<ApiResponse> {
    const input = revealMinutesSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['minutes']);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#reveals.setRevealMinutes(operator, input.data.minutes);
      if (result.status !== 'saved') {
        return RevealController.#refusal(result);
      }
      return { status: 200, body: { minutes: result.minutes } };
    });
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`;
    return work({ operatorId: session.id, roles: session.roles, origin: origin.trim() });
  }

  static #refusal(result: RevealResult): ApiResponse {
    switch (result.status) {
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      default:
        return fail(400, 'validation_failed', result.fields);
    }
  }

  static #id(request: ApiRequest): string | null {
    const id = request.params?.id ?? '';
    return uuid.test(id) ? id : null;
  }
}
