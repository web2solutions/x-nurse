import {
  DietCatalogRules, RecipeCheck, recipeNutrients,
  type CatalogDish, type CatalogMenuRow, type CheckedDish, type RecipeContent,
  type RecipeFindings, type RecipeNutrient,
} from '@x-nurse/domain';
import type {
  MenuSlot, RecipeBook, RecipeImpact, RecipeImpactDay, RecipeReviewEntry, RecipeRule,
  ReviewedRecipe, ShownReviewState,
} from './recipe-review-ports';

type MenuPlace = Pick<MenuSlot, 'diet' | 'dayKind' | 'occasion'>;

/** One moment of the review, and what follows from it. */
export default class RecipeDesk {
  readonly book: RecipeBook;

  readonly #check: RecipeCheck;

  readonly #published: CatalogDish[];

  static sameSlot(one: MenuPlace, other: MenuPlace): boolean {
    return one.diet === other.diet && one.dayKind === other.dayKind
      && one.occasion === other.occasion;
  }

  constructor(book: RecipeBook) {
    this.book = book;
    this.#check = new RecipeCheck(
      new DietCatalogRules(book.diets.flatMap(({ limits }) => limits ?? [])),
    );
    this.#published = book.recipes.flatMap(({ slug, shown }) => (
      shown === null ? [] : [this.dish(slug, shown)]
    ));
  }

  find(id: string): ReviewedRecipe | undefined {
    return this.book.recipes.find((recipe) => recipe.id === id);
  }

  dish(slug: string, content: RecipeContent): CheckedDish {
    return {
      slug,
      ...content,
      items: content.items.map(({ foodName, grams }) => {
        const food = this.book.foods.get(foodName);
        const values = Object.fromEntries(recipeNutrients.map((nutrient) => (
          [nutrient, food?.per100[nutrient] ?? null]
        ))) as Record<RecipeNutrient, number | null>;
        return {
          foodName, grams, category: food?.category ?? null, ...values,
        };
      }),
      steps: content.steps.map((step) => step.text),
      reviewedBy: null,
      reviewedOn: null,
    };
  }

  findings(slug: string, content: RecipeContent): {
    findings: Omit<RecipeFindings, 'broken'>; broken: RecipeRule | null;
  } {
    const { broken, ...findings } = this.#check.of(this.dish(slug, content), this.#published);
    const absent = content.items.filter(({ foodName }) => (
      this.book.foods.get(foodName)?.retired !== false
    ));
    return {
      findings,
      broken: absent.length === 0
        ? broken
        : { reason: 'food', detail: absent.map(({ foodName }) => foodName).join(', ') },
    };
  }

  entry(recipe: ReviewedRecipe): RecipeReviewEntry {
    const { content, standing } = recipe;
    return {
      id: recipe.id,
      name: content.name,
      state: this.state(recipe),
      occasion: content.occasion,
      calories: this.#calories(recipe.slug, content),
      published: standing.shownVersionId !== null,
    };
  }

  state({ slug, content, standing }: ReviewedRecipe): ShownReviewState {
    return standing.state === 'waiting' && this.findings(slug, content).broken !== null
      ? 'blocked' : standing.state;
  }

  impact(recipe: ReviewedRecipe): RecipeImpact {
    const nameOf = (diet: string) => (
      this.book.diets.find(({ slug }) => slug === diet)?.name ?? diet
    );
    if (recipe.shown === null) {
      return { days: [], diets: [] };
    }
    const others = this.book.recipes.filter(({ id }) => id !== recipe.id);
    return {
      days: this.book.menus.filter(({ recipeId }) => recipeId === recipe.id).map((slot) => ({
        diet: slot.diet,
        dietName: nameOf(slot.diet),
        dayKind: slot.dayKind,
        occasion: slot.occasion,
        options: this.#options(slot, others),
      })),
      diets: recipe.shown.diets.map((slug) => ({
        slug,
        name: nameOf(slug),
        left: others.filter(({ shown }) => shown?.diets.includes(slug) === true).length,
      })),
    };
  }

  /** The published dishes that keep the day inside 029/FR-042 in the place of one of its own. */
  #options(slot: MenuSlot, others: readonly ReviewedRecipe[]): RecipeImpactDay['options'] {
    const slugs = new Map(this.book.recipes.map(({ id, slug }) => [id, slug]));
    const row = (one: MenuSlot, recipeId = one.recipeId): CatalogMenuRow => ({
      diet: one.diet,
      dayKind: one.dayKind,
      occasion: one.occasion,
      recipeSlug: slugs.get(recipeId)!,
    });
    const rest = this.book.menus.filter((one) => (
      one.diet === slot.diet && one.dayKind === slot.dayKind && !RecipeDesk.sameSlot(one, slot)
    )).map((one) => row(one));
    return others.filter(({ id, shown }) => (
      shown !== null && shown.occasion === slot.occasion && shown.diets.includes(slot.diet)
      && DietCatalogRules.refusedMenus([...rest, row(slot, id)], this.#published).length === 0
    )).map(({ id, slug, shown }) => ({
      id, name: shown!.name, calories: this.#calories(slug, shown!),
    })).sort((one, other) => one.name.localeCompare(other.name, 'pt'));
  }

  #calories(slug: string, content: RecipeContent): number | null {
    return DietCatalogRules.portionOf(this.dish(slug, content), 'calories');
  }
}
