import { NutritionDay, NutritionEvolution, type EvolutionRange } from '@x-nurse/application';
import { evolutionPresets, timelineNoteInputSchema } from '@x-nurse/contracts';
import NutritionGate, { fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

const defaultDays = 30;

/** Evolução and the marks a member writes on it (014/FR-020 to FR-029). */
export default class NutritionEvolutionController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async view(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const today = await this.#services.today(memberId);
      const range = NutritionEvolutionController.#range(request.query, today);
      if (range === null || !NutritionEvolution.allows(range, today)) {
        return fail(400, 'refused', ['range-invalid']);
      }
      const view = await this.#services.evolution.view(memberId, range, {
        today, compare: request.query.get('compare') === '1',
      });
      return ok({
        ...view,
        checkIns: await this.#services.checkIns.between(memberId, range.from, range.to),
      });
    });
  }

  async addNote(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, timelineNoteInputSchema, async (memberId, input) => {
      if (!NutritionDay.allows(input.localDay, await this.#services.today(memberId))) {
        return fail(400, 'refused', ['day-invalid']);
      }
      const id = await this.#services.evolutionStore.addNote(memberId, input.localDay, input.text);
      return ok({ id }, 201);
    });
  }

  async removeNote(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.remove(request, (memberId, id) => (
      this.#services.evolutionStore.removeNote(memberId, id)
    ));
  }

  /** A chosen range, or one of the presets ending today. */
  static #range(query: URLSearchParams, today: string): EvolutionRange | null {
    const from = query.get('from');
    const to = query.get('to');
    if (from !== null && to !== null) {
      return { from, to };
    }
    const days = Number(query.get('days') ?? defaultDays);
    return (evolutionPresets as readonly number[]).includes(days)
      ? NutritionEvolution.ending(today, days)
      : null;
  }
}
