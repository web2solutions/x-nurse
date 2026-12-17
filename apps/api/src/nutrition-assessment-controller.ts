import { assessmentInputSchema, type AssessmentView } from '@x-nurse/contracts';
import NutritionGate, { ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

const blank: AssessmentView = {
  history: '', allergies: '', restrictions: '', routine: '', reason: '', updatedOn: null,
};

/** The member's own assessment; only they read it and write it (014/FR-040, FR-048). */
export default class NutritionAssessmentController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async read(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok(
      await this.#services.assessments.read(memberId) ?? blank,
    ));
  }

  async save(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, assessmentInputSchema, async (memberId, input) => {
      const updatedOn = await this.#services.today(memberId);
      await this.#services.assessments.save(memberId, input, updatedOn);
      return ok({ ...input, updatedOn });
    });
  }
}
