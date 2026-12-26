import type { CatalogEditor, OperatorSignIn } from '@x-nurse/application';
import type {
  PostgresCollateralStore, PostgresHarmControlStore, PostgresProductFactStore,
} from '@x-nurse/adapters';
import { harmControlContextInputSchema } from '@x-nurse/contracts';
import type { ApiRequest, ApiResponse } from './router';
import { asOperator, fail, fieldsOf } from './operator-call';

/** Stored harm-control contexts. The public list returns only what the operator stored. */
export default class HarmControlController {
  readonly #store: PostgresHarmControlStore;

  readonly #operators: OperatorSignIn;

  readonly #editor: Pick<CatalogEditor, 'canManageHarmControl'>;

  readonly #collaterals: PostgresCollateralStore;

  readonly #facts: PostgresProductFactStore;

  constructor(
    store: PostgresHarmControlStore,
    operators: OperatorSignIn,
    editor: Pick<CatalogEditor, 'canManageHarmControl'>,
    collaterals: PostgresCollateralStore,
    facts: PostgresProductFactStore,
  ) {
    this.#editor = editor;
    this.#facts = facts;
    this.#collaterals = collaterals;
    this.#store = store;
    this.#operators = operators;
  }

  async published(): Promise<ApiResponse> {
    return { status: 200, body: { contexts: await this.#store.published() } };
  }

  /** The collaterals, and what public sources say about them (023/FR-017). */
  async collaterals(): Promise<ApiResponse> {
    return { status: 200, body: await this.#collaterals.published() };
  }

  /** The sourced facts of one published product; an empty list for any other (023/FR-018). */
  async facts(slug: string): Promise<ApiResponse> {
    return { status: 200, body: { facts: await this.#facts.published(slug) } };
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      if (!await this.#editor.canManageHarmControl(operator, 'list')) return fail(403, 'role_denied');
      return { status: 200, body: { contexts: await this.#store.list() } };
    });
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      if (!await this.#editor.canManageHarmControl(operator, 'add')) return fail(403, 'role_denied');
      const input = harmControlContextInputSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', fieldsOf(input.error.issues));
      }
      const stored = await this.#store.add(input.data);
      return { status: 201, body: stored };
    });
  }
}
