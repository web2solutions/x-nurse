import type { ComparisonPair, ComparisonPairs, OperatorSignIn } from '@x-nurse/application';
import { pairInputSchema } from '@x-nurse/contracts';
import {
  answer, asOperator, fail, uuidPattern,
} from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const view = (pair: ComparisonPair) => ({ ...pair, createdAt: pair.createdAt.toISOString() });

/** Curated comparison pair routes (003/FR-028, AC-028.1; public 005/FR-008). */
export default class PairsController {
  readonly #pairs: ComparisonPairs;

  readonly #operators: OperatorSignIn;

  constructor(pairs: ComparisonPairs, operators: OperatorSignIn) {
    this.#pairs = pairs;
    this.#operators = operators;
  }

  /** GET /v1/admin/comparison-pairs/:category */
  async list(request: ApiRequest): Promise<ApiResponse> {
    const category = request.params?.category ?? '';
    if (!uuidPattern.test(category)) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#pairs.list(operator, category),
      (value) => ({ pairs: value.pairs.map(view) }),
    ));
  }

  /** POST /v1/admin/comparison-pairs/:category — the seventh pair answers 409 pair_limit. */
  async add(request: ApiRequest): Promise<ApiResponse> {
    const category = request.params?.category ?? '';
    const input = pairInputSchema.safeParse(request.body);
    if (!uuidPattern.test(category)) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', ['products']);
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#pairs.add(operator, category, input.data.products),
      (value) => ({ pairs: value.pairs.map(view) }),
      201,
    ));
  }

  /** DELETE /v1/admin/comparison-pairs/:category/:id */
  async remove(request: ApiRequest): Promise<ApiResponse> {
    const category = request.params?.category ?? '';
    const id = request.params?.id ?? '';
    if (!uuidPattern.test(category) || !uuidPattern.test(id)) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#pairs.remove(operator, category, id),
      (value) => ({ pairs: value.pairs.map(view) }),
    ));
  }

  /** GET /v1/public/catalog/categories/:slug/pairs — no session. */
  async visible(request: ApiRequest): Promise<ApiResponse> {
    const pairs = await this.#pairs.visible(request.params?.slug ?? '');
    return { status: 200, body: { pairs: pairs.map(view) } };
  }
}
