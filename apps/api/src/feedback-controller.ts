import type {
  FeedbackDesk, FeedbackEntry, FeedbackResult, OperatorContext, OperatorSignIn,
} from '@x-nurse/application';
import {
  feedbackInputSchema, feedbackNoteInputSchema, feedbackStateInputSchema, feedbackStateSchema,
} from '@x-nurse/contracts';
import type CustomerGate from './customer-gate';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function view(entry: FeedbackEntry) {
  return {
    ...entry,
    sentAt: entry.sentAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    notes: entry.notes.map((note) => ({ ...note, createdAt: note.createdAt.toISOString() })),
  };
}

/**
 * Feedback routes (003/FR-015, AC-015.1). Any signed-in member sends feedback for its own
 * account; support and the super admin list it, change its state, and add notes through the
 * use case, which gates and audits each step.
 */
export default class FeedbackController {
  readonly #desk: FeedbackDesk;

  readonly #operators: OperatorSignIn;

  readonly #customers: CustomerGate;

  constructor(desk: FeedbackDesk, operators: OperatorSignIn, customers: CustomerGate) {
    this.#desk = desk;
    this.#operators = operators;
    this.#customers = customers;
  }

  /** POST /v1/app/feedback */
  send(request: ApiRequest): Promise<ApiResponse> {
    return this.#customers.run(request, async (customer) => {
      const input = feedbackInputSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', [
          ...new Set(input.error.issues.map((issue) => String(issue.path[0] ?? 'body'))),
        ]);
      }
      return FeedbackController.#answer(
        await this.#desk.send(customer.accountId, input.data),
        (value) => ({ id: value.id }),
        201,
      );
    }, 'member');
  }

  /** GET /v1/admin/feedback?state= */
  async list(request: ApiRequest): Promise<ApiResponse> {
    const raw = request.query.get('state');
    const state = raw === null || raw === '' ? null : feedbackStateSchema.safeParse(raw);
    if (state !== null && !state.success) {
      return fail(400, 'validation_failed', ['state']);
    }
    return this.#operator(request, async (operator) => FeedbackController.#answer(
      await this.#desk.list(operator, state === null ? null : state.data),
      (value) => ({ entries: value.entries.map(view) }),
    ));
  }

  /** POST /v1/admin/feedback/:id/state */
  async setState(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    const input = feedbackStateInputSchema.safeParse(request.body);
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', ['state']);
    }
    return this.#operator(request, async (operator) => FeedbackController.#answer(
      await this.#desk.setState(operator, id, input.data.state),
      (value) => view(value.entry),
    ));
  }

  /** POST /v1/admin/feedback/:id/notes */
  async addNote(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    const input = feedbackNoteInputSchema.safeParse(request.body);
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', ['body']);
    }
    return this.#operator(request, async (operator) => FeedbackController.#answer(
      await this.#desk.addNote(operator, id, input.data.body),
      (value) => view(value.entry),
    ));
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

  static #answer<T>(
    result: FeedbackResult<T>,
    body: (value: T) => unknown,
    status = 200,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return { status, body: body(result as unknown as T) };
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      default:
        return fail(400, 'validation_failed', result.fields);
    }
  }
}
