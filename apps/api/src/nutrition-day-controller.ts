import {
  diaryEntryLoggedLine, NutritionDay, type LoggedEntry, type LogMealResult,
} from '@x-nurse/application';
import {
  diaryCopySchema,
  favoriteInputSchema,
  mealLogSchema,
  nutritionGoalsInputSchema,
  ownFoodInputSchema,
  savedMealInputSchema,
  waterInputSchema,
  type DiaryEntryView,
} from '@x-nurse/contracts';
import type { z } from 'zod';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

const done: ApiResponse = { status: 204, body: null };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type NutritionDayControllerDeps = {
  services: NutritionServices;
  accountOf: (token: string) => string | null;
  logs: { write(record: Record<string, string>): void };
};

/**
 * The nutrition day, its meals, the water, and the foods a member picks from (014/FR-001 to
 * FR-013). Every route acts on the caller's own account. Logs name the action and the record
 * id, never a food, an amount, or a nutrient (008/FR-015).
 */
export default class NutritionDayController {
  readonly #deps: NutritionDayControllerDeps;

  constructor(deps: NutritionDayControllerDeps) {
    this.#deps = deps;
  }

  async day(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const { services } = this.#deps;
      const today = await services.today(memberId);
      const day = request.query.get('day') ?? today;
      if (!NutritionDay.allows(day, today)) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const view = await services.day.view(memberId, day, today);
      return ok({ ...view, entries: view.entries.map(NutritionDayController.entry) });
    });
  }

  async logMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, mealLogSchema, async (memberId, input) => {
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
    return this.#write(request, diaryCopySchema, async (memberId, input) => {
      const { services } = this.#deps;
      const result = await services.day.copy({
        ...input, memberId, today: await services.today(memberId),
      });
      return result.status === 'ok'
        ? ok({ logged: result.logged, skipped: result.skipped }, 201)
        : fail(400, 'refused', [result.reason]);
    });
  }

  async shelf(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => (
      ok(await this.#deps.services.shelf.view(memberId))
    ));
  }

  async createOwnFood(request: ApiRequest): Promise<ApiResponse> {
    return this.#saveOwnFood(request, null);
  }

  async updateOwnFood(request: ApiRequest): Promise<ApiResponse> {
    const id = NutritionDayController.#id(request);
    return id === null ? fail(404, 'not_found') : this.#saveOwnFood(request, id);
  }

  async deleteOwnFood(request: ApiRequest): Promise<ApiResponse> {
    return this.#delete(request, (memberId, id) => (
      this.#deps.services.shelf.deleteOwnFood(memberId, id)
    ));
  }

  async setFavorite(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, favoriteInputSchema, async (memberId, { favorite, ...ref }) => (
      await this.#deps.services.shelf.setFavorite(memberId, ref, favorite)
        ? done
        : fail(404, 'not_found')
    ));
  }

  async saveMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, savedMealInputSchema, async (memberId, input) => {
      const result = await this.#deps.services.shelf.saveMeal(memberId, input.name, input.items);
      return result.status === 'ok'
        ? ok({ id: result.id }, 201)
        : fail(404, 'not_found', [`items.${result.index}`]);
    });
  }

  async deleteSavedMeal(request: ApiRequest): Promise<ApiResponse> {
    return this.#delete(request, (memberId, id) => (
      this.#deps.services.shelf.deleteMeal(memberId, id)
    ));
  }

  async addWater(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, waterInputSchema, async (memberId, input) => {
      const { services } = this.#deps;
      if (!NutritionDay.allows(input.localDay, await services.today(memberId))) {
        return fail(400, 'refused', ['day-invalid']);
      }
      await services.days.add(memberId, input.localDay, input.millilitres);
      return done;
    });
  }

  async removeWater(request: ApiRequest): Promise<ApiResponse> {
    return this.#delete(request, (memberId, id) => (
      this.#deps.services.days.remove(memberId, id)
    ));
  }

  async setGoals(request: ApiRequest): Promise<ApiResponse> {
    return this.#write(request, nutritionGoalsInputSchema, async (memberId, input) => {
      await this.#deps.services.days.setGoal(memberId, input.waterMl);
      return done;
    });
  }

  static entry({ id, entry, category }: LoggedEntry): DiaryEntryView {
    return {
      id,
      foodId: entry.foodId,
      ownFoodId: entry.ownFoodId,
      foodName: entry.foodName,
      category,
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

  async #saveOwnFood(request: ApiRequest, id: string | null): Promise<ApiResponse> {
    return this.#write(request, ownFoodInputSchema, async (memberId, input) => {
      const result = await this.#deps.services.shelf.saveOwnFood(memberId, input, id);
      if (result.status === 'ok') {
        return ok(result.food, id === null ? 201 : 200);
      }
      return result.status === 'not_found'
        ? fail(404, 'not_found')
        : fail(400, 'refused', [result.reason]);
    });
  }

  async #delete(
    request: ApiRequest,
    remove: (memberId: string, id: string) => Promise<boolean>,
  ): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const id = NutritionDayController.#id(request);
      return id !== null && await remove(memberId, id) ? done : fail(404, 'not_found');
    });
  }

  async #write<Schema extends z.ZodType>(
    request: ApiRequest,
    schema: Schema,
    work: (memberId: string, input: z.output<Schema>) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const input = schema.safeParse(request.body);
      return input.success
        ? work(memberId, input.data)
        : fail(400, 'validation_failed', [
          ...new Set(input.error.issues.map((issue) => issue.path.map(String).join('.'))),
        ]);
    });
  }

  async #member(
    request: ApiRequest,
    work: (memberId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const memberId = token ? this.#deps.accountOf(token) : null;
    return memberId ? work(memberId) : fail(401, 'session_ended');
  }

  static #id(request: ApiRequest): string | null {
    const id = request.params?.id ?? '';
    return uuidPattern.test(id) ? id : null;
  }
}
