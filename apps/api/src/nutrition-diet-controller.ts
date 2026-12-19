import {
  dietChoiceInputSchema, dietSlugs, dietTagsInputSchema,
} from '@x-nurse/contracts';
import NutritionGate, { fail, ok } from './nutrition-gate';
import type NutritionServices from './nutrition-services';
import type { ApiRequest, ApiResponse } from './router';

const reasons: Record<string, string> = {
  'lose-fat': 'A meta guardada é perder gordura. Low carb é um padrão que reduz o carboidrato. Não é diagnóstico.',
  maintain: 'A meta guardada é manter. O padrão mediterrâneo organiza vegetais, azeite e peixe. Não é diagnóstico.',
  'gain-muscle': 'A meta guardada é ganhar músculo. IIFYM organiza o dia pelos macros já calculados. Não é diagnóstico.',
};

const suggested: Record<string, (typeof dietSlugs)[number]> = {
  'lose-fat': 'low-carb',
  maintain: 'mediterranea',
  'gain-muscle': 'iifym',
};

/** Diet pages, catalog recipes, and the member's active diet (020). */
export default class NutritionDietController {
  readonly #services: NutritionServices;

  readonly #gate: NutritionGate;

  constructor(deps: {
    services: NutritionServices; accountOf: (token: string) => string | null;
  }) {
    this.#services = deps.services;
    this.#gate = new NutritionGate(deps.accountOf);
  }

  async list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const store = this.#services.diets;
      // PGlite keeps one connection, so these reads stay sequential (016 plan).
      const pages = await store.listPages(memberId);
      const choice = await store.choice(memberId);
      const facts = await store.goalAndPlan(memberId);
      const trainingToday = await store.trainingToday(memberId);
      const suggestion = NutritionDietController.#suggestion(choice, facts);
      const shortcut = trainingToday && choice.dietSlug
        ? (await store.listRecipes(memberId, { diet: choice.dietSlug }))
          .filter((recipe) => recipe.occasion === 'pre-training' || recipe.occasion === 'post-training')
          .slice(0, 4)
        : [];
      return ok({
        diets: pages.map(({ slug, name, summary }) => ({ slug, name, summary })),
        choice: { dietSlug: choice.dietSlug, fastingWindow: choice.fastingWindow },
        suggestion,
        trainingToday,
        shortcut,
      });
    });
  }

  async page(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const slug = request.params?.slug ?? '';
      if (!(dietSlugs as readonly string[]).includes(slug)) {
        return fail(404, 'not_found');
      }
      const page = await this.#services.diets.readPage(memberId, slug);
      if (page === null) {
        return fail(404, 'not_found');
      }
      const recipes = await this.#services.diets.listRecipes(memberId, { diet: slug });
      const menus = await this.#services.diets.menus(memberId, slug);
      return ok({ ...page, recipes, menus });
    });
  }

  async recipes(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const diet = request.query.get('diet');
      const occasion = request.query.get('occasion');
      if (diet !== null && !(dietSlugs as readonly string[]).includes(diet)) {
        return fail(400, 'validation_failed', ['diet']);
      }
      return ok({
        recipes: await this.#services.diets.listRecipes(memberId, {
          diet,
          occasion,
          q: request.query.get('q'),
        }),
      });
    });
  }

  async recipe(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      if (id === null) {
        return fail(404, 'not_found');
      }
      const recipe = await this.#services.diets.readRecipe(memberId, id);
      return recipe === null ? fail(404, 'not_found') : ok(recipe);
    });
  }

  async copy(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const id = NutritionGate.id(request);
      if (id === null) {
        return fail(404, 'not_found');
      }
      const copied = await this.#services.diets.copyRecipe(memberId, id);
      return copied === null ? fail(404, 'not_found') : ok({ id: copied }, 201);
    });
  }

  async saveChoice(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, dietChoiceInputSchema, async (memberId, input) => {
      await this.#services.diets.saveChoice(memberId, input);
      return ok({ dietSlug: input.dietSlug, fastingWindow: input.dietSlug === 'jejum-intermitente' ? input.fastingWindow : null });
    });
  }

  async dismiss(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const facts = await this.#services.diets.goalAndPlan(memberId);
      await this.#services.diets.dismissSuggestion(memberId, facts.goal, facts.hasPlan);
      return ok({ dismissed: true });
    });
  }

  async tags(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => ok({
      meals: await this.#services.diets.tags(memberId),
    }));
  }

  async saveTags(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, dietTagsInputSchema, async (memberId, input) => {
      const id = NutritionGate.id(request);
      if (id === null) {
        return fail(404, 'not_found');
      }
      const saved = await this.#services.diets.setTags(memberId, id, input.diets);
      return saved ? ok({ id, diets: input.diets }) : fail(404, 'not_found');
    });
  }

  static #suggestion(
    choice: {
      suggestionDismissed: boolean;
      suggestionGoal: string | null;
      suggestionHasPlan: boolean | null;
    },
    facts: { goal: string | null; hasPlan: boolean },
  ): { dietSlug: (typeof dietSlugs)[number]; reason: string } | null {
    if (facts.goal === null || suggested[facts.goal] === undefined) {
      return null;
    }
    if (
      choice.suggestionDismissed
      && choice.suggestionGoal === facts.goal
      && choice.suggestionHasPlan === facts.hasPlan
    ) {
      return null;
    }
    const dietSlug = suggested[facts.goal]!;
    const plan = facts.hasPlan
      ? ' Há um plano de treino guardado.'
      : ' Não há plano de treino guardado.';
    return { dietSlug, reason: `${reasons[facts.goal]}${plan}` };
  }
}
