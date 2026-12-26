import {
  diaryEntryLoggedLine, NutritionDay, type LoggedEntry, type LogMealResult,
} from '@x-nurse/application';
import {
  avoidedInputSchema,
  diaryCopySchema,
  favoriteInputSchema,
  mealLogSchema,
  mealPhotoNoticeSchema,
  mealPhotoSchema,
  measureInputSchema,
  nutritionGoalsInputSchema,
  ownFoodInputSchema,
  savedMealInputSchema,
  waterInputSchema,
  type DiaryEntryView,
} from '@x-nurse/contracts';
import NutritionGate, { done, fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

export type NutritionDayControllerDeps = {
  services: NutritionServices;
  accountOf: (token: string) => string | null;
  logs: { write(record: Record<string, string>): void };
};

/**
 * The nutrition day, its meals, the water, and the foods a member picks from (014/FR-001 to
 * FR-013, FR-045 to FR-047). Every route acts on the caller's own account. Logs name the action
 * and the record id, never a food, an amount, or a nutrient (008/FR-015).
 */
export default class NutritionDayController {
  readonly #deps: NutritionDayControllerDeps;

  readonly #gate: NutritionGate;

  constructor(deps: NutritionDayControllerDeps) {
    this.#deps = deps;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async day(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const { services } = this.#deps;
      const today = await services.today(memberId);
      const day = request.query.get('day') ?? today;
      if (!NutritionDay.allows(day, today)) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const view = await services.day.view(memberId, day, today);
      return ok({
        ...view,
        entries: view.entries.map(NutritionDayController.entry),
        plan: await services.plan.day(memberId, day),
        checkIn: await services.checkIns.read(memberId, day),
      });
    });
  }

  async logMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, mealLogSchema, async (memberId, input) => {
      const { services, logs } = this.#deps;
      const result = await services.day.log({
        memberId,
        localDay: input.localDay,
        today: await services.today(memberId),
        items: input.items.map((item) => ({
          ...item, mealSlot: input.mealSlot, eatenAt: input.eatenAt,
        })),
      });
      if (result.status === 'day_invalid') {
        return fail(400, 'refused', ['day-invalid']);
      }
      if (result.status !== 'ok') {
        return NutritionDayController.refusal(result);
      }
      result.entries.forEach(({ id }) => logs.write(diaryEntryLoggedLine(id)));
      return ok({
        localDay: input.localDay, entries: result.entries.map(NutritionDayController.entry),
      }, 201);
    });
  }

  async copy(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, diaryCopySchema, async (memberId, input) => {
      const { services } = this.#deps;
      const result = await services.day.copy({
        ...input, memberId, today: await services.today(memberId),
      });
      return result.status === 'ok'
        ? ok({ logged: result.logged, ids: result.ids, skipped: result.skipped }, 201)
        : fail(400, 'refused', [result.reason]);
    });
  }

  async photoAccess(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => this.#photoAccess(memberId));
  }

  async acceptPhoto(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, mealPhotoNoticeSchema, async (memberId, { accepted }) => {
      await this.#deps.services.photos.setAccepted(memberId, accepted);
      return this.#photoAccess(memberId);
    });
  }

  /** Proposes the foods of a photo; the photo lives only in this request (021/FR-014). */
  async proposeMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, mealPhotoSchema, async (memberId, { dataBase64 }) => {
      const { services } = this.#deps;
      const result = await services.photos.propose(
        memberId,
        await services.today(memberId),
        Buffer.from(dataBase64, 'base64'),
      );
      switch (result.status) {
        case 'ok': return ok({ foods: result.foods });
        case 'photo_invalid': return fail(400, 'refused', ['photo-invalid']);
        case 'not_accepted': return fail(409, 'notice_required');
        case 'limit': return fail(429, 'daily_limit');
        default: return fail(503, 'meal_reader_unavailable');
      }
    });
  }

  async #photoAccess(memberId: string): Promise<ApiResponse> {
    const { services } = this.#deps;
    return ok(await services.photos.access(memberId, await services.today(memberId)));
  }

  async shelf(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const { services } = this.#deps;
      const today = await services.today(memberId);
      return ok({
        ...await services.shelf.view(memberId),
        reference: await services.evolution.reference(memberId, today),
      });
    });
  }

  async createOwnFood(request: ApiRequest): Promise<ApiResponse> {
    return this.#saveOwnFood(request, null);
  }

  async updateOwnFood(request: ApiRequest): Promise<ApiResponse> {
    const id = NutritionGate.id(request);
    return id === null ? fail(404, 'not_found') : this.#saveOwnFood(request, id);
  }

  async deleteOwnFood(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.remove(request, (memberId, id) => (
      this.#deps.services.shelf.deleteOwnFood(memberId, id)
    ));
  }

  async setFavorite(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, favoriteInputSchema, async (memberId, input) => {
      const { favorite, ...ref } = input;
      return await this.#deps.services.shelf.setFavorite(memberId, ref, favorite)
        ? done
        : fail(404, 'not_found');
    });
  }

  async setAvoided(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, avoidedInputSchema, async (memberId, input) => {
      const { avoided, ...ref } = input;
      return await this.#deps.services.shelf.setAvoided(memberId, ref, avoided)
        ? done
        : fail(404, 'not_found');
    });
  }

  async addMeasure(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, measureInputSchema, async (memberId, input) => {
      const measure = await this.#deps.services.shelf.addMeasure(memberId, input);
      return measure === null ? fail(404, 'not_found') : ok(measure, 201);
    });
  }

  async deleteMeasure(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.remove(request, (memberId, id) => (
      this.#deps.services.shelf.deleteMeasure(memberId, id)
    ));
  }

  async saveMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#saveMeal(request, null);
  }

  async updateSavedMeal(request: ApiRequest): Promise<ApiResponse> {
    const id = NutritionGate.id(request);
    return id === null ? fail(404, 'not_found') : this.#saveMeal(request, id);
  }

  async deleteSavedMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      const ties = id === null
        ? null
        : await this.#deps.services.shelf.deleteMeal(memberId, id);
      return ties === null ? fail(404, 'not_found') : ok(ties);
    });
  }

  async addWater(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, waterInputSchema, async (memberId, input) => {
      const { services } = this.#deps;
      if (!NutritionDay.allows(input.localDay, await services.today(memberId))) {
        return fail(400, 'refused', ['day-invalid']);
      }
      return ok({
        id: await services.days.add(memberId, input.localDay, input.millilitres),
      }, 201);
    });
  }

  async removeWater(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      const millilitres = id === null
        ? null
        : await this.#deps.services.days.remove(memberId, id);
      return millilitres === null ? fail(404, 'not_found') : ok({ millilitres });
    });
  }

  async setGoals(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, nutritionGoalsInputSchema, async (memberId, input) => {
      const { services } = this.#deps;
      if (input.waterMl !== undefined) {
        await services.days.setGoal(memberId, input.waterMl);
      }
      if (input.weightKg !== undefined) {
        const today = await services.today(memberId);
        await services.days.setWeightGoal(memberId, input.weightKg, today);
      }
      return done;
    });
  }

  static entry({
    id, entry, category, glycemicIndex,
  }: LoggedEntry): DiaryEntryView {
    return {
      id,
      foodId: entry.foodId,
      ownFoodId: entry.ownFoodId,
      foodName: entry.foodName,
      category,
      glycemicIndex,
      grams: entry.grams,
      nutrients: entry.snapshot() as Record<string, number | null>,
      mealSlot: entry.mealSlot,
      eatenAt: entry.eatenAt,
    };
  }

  /** Names the item that stopped the meal, so the screen can point at it (014/FR-002). */
  static refusal(result: Exclude<LogMealResult, { status: 'ok' }>): ApiResponse {
    return result.status === 'not_found'
      ? fail(404, 'not_found', [`items.${result.index}`])
      : fail(400, 'refused', [result.reason, `items.${result.index}`]);
  }

  async #saveMeal(request: ApiRequest, id: string | null): Promise<ApiResponse> {
    return this.#gate.write(request, savedMealInputSchema, async (memberId, input) => {
      const result = await this.#deps.services.shelf.saveMeal(memberId, input, id);
      if (result.status === 'ok') {
        return ok({ id: result.id }, id === null ? 201 : 200);
      }
      return fail(404, 'not_found', result.index === null ? [] : [`items.${result.index}`]);
    });
  }

  async #saveOwnFood(request: ApiRequest, id: string | null): Promise<ApiResponse> {
    return this.#gate.write(request, ownFoodInputSchema, async (memberId, input) => {
      const result = await this.#deps.services.shelf.saveOwnFood(memberId, input, id);
      if (result.status === 'ok') {
        return ok(result.food, id === null ? 201 : 200);
      }
      if (result.status === 'barcode_taken') {
        return fail(409, 'barcode_taken', ['barcode-taken']);
      }
      return result.status === 'not_found'
        ? fail(404, 'not_found')
        : fail(400, 'refused', [result.reason]);
    });
  }
}
