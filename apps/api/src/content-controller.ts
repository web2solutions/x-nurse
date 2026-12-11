import type { ContentCategories, OperatorSignIn } from '@x-nurse/application';
import { categoryKindSchema, contentCategoryInputSchema } from '@x-nurse/contracts';
import {
  answer, asOperator, fail, fieldsOf, uuidPattern,
} from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

/**
 * Editorial content routes (003/FR-027 and the content features after it). Each route parses
 * its input, then the use case gates, audits, and decides.
 */
export default class ContentController {
  readonly #categories: ContentCategories;

  readonly #operators: OperatorSignIn;

  constructor(categories: ContentCategories, operators: OperatorSignIn) {
    this.#categories = categories;
    this.#operators = operators;
  }

  /** GET /v1/admin/content/categories/:kind */
  async categories(request: ApiRequest): Promise<ApiResponse> {
    const kind = categoryKindSchema.safeParse(request.params?.kind);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#categories.list(operator, kind.data),
      (value) => ({ categories: value.categories }),
    ));
  }

  /** POST /v1/admin/content/categories/:kind */
  async createCategory(request: ApiRequest): Promise<ApiResponse> {
    const kind = categoryKindSchema.safeParse(request.params?.kind);
    const input = contentCategoryInputSchema.safeParse(request.body);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#categories.create(operator, kind.data, input.data),
      (value) => value.category,
      201,
    ));
  }

  /** PUT /v1/admin/content/categories/:kind/:id */
  async updateCategory(request: ApiRequest): Promise<ApiResponse> {
    const kind = categoryKindSchema.safeParse(request.params?.kind);
    const id = request.params?.id ?? '';
    const input = contentCategoryInputSchema.safeParse(request.body);
    if (!kind.success || !uuidPattern.test(id)) {
      return fail(404, 'not_found');
    }
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#categories.update(operator, kind.data, id, input.data),
      (value) => value.category,
    ));
  }

  /** DELETE /v1/admin/content/categories/:kind/:id — refused while a product uses it. */
  async deleteCategory(request: ApiRequest): Promise<ApiResponse> {
    const kind = categoryKindSchema.safeParse(request.params?.kind);
    const id = request.params?.id ?? '';
    if (!kind.success || !uuidPattern.test(id)) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#categories.remove(operator, kind.data, id),
      () => null,
      204,
    ));
  }
}
