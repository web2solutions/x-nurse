import { NutritionDay, ScaledDietDay, ServedDietMenus } from '@x-nurse/application';
import {
  dietChoiceInputSchema, dietDayQuerySchema, dietRecipePageQuerySchema, dietSlugs,
  dietTagsInputSchema,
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
      const dishes = await store.dishesByDiet(memberId);
      const choice = await store.choice(memberId);
      const facts = await store.goalAndPlan(memberId);
      const trainingToday = await store.trainingToday(memberId);
      const suggestion = NutritionDietController.#suggestion(choice, facts);
      const shortcut = trainingToday && choice.dietSlug
        ? NutritionDietController.#shortcut(
          await store.listRecipes(memberId, { diet: choice.dietSlug }),
        )
        : [];
      return ok({
        diets: pages.map(({ slug, name, summary }) => ({
          slug, name, summary, dishes: dishes.get(slug) ?? [],
        })),
        choice: {
          dietSlug: choice.dietSlug,
          fastingWindow: choice.fastingWindow,
          fastingLowDays: choice.fastingLowDays,
          windowStart: choice.windowStart,
        },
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
      const tray = await this.#services.diets.tray(memberId, slug);
      const choice = await this.#services.diets.choice(memberId);
      const weekday = await this.#services.diets.localWeekday(memberId);
      const lowEnergyToday = slug === 'jejum-intermitente'
        && choice.fastingWindow === '5/2'
        && choice.fastingLowDays.length === 2
        && choice.fastingLowDays.includes(weekday);
      const listed = lowEnergyToday
        ? []
        : await new ServedDietMenus(this.#services.diets).of(memberId, slug);
      const menus = listed.map((menu) => ({
        ...menu,
        serveAt: NutritionDietController.#serveAt(
          slug,
          choice.fastingWindow,
          menu.occasion,
          choice.windowStart,
        ),
      }));
      return ok({
        ...page,
        recipes,
        menus,
        lowEnergyToday,
        tray: tray === null ? null : {
          maxCarbohydrate: tray.maxCarbohydrate,
          foods: tray.foods.map(({
            foodId, foodName, category, per100, glycemicIndex, grams, leftOut, leaveOutReason,
          }) => ({
            food: {
              foodId,
              ownFoodId: null,
              name: foodName,
              brand: null,
              category,
              serving: null,
              per100,
              glycemicIndex,
              label: null,
            },
            grams,
            leftOut,
            leaveOutReason,
          })),
        },
      });
    });
  }

  async day(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const slug = request.params?.slug ?? '';
      if (!(dietSlugs as readonly string[]).includes(slug)) {
        return fail(404, 'not_found');
      }
      const page = await this.#services.diets.readPage(memberId, slug);
      if (page === null) {
        return fail(404, 'not_found');
      }
      const query = dietDayQuerySchema.safeParse({
        day: request.query.get('day') ?? undefined,
        kind: request.query.get('kind') ?? undefined,
      });
      if (!query.success) {
        return fail(422, 'invalid', [
          ...new Set(query.error.issues.map((issue) => issue.path.map(String).join('.'))),
        ]);
      }
      const today = await this.#services.today(memberId);
      const localDay = query.data.day ?? today;
      if (!NutritionDay.allows(localDay, today)) {
        return fail(422, 'invalid', ['day']);
      }
      return ok(await new ScaledDietDay(this.#services.diets)
        .of(memberId, slug, localDay, query.data.kind));
    });
  }

  async recipes(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.member(request, async (memberId) => {
      const diet = request.query.get('diet');
      const occasion = request.query.get('occasion');
      if (diet !== null && !(dietSlugs as readonly string[]).includes(diet)) {
        return fail(400, 'validation_failed', ['diet']);
      }
      const filter = { diet, occasion, q: request.query.get('q') };
      const limit = request.query.get('limit');
      if (limit === null) {
        // A screen of an earlier version asks for no page and reads the whole list.
        const recipes = await this.#services.diets.listRecipes(memberId, filter);
        return ok({ recipes, total: recipes.length, next: null });
      }
      const asked = dietRecipePageQuerySchema.safeParse({
        limit, after: request.query.get('after'),
      });
      if (!asked.success) {
        return fail(422, 'validation_failed', [
          ...new Set(asked.error.issues.map((issue) => issue.path.map(String).join('.'))),
        ]);
      }
      const page = await this.#services.diets.pageRecipes(memberId, filter, asked.data);
      return page === null ? fail(422, 'validation_failed', ['after']) : ok(page);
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
      if (copied.kind === 'missing') {
        return fail(404, 'not_found');
      }
      if (copied.kind === 'retired') {
        return fail(409, 'retired_ingredient', [copied.foodName]);
      }
      return ok({ id: copied.id }, 201);
    });
  }

  async saveChoice(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.write(request, dietChoiceInputSchema, async (memberId, input) => {
      await this.#services.diets.saveChoice(memberId, {
        dietSlug: input.dietSlug,
        fastingWindow: input.fastingWindow,
        ...(input.fastingLowDays === undefined ? {} : { fastingLowDays: input.fastingLowDays }),
        ...(input.windowStart === undefined ? {} : { windowStart: input.windowStart }),
      });
      const fasting = input.dietSlug === 'jejum-intermitente';
      const saved = await this.#services.diets.choice(memberId);
      return ok({
        dietSlug: input.dietSlug,
        fastingWindow: fasting ? input.fastingWindow : null,
        fastingLowDays: fasting && input.fastingWindow === '5/2' ? (input.fastingLowDays ?? []) : [],
        windowStart: saved.windowStart,
      });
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

  static #shortcut<Recipe extends { occasion: string }>(recipes: Recipe[]): Recipe[] {
    const pre = recipes.filter((recipe) => recipe.occasion === 'pre-training').slice(0, 2);
    const post = recipes.filter((recipe) => recipe.occasion === 'post-training').slice(0, 2);
    return [...pre, ...post];
  }

  /** Default 16/8 eating window is 12:00–20:00. The spec names the eight hours, not the clock. */
  static #serveAt(
    slug: string,
    window: '16/8' | '5/2' | null,
    occasion: string,
    windowStart: number,
  ): string | null {
    if (slug !== 'jejum-intermitente' || window !== '16/8') {
      return null;
    }
    const clock = NutritionDietController.#windowTimes[occasion];
    if (clock === undefined) {
      return null;
    }
    return NutritionDietController.#shiftClock(clock, windowStart - 12);
  }

  static #shiftClock(clock: string, hours: number): string {
    const parts = clock.split(':');
    const hourText = parts[0];
    const minuteText = parts[1];
    if (hourText === undefined || minuteText === undefined) {
      return clock;
    }
    const hour = Number(hourText) + hours;
    const minute = Number(minuteText);
    const wrapped = ((hour % 24) + 24) % 24;
    return `${String(wrapped).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  static readonly #windowTimes: Record<string, string> = {
    breakfast: '12:00',
    'pre-training': '13:00',
    meal: '15:00',
    snack: '17:00',
    dessert: '18:30',
    'post-training': '19:30',
  };

  static #suggestion(
    choice: {
      dietSlug: string | null;
      suggestionDismissed: boolean;
      suggestionGoal: string | null;
      suggestionHasPlan: boolean | null;
    },
    facts: { goal: string | null; hasPlan: boolean },
  ): { dietSlug: (typeof dietSlugs)[number]; reason: string } | null {
    if (choice.dietSlug !== null || facts.goal === null || suggested[facts.goal] === undefined) {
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
