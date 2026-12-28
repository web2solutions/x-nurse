import { dietRecipePageQuerySchema, dietSlugs, homeFoodsInputSchema } from '@x-nurse/contracts';
import NutritionGate, { done, fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

/** The foods at home and what can be cooked with them (029/FR-030). Only the member reads them. */
export default class NutritionKitchenController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async foods(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok(
      await this.#services.home.view(memberId),
    ));
  }

  async saveFoods(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, homeFoodsInputSchema, async (memberId, { foods }) => (
      await this.#services.home.replace(memberId, foods)
        ? done
        : fail(422, 'validation_failed', ['foods'])
    ));
  }

  async dishes(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const diet = request.query.get('diet');
      const asked = dietRecipePageQuerySchema.safeParse({
        limit: request.query.get('limit'), after: request.query.get('after'),
      });
      const wrong = [
        ...(diet === null || (dietSlugs as readonly string[]).includes(diet) ? [] : ['diet']),
        ...(asked.success
          ? [] : new Set(asked.error.issues.map((issue) => issue.path.map(String).join('.')))),
      ];
      if (!asked.success || wrong.length > 0) {
        return fail(422, 'validation_failed', wrong);
      }
      const page = await this.#services.home.kitchen(memberId, diet, asked.data);
      return page === null ? fail(422, 'validation_failed', ['after']) : ok(page);
    });
  }
}
