import { initialReminders, NutritionDay } from '@x-nurse/application';
import { checkInSchema, remindersSchema } from '@x-nurse/contracts';
import NutritionGate, { done, fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

/** How each day went, and the meal and water reminders (014/FR-060 to FR-062). */
export default class NutritionRoutineController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  /** Emptying every answer removes the record of the day (014/AC-060.3). */
  async saveCheckIn(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, checkInSchema, async (memberId, input) => {
      if (!NutritionDay.allows(input.localDay, await this.#services.today(memberId))) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const { localDay, ...answers } = input;
      const empty = Object.values(answers).every((answer) => answer === null || answer === '');
      await (empty
        ? this.#services.checkIns.remove(memberId, localDay)
        : this.#services.checkIns.save(memberId, input));
      return done;
    });
  }

  async reminders(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok(
      await this.#services.reminders.read(memberId) ?? initialReminders,
    ));
  }

  async saveReminders(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, remindersSchema, async (memberId, input) => {
      await this.#services.reminders.save(memberId, input);
      return ok(input);
    });
  }
}
