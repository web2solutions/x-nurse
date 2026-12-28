import {
  DietDay, type DietDayDiaryFood, type DietDayDish, type DietDayResult, type DietDayTarget,
  type DietLimits,
} from '@x-nurse/domain';
import ServedDietMenus from './served-diet-menus';

type Known = { readonly amount: number; readonly known: number };

type StoredMenu = {
  readonly dayKind: string;
  readonly occasion: string;
  readonly recipe: Omit<DietDayDish, 'occasion' | 'fiber' | 'sodium' | 'foods'> & {
    readonly nutrients: Readonly<Record<string, Known | undefined>>;
    readonly plate: DietDayDish['foods'];
  };
};

interface DietDayReader {
  menus(memberId: string, diet: string): Promise<StoredMenu[]>;
  choice(memberId: string): Promise<{
    readonly fastingWindow: string | null; readonly fastingLowDays: readonly number[];
  }>;
  localWeekday(memberId: string): Promise<number>;
  trainingToday(memberId: string): Promise<boolean>;
  limitsOf(memberId: string, diet: string): Promise<DietLimits | null>;
  diaryFoods(memberId: string, localDay: string): Promise<readonly DietDayDiaryFood[]>;
  targetOf(memberId: string, localDay: string): Promise<DietDayTarget | null>;
}

export type ScaledDietDayView = DietDayResult & {
  readonly kind: 'training' | 'rest';
  readonly localDay: string;
  readonly lowEnergyToday: boolean;
  readonly menusInReview: boolean;
};

/** One day of a diet at the size of the member's target (029/FR-041, FR-043). */
export default class ScaledDietDay {
  readonly #reader: DietDayReader;

  constructor(reader: DietDayReader) {
    this.#reader = reader;
  }

  async of(
    memberId: string,
    diet: string,
    localDay: string,
    asked: 'training' | 'rest' | undefined,
  ): Promise<ScaledDietDayView> {
    const kind = asked ?? (await this.#reader.trainingToday(memberId) ? 'training' : 'rest');
    const lowEnergyToday = await this.#isLowDay(memberId, diet);
    const served = lowEnergyToday
      ? [] : await new ServedDietMenus(this.#reader).of(memberId, diet);
    const menus = served.filter((menu) => menu.dayKind === kind);
    const scaled = DietDay.of({
      dishes: menus.map(ScaledDietDay.#dish),
      target: await this.#reader.targetOf(memberId, localDay),
      limits: await this.#reader.limitsOf(memberId, diet),
      diary: await this.#reader.diaryFoods(memberId, localDay),
    });
    return {
      ...scaled,
      kind,
      localDay,
      lowEnergyToday,
      menusInReview: !lowEnergyToday && menus.length === 0,
    };
  }

  /** A marked day of 5:2 has no menu of a feeding day. */
  async #isLowDay(memberId: string, diet: string): Promise<boolean> {
    const { fastingWindow, fastingLowDays } = await this.#reader.choice(memberId);
    return diet === 'jejum-intermitente' && fastingWindow === '5/2' && fastingLowDays.length === 2
      && fastingLowDays.includes(await this.#reader.localWeekday(memberId));
  }

  static #dish({ occasion, recipe }: StoredMenu): DietDayDish {
    // A sum with a food of unknown value is not a value.
    const whole = (nutrient: Known | undefined) => (
      nutrient !== undefined && nutrient.known === recipe.plate.length ? nutrient.amount : null
    );
    return {
      occasion,
      name: recipe.name,
      phase: recipe.phase,
      calories: recipe.calories,
      protein: recipe.protein,
      carbohydrate: recipe.carbohydrate,
      fat: recipe.fat,
      fiber: whole(recipe.nutrients.fiber),
      sodium: whole(recipe.nutrients.sodium),
      foods: recipe.plate.map(({ foodName, category, grams }) => ({ foodName, category, grams })),
    };
  }
}
