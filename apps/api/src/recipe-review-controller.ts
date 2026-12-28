import type {
  OperatorContext, OperatorSignIn, RecipeReview, RecipeReviewOutcome,
} from '@x-nurse/application';
import {
  recipeDecisionInputSchema, recipePreparationCheckInputSchema, recipePreparationInputSchema,
  recipeReviewFilterSchema, recipeUndoInputSchema,
} from '@x-nurse/contracts';
import type { z } from 'zod';
import type { ApiRequest, ApiResponse } from './router';
import {
  asOperator, fail, fieldsOf, uuidPattern,
} from './operator-call';

/** The review of the catalog recipes in the backoffice (037). */
export default class RecipeReviewController {
  readonly #review: RecipeReview;

  readonly #operators: OperatorSignIn;

  constructor(review: RecipeReview, operators: OperatorSignIn) {
    this.#review = review;
    this.#operators = operators;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const filter = recipeReviewFilterSchema.safeParse(Object.fromEntries(request.query));
      return filter.success
        ? RecipeReviewController.#answer(await this.#review.list(operator, filter.data))
        : fail(400, 'validation_failed', fieldsOf(filter.error.issues));
    });
  }

  read(request: ApiRequest): Promise<ApiResponse> {
    return this.#one(request, (operator, id) => this.#review.read(operator, id));
  }

  impact(request: ApiRequest): Promise<ApiResponse> {
    return this.#one(request, (operator, id) => this.#review.impact(operator, id));
  }

  decide(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, recipeDecisionInputSchema, (operator, id, input) => (
      this.#review.decide(operator, id, input)
    ));
  }

  prepare(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, recipePreparationInputSchema, (operator, id, input) => (
      this.#review.prepare(operator, id, input)
    ));
  }

  /** The foods that the steps on the screen do not name; nothing is saved (FR-026). */
  checkPreparation(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, recipePreparationCheckInputSchema, (operator, id, { steps }) => (
      this.#review.unnamed(operator, id, steps)
    ));
  }

  undo(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, recipeUndoInputSchema, (operator, id, { revision }) => (
      this.#review.undo(operator, id, revision)
    ));
  }

  #write<T, Out>(
    request: ApiRequest,
    schema: z.ZodType<T>,
    work: (operator: OperatorContext, id: string, input: T) => Promise<RecipeReviewOutcome<Out>>,
  ): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      const input = schema.safeParse(request.body);
      if (!uuidPattern.test(id)) {
        return fail(404, 'not_found');
      }
      return input.success
        ? RecipeReviewController.#answer(await work(operator, id, input.data))
        : fail(400, 'validation_failed', fieldsOf(input.error.issues));
    });
  }

  #one<Out>(
    request: ApiRequest,
    work: (operator: OperatorContext, id: string) => Promise<RecipeReviewOutcome<Out>>,
  ): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      const id = request.params?.id ?? '';
      return uuidPattern.test(id)
        ? RecipeReviewController.#answer(await work(operator, id))
        : fail(404, 'not_found');
    });
  }

  static #answer<T>(result: RecipeReviewOutcome<T>): ApiResponse {
    switch (result.status) {
      case 'ok':
        return { status: 200, body: result.value };
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      case 'conflict':
        return fail(409, result.code);
      default:
        return fail(422, `recipe_${result.code}`, result.details);
    }
  }
}
