import { NutritionPlan, type PlanResult } from '@x-nurse/application';
import {
  planAdjustmentInputSchema,
  planCopySchema,
  planFillInputSchema,
  planMealInputSchema,
  planOutcomeInputSchema,
  planPortionsInputSchema,
  planRestoreSchema,
  shoppingTickInputSchema,
  mealSlots,
} from '@x-nurse/contracts';
import NutritionDayController from './nutrition-day-controller';
import NutritionGate, { done, fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

type Refused = Exclude<Awaited<ReturnType<NutritionPlan['close']>>, { status: 'ok' }>;

/**
 * The plan of the caller's own account (014/FR-041 to FR-044). It writes no log line: a planned
 * food is as private as an eaten one (FR-048).
 */
export default class NutritionPlanController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async week(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const today = await this.#services.today(memberId);
      const day = request.query.get('day') ?? today;
      if (!NutritionPlan.isDay(day)) {
        return fail(400, 'refused', ['day-invalid']);
      }
      // A target is recorded when a day is opened; planning may come first.
      await this.#services.day.recordTarget(memberId, today);
      return ok(await this.#services.plan.view(memberId, day, today));
    });
  }

  /** The next meal of a day and the dishes that fit it; a day to come has none (029/FR-010). */
  async next(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const today = await this.#services.today(memberId);
      const day = request.query.get('day') ?? today;
      if (!NutritionPlan.isDay(day) || day > today) {
        return fail(422, 'validation_failed', ['day']);
      }
      await this.#services.day.recordTarget(memberId, today);
      return ok(await this.#services.suggestions.next(
        memberId,
        day,
        day === today ? await this.#services.hourNow(memberId) : null,
      ));
    });
  }

  async fill(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planFillInputSchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      await this.#services.day.recordTarget(memberId, today);
      const result = await this.#services.suggestions.fill(memberId, input.localDay, today);
      if (result.status === 'refused') {
        return fail(result.reason === 'nothing-free' ? 409 : 400, 'refused', [result.reason]);
      }
      const { fillId, filled, unfilled } = result;
      return ok({ fillId, filled, unfilled });
    });
  }

  async undoFill(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      const cleared = id === null
        ? null
        : await this.#services.suggestions.undoFill(memberId, id);
      return cleared === null ? fail(404, 'not_found') : ok({ cleared });
    });
  }

  async setMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planMealInputSchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      const result = await this.#services.plan.setMeal(memberId, today, input);
      return result.status === 'ok'
        ? ok({ items: result.items })
        : NutritionPlanController.#refusal(result);
    });
  }

  async copy(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planCopySchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      const result = await this.#services.plan.copy(memberId, today, input.pairs);
      return result.status === 'ok'
        ? ok({ copied: result.copied })
        : NutritionPlanController.#refusal(result);
    });
  }

  /** Gives meals back what they had before a write, all of them or none (029/FR-005). */
  async restore(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planRestoreSchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      const result = await this.#services.plan.restore(memberId, today, input.meals);
      return result.status === 'ok' ? done : NutritionPlanController.#refusal(result);
    });
  }

  async adjust(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planAdjustmentInputSchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      const result = await this.#services.plan.adjust(memberId, today, input);
      return result.status === 'ok'
        ? ok({ portions: result.portions, planned: result.planned })
        : NutritionPlanController.#refusal(result);
    });
  }

  async setPortions(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planPortionsInputSchema, async (memberId, input) => (
      NutritionPlanController.#answer(await this.#services.plan.setPortions(
        memberId,
        await this.#services.today(memberId),
        input,
      ))
    ));
  }

  async close(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, planOutcomeInputSchema, async (memberId, input) => {
      const today = await this.#services.today(memberId);
      const result = await this.#services.plan.close(memberId, today, {
        localDay: input.localDay,
        mealSlot: input.mealSlot,
        eatenAt: input.eatenAt,
        expected: input.expected,
        instead: input.outcome === 'replaced' ? input.items : null,
        ...(input.outcome === 'eaten' && input.scale !== undefined ? { scale: input.scale } : {}),
      });
      return result.status === 'ok' ? done : NutritionPlanController.#refusal(result);
    });
  }

  async reopen(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const localDay = request.params?.day ?? '';
      const mealSlot = mealSlots.find((slot) => slot === request.params?.slot);
      return NutritionPlan.isDay(localDay) && mealSlot !== undefined
        && await this.#services.plan.reopen(memberId, { localDay, mealSlot })
        ? done
        : fail(404, 'not_found');
    });
  }

  async tick(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, shoppingTickInputSchema, async (memberId, input) => (
      NutritionPlanController.#answer(await this.#services.plan.tick(memberId, input))
    ));
  }

  static #answer(result: PlanResult): ApiResponse {
    return result.status === 'ok' ? done : NutritionPlanController.#refusal(result);
  }

  static #refusal(result: Refused): ApiResponse {
    if ('index' in result && result.index !== null) {
      return NutritionDayController.refusal({ ...result, index: result.index });
    }
    return result.status === 'refused'
      ? fail(400, 'refused', [result.reason])
      : fail(404, 'not_found');
  }
}
