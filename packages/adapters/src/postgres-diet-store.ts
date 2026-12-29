import { randomUUID } from 'node:crypto';
import {
  DietCatalogRules, mineralKeys, vitaminKeys, type DietLimits,
} from '@x-nurse/domain';
import type { CatalogDishRecord } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { accountTimeZone, withAccount } from './group-access';

export const dietSlugs = [
  'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo',
  'vegana', 'iifym', 'detox', 'dash', 'atkins',
] as const;

export const dietOccasions = [
  'breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training',
] as const;

export type DietPage = {
  slug: string;
  name: string;
  summary: string;
  body: string;
  /** One statement for each paragraph of the body, in the same order (029/FR-046). */
  quiz: { statement: string; holds: boolean }[];
};

/** Foods to compose a meal of a diet, some of which it leaves out (029/FR-047). */
export type DietTray = {
  /** The most carbohydrate of one portion, in grams. Null when the diet has no such limit. */
  maxCarbohydrate: number | null;
  foods: {
    foodId: string;
    foodName: string;
    category: string | null;
    glycemicIndex: number | null;
    per100: Record<string, number>;
    /** The usual amount in one portion of the catalog dishes. */
    grams: number;
    leftOut: boolean;
    leaveOutReason: 'category' | 'food' | 'unclassified' | null;
  }[];
};

export type RecipeSummary = {
  id: string;
  slug: string;
  name: string;
  occasion: string;
  yieldPortions: number;
  diets: string[];
  calories: number | null;
  protein: number | null;
  carbohydrate: number | null;
  fat: number | null;
  phase: number | null;
  /** The foods of one portion. No category: the food left the catalog. */
  plate: {
    foodName: string;
    category: string | null;
    grams: number;
    glycemicIndex: number | null;
    /** Without the fiber. Null when the carbohydrate is unknown (029/FR-009). */
    carbohydrate: number | null;
    digestibleCarbohydrate: number | null;
  }[];
  /** Fiber, vitamins, and minerals of one portion, and how many foods have the value. */
  nutrients: Record<string, { amount: number; known: number }>;
};

type RecipeFilter = { diet?: string | null; occasion?: string | null; q?: string | null };

type RecipeRow = {
  id: string; slug: string; name: string; occasion: string; yield_portions: string;
  phase: number | null;
};

export type RecipePage = { recipes: RecipeSummary[]; total: number; next: string | null };

/** The catalog recipes a filter keeps. A retired one is read by its id alone (029/T-021). */
const kept = `catalog_recipes r
         WHERE r.retired = false
         AND (:diet::text IS NULL OR EXISTS (
           SELECT 1 FROM catalog_recipe_diets d
           WHERE d.recipe_id = r.id AND d.diet_slug = :diet
         ))
         AND (:occasion::text IS NULL OR r.occasion = :occasion)
         AND (:q::text IS NULL OR r.name ILIKE '%' || :q || '%')`;

/** A step of a recipe. `minutes` is null when the step has no wait (029/FR-032). */
export type RecipeStep = { text: string; minutes: number | null };

export type RecipeDetail = RecipeSummary & {
  steps: RecipeStep[];
  items: { foodId: string; foodName: string; grams: number; retired: boolean }[];
};

export type DietChoice = {
  dietSlug: string | null;
  fastingWindow: '16/8' | '5/2' | null;
  fastingLowDays: number[];
  windowStart: number;
  suggestionDismissed: boolean;
  suggestionGoal: string | null;
  suggestionHasPlan: boolean | null;
};

export type CopyResult =
  | { kind: 'missing' }
  | { kind: 'retired'; foodName: string }
  | { kind: 'copied'; id: string };

type NutrientRow = {
  recipe_id: string;
  food_name: string;
  category: string | null;
  grams: string;
  glycemic_index: string | number | null;
  /** The known values in 100 g, as JSON text. */
  per100: string;
};

type DishItem = {
  recipeId: string;
  foodName: string;
  category: string | null;
  grams: number;
  glycemicIndex: number | null;
  per100: Record<string, number>;
};

const trackedMinerals: readonly string[] = ['calcium', 'phosphorus', 'potassium', 'sodium'];

const blankChoice: DietChoice = {
  dietSlug: null,
  fastingWindow: null,
  fastingLowDays: [],
  windowStart: 12,
  suggestionDismissed: false,
  suggestionGoal: null,
  suggestionHasPlan: null,
};

/** Catalog diets and the member's own choice (020). */
export default class PostgresDietStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** What each diet is, in one published sentence, for the public site (023/FR-002). */
  async listPublic(): Promise<Pick<DietPage, 'slug' | 'name' | 'summary'>[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [rows] = await this.#sequelize.query(
        'SELECT slug, name, summary FROM diet_pages ORDER BY sort',
        { transaction },
      );
      return rows as Pick<DietPage, 'slug' | 'name' | 'summary'>[];
    });
  }

  async listPages(memberId: string): Promise<DietPage[]> {
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        'SELECT slug, name, summary, body, quiz::text AS quiz FROM diet_pages ORDER BY sort',
        { transaction },
      );
      return (rows as (Omit<DietPage, 'quiz'> & { quiz: string })[]).map((row) => ({
        ...row, quiz: JSON.parse(row.quiz) as DietPage['quiz'],
      }));
    });
  }

  /** The first breakfast, meal, and snack of each diet, so a list can show what it eats. */
  async dishesByDiet(memberId: string): Promise<Map<string, RecipeSummary[]>> {
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT DISTINCT ON (d.diet_slug, r.occasion)
                d.diet_slug, r.id, r.slug, r.name, r.occasion, r.yield_portions, r.phase
         FROM catalog_recipe_diets d
         JOIN catalog_recipes r ON r.id = d.recipe_id
         WHERE r.retired = false AND r.occasion IN ('breakfast', 'meal', 'snack')
         ORDER BY d.diet_slug, r.occasion, r.name, r.id`,
        { transaction },
      );
      const picked = rows as (RecipeRow & { diet_slug: string })[];
      const recipes = await this.#summaries(transaction, picked);
      const dishes = new Map<string, RecipeSummary[]>();
      picked.forEach((row, index) => {
        dishes.set(row.diet_slug, [...dishes.get(row.diet_slug) ?? [], recipes[index]!]);
      });
      return dishes;
    });
  }

  async readPage(memberId: string, slug: string): Promise<DietPage | null> {
    const pages = await this.listPages(memberId);
    return pages.find((page) => page.slug === slug) ?? null;
  }

  /** The foods of the catalog meals, for one diet. Null while the diet has no stored limits. */
  async tray(memberId: string, slug: string): Promise<DietTray | null> {
    return this.#account(memberId, async (transaction) => {
      const [[page]] = await this.#sequelize.query(
        'SELECT limits::text AS limits FROM diet_pages WHERE slug = :slug',
        { replacements: { slug }, transaction },
      ) as unknown as [{ limits: string | null }[]];
      if (page === undefined || page.limits === null) {
        return null;
      }
      const limits = JSON.parse(page.limits) as Omit<DietLimits, 'slug'>;
      const [rows] = await this.#sequelize.query(
        `SELECT f.id, f.name_pt AS food_name, f.category, f.glycemic_index,
                percentile_disc(0.5) WITHIN GROUP (ORDER BY i.grams / r.yield_portions) AS grams,
                (SELECT COALESCE(jsonb_object_agg(n.nutrient, n.working)
                   FILTER (WHERE n.working IS NOT NULL), '{}')::text
                 FROM food_nutrients n WHERE n.food_id = f.id) AS per100
         FROM catalog_recipe_items i
         JOIN catalog_recipes r ON r.id = i.recipe_id
         JOIN foods f ON f.id = i.food_id
         WHERE r.retired = false AND r.occasion = 'meal' AND f.retired = false
           AND f.name_pt IS NOT NULL
         GROUP BY f.id, f.name_pt, f.category, f.glycemic_index
         ORDER BY f.name_pt, f.id`,
        { transaction },
      );
      return {
        maxCarbohydrate: limits.maxCarbohydrate,
        foods: (rows as (Omit<NutrientRow, 'recipe_id'> & { id: string })[]).map((row) => ({
          foodId: row.id,
          foodName: row.food_name,
          category: row.category,
          glycemicIndex: row.glycemic_index === null ? null : Number(row.glycemic_index),
          per100: JSON.parse(row.per100) as Record<string, number>,
          grams: Math.max(5, Math.round(Number(row.grams) / 5) * 5),
          leftOut: DietCatalogRules.leavesOut(
            limits,
            { foodName: row.food_name, category: row.category },
          ),
          leaveOutReason: PostgresDietStore.#leaveOutReason(
            { slug, ...limits },
            { foodName: row.food_name, category: row.category },
          ),
        })),
      };
    });
  }

  async listRecipes(memberId: string, filter: RecipeFilter): Promise<RecipeSummary[]> {
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT r.id, r.slug, r.name, r.occasion, r.yield_portions, r.phase
         FROM ${kept}
         ORDER BY r.name, r.id`,
        { transaction, replacements: PostgresDietStore.#replacements(filter) },
      );
      return this.#summaries(transaction, rows as RecipeRow[]);
    });
  }

  /**
   * One page of the recipes a filter keeps, in the order of `listRecipes` (029/FR-031). Null
   * when `after` names no recipe, so a stale cursor is never read as the end of the list.
   */
  async pageRecipes(
    memberId: string,
    filter: RecipeFilter,
    page: { readonly limit: number; readonly after?: string | null },
  ): Promise<RecipePage | null> {
    const after = page.after ?? null;
    return this.#account(memberId, async (transaction) => {
      const replacements = {
        ...PostgresDietStore.#replacements(filter), after, limit: page.limit + 1,
      };
      const [facts] = await this.#sequelize.query(
        `SELECT (SELECT count(*)::int FROM ${kept}) AS total,
                (:after::uuid IS NULL OR EXISTS (
                  SELECT 1 FROM catalog_recipes c WHERE c.id = :after::uuid
                )) AS known`,
        { transaction, replacements },
      );
      const { total, known } = facts[0] as { total: number; known: boolean };
      if (!known) {
        return null;
      }
      const [rows] = await this.#sequelize.query(
        `SELECT r.id, r.slug, r.name, r.occasion, r.yield_portions, r.phase
         FROM ${kept}
         AND (:after::uuid IS NULL OR (r.name, r.id) > (
           SELECT c.name, c.id FROM catalog_recipes c WHERE c.id = :after::uuid
         ))
         ORDER BY r.name, r.id
         LIMIT :limit`,
        { transaction, replacements },
      );
      const recipes = await this.#summaries(
        transaction,
        (rows as RecipeRow[]).slice(0, page.limit),
      );
      return {
        recipes, total, next: rows.length > page.limit ? recipes.at(-1)!.id : null,
      };
    });
  }

  /** Every published recipe with its foods, for the choice of a dish (029/FR-010). */
  async catalogDishes(memberId: string): Promise<CatalogDishRecord[]> {
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT r.id, r.name, r.occasion, r.yield_portions, r.steps::text AS steps,
                (SELECT COALESCE(jsonb_agg(d.diet_slug ORDER BY d.diet_slug), '[]')::text
                 FROM catalog_recipe_diets d WHERE d.recipe_id = r.id) AS diets,
                (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'foodId', i.food_id, 'foodName', i.food_name, 'grams', i.grams
                 ) ORDER BY i.position), '[]')::text
                 FROM catalog_recipe_items i WHERE i.recipe_id = r.id) AS items
         FROM catalog_recipes r WHERE r.retired = false ORDER BY r.name, r.id`,
        { transaction },
      );
      return (rows as {
        id: string; name: string; occasion: string; yield_portions: string; steps: string;
        diets: string; items: string;
      }[]).map((row) => {
        const waits = PostgresDietStore.#steps(row.steps).flatMap(({ minutes }) => minutes ?? []);
        return {
          id: row.id,
          name: row.name,
          occasion: row.occasion,
          yieldPortions: Number(row.yield_portions),
          diets: JSON.parse(row.diets) as string[],
          minutes: waits.length === 0 ? null : waits.reduce((sum, one) => sum + one, 0),
          items: (JSON.parse(row.items) as {
            foodId: string; foodName: string; grams: number;
          }[]).map((item) => ({ ...item, grams: Number(item.grams), ownFoodId: null })),
        };
      });
    });
  }

  async readRecipe(memberId: string, id: string): Promise<RecipeDetail | null> {
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT id, slug, name, occasion, yield_portions, steps::text AS steps, phase
         FROM catalog_recipes WHERE id = :id`,
        { replacements: { id }, transaction },
      );
      const row = rows[0] as {
        id: string; slug: string; name: string; occasion: string; yield_portions: string;
        steps: string; phase: number | null;
      } | undefined;
      if (row === undefined) {
        return null;
      }
      const [items] = await this.#sequelize.query(
        `SELECT i.food_id, i.food_name, i.grams,
                COALESCE(s.retired, true) AS retired
         FROM catalog_recipe_items i
         LEFT JOIN LATERAL catalog_food_status(i.food_id) s ON true
         WHERE i.recipe_id = :id
         ORDER BY i.position`,
        { replacements: { id }, transaction },
      );
      const [built] = await this.#summaries(transaction, [row]);
      if (built === undefined) {
        return null;
      }
      const steps = PostgresDietStore.#steps(row.steps);
      return {
        ...built,
        steps,
        items: (items as {
          food_id: string; food_name: string; grams: string; retired: boolean;
        }[]).map((item) => ({
          foodId: item.food_id,
          foodName: item.food_name,
          grams: Number(item.grams),
          retired: item.retired,
        })),
      };
    });
  }

  async menus(memberId: string, diet: string): Promise<{
    dayKind: string; occasion: string; recipe: RecipeSummary;
  }[]> {
    const recipes = await this.listRecipes(memberId, { diet });
    const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT day_kind, occasion, recipe_id FROM diet_menus
         WHERE diet_slug = :diet
         ORDER BY day_kind, occasion`,
        { replacements: { diet }, transaction },
      );
      const menus = rows as { day_kind: string; occasion: string; recipe_id: string }[];
      // A day that lost a dish is in review until it is complete again (037/FR-011).
      const incomplete = new Set(
        menus.filter((row) => !byId.has(row.recipe_id)).map((row) => row.day_kind),
      );
      return menus.flatMap((row) => {
        const recipe = byId.get(row.recipe_id);
        return recipe === undefined || incomplete.has(row.day_kind) ? [] : [{
          dayKind: row.day_kind, occasion: row.occasion, recipe,
        }];
      });
    });
  }

  async choice(memberId: string): Promise<DietChoice> {
    const [row] = await this.#query<{
      diet_slug: string | null;
      fasting_window: '16/8' | '5/2' | null;
      fasting_low_days: number[] | string | null;
      window_start: number | string | null;
      suggestion_dismissed: boolean;
      suggestion_goal: string | null;
      suggestion_has_plan: boolean | null;
    }>(
      memberId,
      `SELECT diet_slug, fasting_window, fasting_low_days, window_start, suggestion_dismissed,
              suggestion_goal, suggestion_has_plan
       FROM member_diet_choices WHERE account_id = :memberId`,
    );
    return row === undefined ? blankChoice : {
      dietSlug: row.diet_slug,
      fastingWindow: row.fasting_window,
      fastingLowDays: PostgresDietStore.#days(row.fasting_low_days),
      windowStart: Number(row.window_start ?? 12),
      suggestionDismissed: row.suggestion_dismissed,
      suggestionGoal: row.suggestion_goal,
      suggestionHasPlan: row.suggestion_has_plan,
    };
  }

  async saveChoice(
    memberId: string,
    choice: {
      dietSlug: string | null;
      fastingWindow: '16/8' | '5/2' | null;
      fastingLowDays?: number[] | undefined;
      windowStart?: number | undefined;
    },
  ): Promise<void> {
    const current = await this.choice(memberId);
    const fasting = choice.dietSlug === 'jejum-intermitente';
    const window = fasting ? choice.fastingWindow : null;
    const lowDays = window === '5/2'
      ? PostgresDietStore.#uniqueDays(choice.fastingLowDays ?? current.fastingLowDays)
      : [];
    const windowStart = choice.windowStart ?? current.windowStart;
    await this.#query(
      memberId,
      `INSERT INTO member_diet_choices (
         account_id, diet_slug, fasting_window, fasting_low_days, window_start,
         suggestion_dismissed, suggestion_goal, suggestion_has_plan
       ) VALUES (
         :memberId, :dietSlug, :fastingWindow, CAST(:fastingLowDays AS smallint[]), :windowStart,
         :dismissed, :goal, :hasPlan
       )
       ON CONFLICT (account_id) DO UPDATE SET
         diet_slug = EXCLUDED.diet_slug,
         fasting_window = EXCLUDED.fasting_window,
         fasting_low_days = EXCLUDED.fasting_low_days,
         window_start = EXCLUDED.window_start`,
      {
        dietSlug: choice.dietSlug,
        fastingWindow: window,
        fastingLowDays: `{${lowDays.join(',')}}`,
        windowStart,
        dismissed: current.suggestionDismissed,
        goal: current.suggestionGoal,
        hasPlan: current.suggestionHasPlan,
      },
    );
  }

  async dismissSuggestion(memberId: string, goal: string | null, hasPlan: boolean): Promise<void> {
    const current = await this.choice(memberId);
    await this.#query(
      memberId,
      `INSERT INTO member_diet_choices (
         account_id, diet_slug, fasting_window, suggestion_dismissed, suggestion_goal, suggestion_has_plan
       ) VALUES (
         :memberId, :dietSlug, :fastingWindow, true, :goal, :hasPlan
       )
       ON CONFLICT (account_id) DO UPDATE SET
         suggestion_dismissed = true,
         suggestion_goal = EXCLUDED.suggestion_goal,
         suggestion_has_plan = EXCLUDED.suggestion_has_plan`,
      {
        dietSlug: current.dietSlug,
        fastingWindow: current.fastingWindow,
        goal,
        hasPlan,
      },
    );
  }

  async goalAndPlan(memberId: string): Promise<{ goal: string | null; hasPlan: boolean }> {
    return this.#account(memberId, async (transaction) => {
      const [goals] = await this.#sequelize.query(
        'SELECT goal FROM nutrition_settings WHERE account_id = :memberId',
        { replacements: { memberId }, transaction },
      );
      const [plans] = await this.#sequelize.query(
        `SELECT count(*)::text AS n FROM routines
         WHERE account_id = :memberId AND archived_at IS NULL`,
        { replacements: { memberId }, transaction },
      );
      return {
        goal: (goals[0] as { goal: string } | undefined)?.goal ?? null,
        hasPlan: Number((plans[0] as { n: string } | undefined)?.n ?? 0) > 0,
      };
    });
  }

  async trainingToday(memberId: string): Promise<boolean> {
    const timeZone = await accountTimeZone(this.#sequelize, memberId);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' })
      .format(new Date());
    const iso = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(weekday) + 1;
    return this.#account(memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT r.weekdays, r.days_per_week AS days
         FROM routine_activations a
         JOIN routines r ON r.id = a.routine_id
         WHERE a.account_id = :memberId AND a.ended_at IS NULL AND r.archived_at IS NULL`,
        { replacements: { memberId }, transaction },
      );
      const row = rows[0] as {
        weekdays: number[] | string | null; days: number | null;
      } | undefined;
      if (row === undefined) {
        return false;
      }
      let days: number[] = [];
      if (Array.isArray(row.weekdays)) {
        days = row.weekdays.map(Number);
      } else if (typeof row.weekdays === 'string') {
        days = row.weekdays.replace(/[{}]/gu, '').split(',').filter(Boolean).map(Number);
      }
      if (days.length > 0) {
        return days.includes(iso);
      }
      return (row.days ?? 0) > 0 && iso <= (row.days ?? 0);
    });
  }

  async limitsOf(memberId: string, slug: string): Promise<DietLimits | null> {
    return this.#account(memberId, async (transaction) => {
      const [[page]] = await this.#sequelize.query(
        'SELECT limits::text AS limits FROM diet_pages WHERE slug = :slug',
        { replacements: { slug }, transaction },
      ) as unknown as [{ limits: string | null }[]];
      if (page === undefined || page.limits === null) {
        return null;
      }
      return { slug, ...(JSON.parse(page.limits) as Omit<DietLimits, 'slug'>) };
    });
  }

  async diaryFoods(
    memberId: string,
    localDay: string,
  ): Promise<{ name: string; category: string | null }[]> {
    return this.#query<{ name: string; category: string | null }>(
      memberId,
      `SELECT COALESCE(e.food_name, f.name_pt, 'Alimento') AS name, f.category
       FROM diary_entries e
       LEFT JOIN foods f ON f.id = e.food_id
       WHERE e.account_id = :memberId AND e.local_day = :localDay
       ORDER BY e.created_at, e.id`,
      { localDay },
    );
  }

  async targetOf(
    memberId: string,
    localDay: string,
  ): Promise<{
      calories: number; protein: number; carbohydrate: number; fat: number;
    } | null> {
    const [row] = await this.#query<{
      calories: string | number;
      protein_grams: string | number;
      carbohydrate_grams: string | number;
      fat_grams: string | number;
    }>(
      memberId,
      `SELECT calories, protein_grams, carbohydrate_grams, fat_grams
       FROM recorded_targets
       WHERE account_id = :memberId AND effective_day <= :localDay
       ORDER BY effective_day DESC LIMIT 1`,
      { localDay },
    );
    return row === undefined ? null : {
      calories: Number(row.calories),
      protein: Number(row.protein_grams),
      carbohydrate: Number(row.carbohydrate_grams),
      fat: Number(row.fat_grams),
    };
  }

  async localWeekday(memberId: string): Promise<number> {
    const zone = await accountTimeZone(this.#sequelize, memberId);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' })
      .format(new Date());
    const iso = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(weekday) + 1;
    return iso === 0 ? 1 : iso;
  }

  async copyRecipe(memberId: string, recipeId: string): Promise<CopyResult> {
    const recipe = await this.readRecipe(memberId, recipeId);
    if (recipe === null) {
      return { kind: 'missing' };
    }
    const mealId = randomUUID();
    let retiredName: string | null = null;
    await this.#account(memberId, async (transaction) => {
      const foodIds = recipe.items.map((item) => item.foodId);
      if (foodIds.length > 0) {
        const [locked] = await this.#sequelize.query(
          'SELECT id, name_pt, retired FROM lock_catalog_foods(ARRAY[:foodIds]::uuid[])',
          { replacements: { foodIds }, transaction },
        );
        const rows = locked as { id: string; name_pt: string; retired: boolean }[];
        const retired = rows.find((row) => row.retired === true);
        const missing = recipe.items.find((item) => !rows.some((row) => row.id === item.foodId));
        if (retired !== undefined || missing !== undefined) {
          const blockedId = retired?.id ?? missing?.foodId;
          retiredName = recipe.items.find((item) => item.foodId === blockedId)?.foodName
            ?? missing?.foodName
            ?? recipe.items[0]?.foodName
            ?? '';
          return;
        }
      }
      await this.#sequelize.query(
        `INSERT INTO saved_meals (id, account_id, name, yield_portions)
         VALUES (:id, :memberId, :name, :yieldPortions)`,
        {
          transaction,
          replacements: {
            id: mealId,
            memberId,
            name: recipe.name.slice(0, 80),
            yieldPortions: recipe.yieldPortions,
          },
        },
      );
      await recipe.items.reduce(async (previous, item, index) => {
        await previous;
        await this.#sequelize.query(
          `INSERT INTO saved_meal_items
             (saved_meal_id, position, account_id, food_id, own_food_id, food_name, grams)
           VALUES (:mealId, :position, :memberId, :foodId, NULL, :foodName, :grams)`,
          {
            transaction,
            replacements: {
              mealId,
              memberId,
              position: index,
              foodId: item.foodId,
              foodName: item.foodName,
              grams: item.grams,
            },
          },
        );
      }, Promise.resolve());
      await recipe.diets.reduce(async (previous, diet) => {
        await previous;
        await this.#sequelize.query(
          `INSERT INTO saved_meal_diets (saved_meal_id, account_id, diet_slug)
           VALUES (:mealId, :memberId, :diet)`,
          { transaction, replacements: { mealId, memberId, diet } },
        );
      }, Promise.resolve());
    });
    if (retiredName !== null) {
      return { kind: 'retired', foodName: retiredName };
    }
    return { kind: 'copied', id: mealId };
  }

  async tags(memberId: string): Promise<{ id: string; diets: string[] }[]> {
    const rows = await this.#query<{ saved_meal_id: string; diet_slug: string }>(
      memberId,
      `SELECT saved_meal_id, diet_slug FROM saved_meal_diets
       WHERE account_id = :memberId ORDER BY saved_meal_id, diet_slug`,
    );
    const grouped = new Map<string, string[]>();
    rows.forEach((row) => {
      grouped.set(row.saved_meal_id, [...(grouped.get(row.saved_meal_id) ?? []), row.diet_slug]);
    });
    return [...grouped.entries()].map(([id, diets]) => ({ id, diets }));
  }

  async setTags(memberId: string, mealId: string, diets: string[]): Promise<boolean> {
    const owned = await this.#query<{ id: string }>(
      memberId,
      'SELECT id FROM saved_meals WHERE id = :mealId AND account_id = :memberId',
      { mealId },
    );
    if (owned[0] === undefined) {
      return false;
    }
    await this.#query(
      memberId,
      'DELETE FROM saved_meal_diets WHERE saved_meal_id = :mealId AND account_id = :memberId',
      { mealId },
    );
    await diets.reduce(async (previous, diet) => {
      await previous;
      await this.#query(
        memberId,
        `INSERT INTO saved_meal_diets (saved_meal_id, account_id, diet_slug)
         VALUES (:mealId, :memberId, :diet)`,
        { mealId, diet },
      );
    }, Promise.resolve());
    return true;
  }

  async purge(memberId: string): Promise<void> {
    await this.#query(memberId, 'DELETE FROM saved_meal_diets WHERE account_id = :memberId');
    await this.#query(memberId, 'DELETE FROM member_diet_choices WHERE account_id = :memberId');
  }

  static #days(value: number[] | string | null): number[] {
    if (Array.isArray(value)) {
      return PostgresDietStore.#uniqueDays(value.map(Number));
    }
    if (typeof value !== 'string') {
      return [];
    }
    return PostgresDietStore.#uniqueDays(
      value.replace(/[{}]/gu, '').split(',').filter(Boolean).map(Number),
    );
  }

  static #uniqueDays(days: number[]): number[] {
    const unique = [...new Set(days.filter((day) => day >= 1 && day <= 7))];
    return unique.sort((left, right) => left - right).slice(0, 2);
  }

  static #replacements(filter: RecipeFilter): Record<string, string | null> {
    const q = filter.q?.trim() ?? '';
    return { diet: filter.diet ?? null, occasion: filter.occasion ?? null, q: q === '' ? null : q };
  }

  /** The column is read as text, because drivers differ on a jsonb list. */
  static #steps(column: string): RecipeStep[] {
    const value = JSON.parse(column) as unknown;
    return Array.isArray(value) ? value.map(PostgresDietStore.#step) : [];
  }

  /** The first catalog wrote each step as text. */
  static #step(value: unknown): RecipeStep {
    if (typeof value !== 'object' || value === null) {
      return { text: String(value), minutes: null };
    }
    const { text, minutes } = value as { text?: unknown; minutes?: unknown };
    return { text: String(text), minutes: typeof minutes === 'number' ? minutes : null };
  }

  async #summaries(
    transaction: Transaction,
    rows: {
      id: string; slug: string; name: string; occasion: string; yield_portions: string;
      phase?: number | null;
    }[],
  ): Promise<RecipeSummary[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const [nutrients] = await this.#sequelize.query(
      'SELECT * FROM catalog_dish_foods(ARRAY[:ids]::uuid[])',
      { replacements: { ids }, transaction },
    );
    const [tags] = await this.#sequelize.query(
      `SELECT recipe_id, diet_slug FROM catalog_recipe_diets
       WHERE recipe_id IN (:ids) ORDER BY diet_slug`,
      { replacements: { ids }, transaction },
    );
    const items = (nutrients as NutrientRow[]).map(PostgresDietStore.#item);
    return rows.map((row) => {
      const yieldPortions = Number(row.yield_portions);
      const parts = items.filter((item) => item.recipeId === row.id);
      const sum = (key: 'calories' | 'protein' | 'carbohydrate' | 'fat'): number | null => {
        if (parts.length === 0 || parts.some(({ per100 }) => per100[key] === undefined)) {
          return null;
        }
        return parts.reduce(
          (total, { per100, grams }) => total + (per100[key]! * grams) / 100,
          0,
        ) / yieldPortions;
      };
      const calories = sum('calories');
      const protein = sum('protein');
      const carbohydrate = sum('carbohydrate');
      const fat = sum('fat');
      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        occasion: row.occasion,
        yieldPortions,
        diets: (tags as { recipe_id: string; diet_slug: string }[])
          .filter((tag) => tag.recipe_id === row.id).map((tag) => tag.diet_slug),
        calories: calories === null ? null : Math.round(calories),
        protein: protein === null ? null : Math.round(protein * 10) / 10,
        carbohydrate: carbohydrate === null ? null : Math.round(carbohydrate * 10) / 10,
        fat: fat === null ? null : Math.round(fat * 10) / 10,
        phase: row.phase ?? null,
        plate: parts.map((item) => {
          const { carbohydrate: total, fiber } = item.per100;
          const grams = item.grams / yieldPortions;
          // Two decimals would turn a trace into zero, and hide the food (029/FR-009).
          const portionOf = (per100: number) => Math.round(per100 * grams * 1e4) / 1e6;
          // Without carbohydrate there is none to take fiber from, known or not.
          const digestible = total === undefined || (fiber === undefined && total > 0)
            ? null
            : portionOf(Math.max(0, total - (fiber ?? 0)));
          return {
            foodName: item.foodName,
            category: item.category,
            grams: Math.round(grams * 100) / 100,
            glycemicIndex: item.glycemicIndex,
            carbohydrate: total === undefined ? null : portionOf(total),
            digestibleCarbohydrate: digestible,
          };
        }),
        nutrients: PostgresDietStore.#micronutrients(parts, yieldPortions),
      };
    });
  }

  static #item(this: void, row: NutrientRow): DishItem {
    const per100 = JSON.parse(row.per100) as Record<string, number>;
    // A catalog food with the four at zero has no data for them (014/FR-024).
    const untracked = trackedMinerals.every((key) => (per100[key] ?? 0) === 0);
    return {
      recipeId: row.recipe_id,
      foodName: row.food_name,
      category: row.category,
      grams: Number(row.grams),
      glycemicIndex: row.glycemic_index === null ? null : Number(row.glycemic_index),
      per100: untracked
        ? Object.fromEntries(Object.entries(per100)
          .filter(([key]) => !trackedMinerals.includes(key)))
        : per100,
    };
  }

  static #leaveOutReason(
    limits: DietLimits,
    food: { foodName: string; category: string | null },
  ): 'category' | 'food' | 'unclassified' | null {
    if (!DietCatalogRules.leavesOut(limits, food)) {
      return null;
    }
    if (limits.excludes.foods.includes(food.foodName)) {
      return 'food';
    }
    if (food.category === null) {
      return 'unclassified';
    }
    return 'category';
  }

  /** The values of one portion. A food without a value is left out and not counted as zero. */
  static #micronutrients(
    items: readonly DishItem[],
    yieldPortions: number,
  ): RecipeSummary['nutrients'] {
    return Object.fromEntries(['fiber', ...vitaminKeys, ...mineralKeys].flatMap((key) => {
      const known = items.filter(({ per100 }) => per100[key] !== undefined);
      const total = known.reduce((sum, { per100, grams }) => sum + (per100[key]! * grams) / 100, 0);
      return known.length === 0 ? [] : [[key, {
        amount: Math.round((total / yieldPortions) * 1000) / 1000, known: known.length,
      }]];
    }));
  }

  async #account<T>(memberId: string, work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return withAccount(this.#sequelize, memberId, work);
  }

  async #query<Row>(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Row[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(sql, {
        replacements: { memberId, ...replacements },
        transaction,
      });
      return rows as Row[];
    });
  }
}
