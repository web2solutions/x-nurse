import { randomUUID } from 'node:crypto';
import {
  FoodShelf, LoggableFoods, LogMeal, NutritionDay, type MealItem, type NutritionMember,
} from '@x-nurse/application';
import {
  PostgresAssessmentStore, PostgresCheckInStore, PostgresDiaryStore,
  PostgresEvolutionStore, PostgresFoodShelfStore,
  PostgresFoodStore, PostgresNutritionDayStore, PostgresPlanStore, PostgresWeightStore,
  type HealthFieldVault,
} from '@x-nurse/adapters';
import type { Food, MealSlot } from '@x-nurse/domain';

type Database = ConstructorParameters<typeof PostgresDiaryStore>[0];

type Meal = {
  readonly slot: MealSlot;
  readonly at: string;
  /** Food name and grams; the name `own` is the demo's own food. */
  readonly foods: readonly (readonly [string, number])[];
};

const ownFood = 'Barra de proteína caseira';

/** The food the demo member marks to avoid; it is in no menu. */
const avoidedFood = 'Amendoim';

const demoAssessment = {
  reason: 'Perder gordura sem perder força e chegar às férias com mais disposição.',
  history: 'Colesterol limítrofe no último exame. Sem cirurgias. Pai com diabetes tipo 2.',
  allergies: 'Amendoim: coceira na boca.',
  restrictions: 'Evita frituras durante a semana.',
  routine: 'Trabalha sentado das 9h às 18h, treina às 19h e dorme perto das 23h. Cozinha aos domingos.',
};

/** Four days of ordinary Brazilian eating, which the history rotates (014/plan, seed). */
const menus: readonly (readonly Meal[])[] = [
  [
    { slot: 'breakfast', at: '07:30', foods: [['Aveia', 40], ['Banana prata', 90], ['Iogurte Natural', 170]] },
    { slot: 'morning-snack', at: '10:00', foods: [['Maçã', 130]] },
    { slot: 'lunch', at: '12:30', foods: [['Filé de Frango', 140], ['Arroz Branco', 130], ['Feijão Carioca', 35], ['Brócolis', 90], ['Azeite de Oliva', 8]] },
    { slot: 'afternoon-snack', at: '16:00', foods: [[ownFood, 40]] },
    { slot: 'dinner', at: '20:00', foods: [['Salmão', 130], ['Batata Doce', 160], ['Espinafre', 70]] },
  ],
  [
    { slot: 'breakfast', at: '07:40', foods: [['Ovo de Galinha', 100], ['Pão Integral', 50], ['Café Preto', 150]] },
    { slot: 'lunch', at: '12:45', foods: [['Patinho', 130], ['Arroz Branco', 140], ['Feijão Preto', 35], ['Alface', 40], ['Tomate', 60]] },
    { slot: 'afternoon-snack', at: '16:30', foods: [['Iogurte Grego', 170], ['Morango', 100]] },
    { slot: 'dinner', at: '19:45', foods: [['Peito de Peru', 110], ['Quinoa', 150], ['Cenoura', 80]] },
    { slot: 'supper', at: '22:00', foods: [['Amêndoas', 20]] },
  ],
  [
    { slot: 'breakfast', at: '08:00', foods: [['Tapioca', 90], ['Queijo minas frescal', 40], ['Mamão papaya', 120]] },
    { slot: 'morning-snack', at: '10:30', foods: [['Castanha de Caju', 20]] },
    { slot: 'lunch', at: '13:00', foods: [['Camarão', 150], ['Macarrão Cozido', 160], ['Tomate', 90], ['Azeite de Oliva', 8]] },
    { slot: 'afternoon-snack', at: '16:15', foods: [[ownFood, 40], ['Laranja', 130]] },
    { slot: 'dinner', at: '20:15', foods: [['Tofu', 150], ['Arroz Branco', 120], ['Couve-flor', 100]] },
  ],
  [
    { slot: 'breakfast', at: '07:50', foods: [['Leite Integral', 200], ['Aveia', 35], ['Morango', 90]] },
    { slot: 'lunch', at: '12:20', foods: [['Alcatra', 120], ['Mandioca cozida', 140], ['Feijão Carioca', 35], ['Rúcula', 40]] },
    { slot: 'afternoon-snack', at: '15:45', foods: [['Pão francês', 50], ['Ricota', 50]] },
    { slot: 'dinner', at: '19:30', foods: [['Filé de Frango', 130], ['Lentilha', 120], ['Abobrinha', 120]] },
  ],
];

const demoNotes: Readonly<Record<number, string>> = {
  2: 'Almoço corrido, jantei melhor.',
  5: 'Treino pesado, dormi cedo.',
  9: 'Café tarde demais, demorei para dormir.',
  16: 'Dia de viagem.',
};

/** Every catalog food the demo needs. */
export const demoFoodNames: readonly string[] = [
  ...new Set(menus.flat().flatMap((meal) => meal.foods.map(([name]) => name))),
  avoidedFood,
].filter((name) => name !== ownFood);

/** The first account holds a season; the others hold a month, so the seed stays quick. */
export const demoDiaryDays = { first: 90, other: 30 } as const;

/** One day in eleven has no entry: a real history has gaps (014/FR-028). */
const isGap = (back: number): boolean => back % 11 === 7;

/** The recorded target follows the weight about once a month (014/FR-006). */
const isTargetDay = (back: number, days: number): boolean => back === days - 1 || back % 30 === 0;

/** The plan covers the last days and the next ones. */
const plannedBack = 13;
const plannedAhead = 6;

/** Some planned meals were never marked, so adherence is not perfect (014/FR-043). */
const isUnmarked = (back: number, meal: number): boolean => back > 0 && (back + meal) % 6 === 2;

/**
 * Ninety days of the nutrition day for the local demo: meals with their time, targets, water,
 * an own food, favorites, and a saved meal, all written through the product's own use cases.
 */
export default class NutritionDemo {
  readonly #diary: PostgresDiaryStore;

  readonly #shelfStore: PostgresFoodShelfStore;

  readonly #days: PostgresNutritionDayStore;

  readonly #marks: PostgresEvolutionStore;

  readonly #assessments: PostgresAssessmentStore;

  readonly #checkIns: PostgresCheckInStore;

  readonly #plans: PostgresPlanStore;

  readonly #weights: PostgresWeightStore;

  readonly #foods: PostgresFoodStore;

  readonly #loggable: LoggableFoods;

  readonly #meals: LogMeal;

  #catalog: ReadonlyMap<string, Food> | null = null;

  constructor(database: Database, vault: HealthFieldVault) {
    this.#marks = new PostgresEvolutionStore(database, vault);
    this.#assessments = new PostgresAssessmentStore(database, vault);
    this.#checkIns = new PostgresCheckInStore(database, vault);
    this.#weights = new PostgresWeightStore(database);
    this.#diary = new PostgresDiaryStore(database);
    this.#plans = new PostgresPlanStore(database, this.#diary);
    this.#shelfStore = new PostgresFoodShelfStore(database);
    this.#days = new PostgresNutritionDayStore(database);
    this.#foods = new PostgresFoodStore(database);
    this.#loggable = new LoggableFoods(this.#foods.memberReader(), this.#shelfStore);
    this.#meals = new LogMeal({ foods: this.#loggable, diary: this.#diary });
  }

  /** Fills an account once; a day that already has an entry stays as it is. */
  async fill(input: {
    accountId: string;
    member: NutritionMember;
    days: number;
    dayOf: (back: number) => string;
  }): Promise<number> {
    const {
      accountId, member, days: length, dayOf,
    } = input;
    const catalog = await this.load();
    const ownId = await this.#shelf(accountId, catalog);
    await this.#timeline(accountId, length, dayOf);
    if (await this.#assessments.read(accountId) === null) {
      await this.#assessments.save(accountId, demoAssessment, dayOf(20));
    }
    const day = new NutritionDay({
      diary: this.#diary,
      foods: this.#loggable,
      meals: this.#meals,
      targets: this.#days,
      water: this.#days,
      member,
    });
    const written = await this.#diary.caloriesByDay(accountId, dayOf(length - 1), dayOf(0));
    let calories = 2000;
    const logged = await Array.from({ length }, (_unused, index) => length - 1 - index)
      .reduce(async (previous, back) => {
        const count = await previous;
        const localDay = dayOf(back);
        if (isTargetDay(back, length)) {
          await day.recordTarget(accountId, localDay);
          calories = (await this.#days.upTo(accountId, localDay))?.calories ?? calories;
        }
        if (isGap(back) || written.has(localDay)) {
          return count;
        }
        const items = NutritionDemo.#plan(back, calories, catalog, ownId);
        const eaten = items.filter((item) => back > 0 || item.eatenAt! < '13:30');
        if (back <= plannedBack) {
          await this.#planDay(accountId, localDay, items);
          await this.#follow(accountId, localDay, eaten, back);
        } else {
          await this.#diary.append((await this.#prepare(accountId, localDay, eaten)).entries);
        }
        await Array.from({ length: back === 0 ? 2 : 3 + (back % 3) }).reduce<Promise<void>>(
          async (earlier) => {
            await earlier;
            await this.#days.add(accountId, localDay, 500);
          },
          Promise.resolve(),
        );
        return count + eaten.length;
      }, Promise.resolve(0));
    await this.#routine(accountId, length, dayOf);
    const ahead = Array.from({ length: plannedAhead }, (_unused, index) => -1 - index);
    const known = await this.#plans.items(accountId, dayOf(-1), dayOf(-plannedAhead));
    await ahead.filter(() => known.length === 0).reduce(async (previous, back) => {
      await previous;
      const items = NutritionDemo.#plan(back, calories, catalog, ownId);
      await this.#planDay(accountId, dayOf(back), items);
    }, Promise.resolve());
    return logged;
  }

  /** How the past days went; today waits for the member, and a gap has no record (014/FR-060). */
  async #routine(
    accountId: string,
    length: number,
    dayOf: (back: number) => string,
  ): Promise<void> {
    const known = await this.#checkIns.between(accountId, dayOf(length - 1), dayOf(0));
    const past = Array.from({ length: length - 1 }, (_unused, index) => index + 1);
    await past.filter((back) => known.length === 0 && !isGap(back))
      .reduce(async (previous, back) => {
        await previous;
        await this.#checkIns.save(accountId, {
          localDay: dayOf(back),
          hunger: 2 + (back % 3),
          energy: 3 + Math.round(Math.sin(back * 1.3)),
          digestion: back % 5 === 0 ? null : 4 - (back % 4 === 3 ? 1 : 0),
          sleepHours: 7 + Math.round(Math.sin(back * 0.9) * 2) / 2,
          note: demoNotes[back] ?? '',
        });
      }, Promise.resolve());
  }

  async #prepare(memberId: string, localDay: string, items: readonly MealItem[]) {
    const meal = await this.#meals.prepare({ memberId, localDay, items });
    if (meal.status !== 'ok') {
      throw new Error(`seed: a demo meal was not logged (${meal.status}).`);
    }
    return meal;
  }

  async #planDay(accountId: string, localDay: string, items: readonly MealItem[]): Promise<void> {
    const { entries } = await this.#prepare(accountId, localDay, items);
    const planned = entries.map((entry) => ({
      id: randomUUID(),
      localDay,
      mealSlot: entry.mealSlot!,
      foodId: entry.foodId,
      ownFoodId: entry.ownFoodId,
      foodName: entry.foodName!,
      grams: entry.grams,
    }));
    await this.#plans.replace(accountId, planned, planned);
  }

  /** Logs each planned meal; most of them through the plan, as "Comi" does. */
  async #follow(
    accountId: string,
    localDay: string,
    items: readonly MealItem[],
    back: number,
  ): Promise<void> {
    const slots = [...new Set(items.map((item) => item.mealSlot!))];
    await slots.reduce(async (previous, mealSlot, index) => {
      await previous;
      const { entries } = await this.#prepare(
        accountId,
        localDay,
        items.filter((item) => item.mealSlot === mealSlot),
      );
      await (isUnmarked(back, index)
        ? this.#diary.append(entries)
        : this.#plans.close(
          accountId,
          { localDay, mealSlot, outcome: 'eaten' },
          entries,
          (await this.#plans.items(accountId, localDay, localDay))
            .filter((item) => item.mealSlot === mealSlot),
        ));
    }, Promise.resolve());
  }

  /** The day's menu with its portions scaled near the target; a negative day is to come. */
  static #plan(
    back: number,
    target: number,
    catalog: ReadonlyMap<string, Food>,
    ownId: string,
  ): Parameters<LogMeal['log']>[0]['items'] {
    const menu = menus[((back % menus.length) + menus.length) % menus.length]!;
    const energy = menu.flatMap((meal) => meal.foods).reduce((sum, [name, grams]) => (
      sum + ((catalog.get(name)?.workingValue('calories') ?? 400) * grams) / 100
    ), 0);
    const wave = 0.97 + Math.sin(back * 1.7) * 0.09;
    const scale = (target * wave) / energy;
    return menu.flatMap((meal) => meal.foods.map(([name, grams]) => ({
      foodId: catalog.get(name)?.id ?? null,
      ownFoodId: name === ownFood ? ownId : null,
      quantity: name === ownFood ? grams : Math.max(5, Math.round((grams * scale) / 5) * 5),
      unit: 'g' as const,
      mealSlot: meal.slot,
      eatenAt: meal.at,
    })));
  }

  /** The member's own marks and a target weight near the recorded ones (014/FR-026). */
  async #timeline(
    accountId: string,
    length: number,
    dayOf: (back: number) => string,
  ): Promise<void> {
    if ((await this.#marks.exportRows(accountId)).length > 0) {
      return;
    }
    const notes = [
      [62, 'Voltei de viagem'], [41, 'Semana de provas'], [18, 'Comecei a levar marmita'],
      [5, 'Treino novo'],
    ] as const;
    await notes.filter(([back]) => back < length).reduce(async (previous, [back, text]) => {
      await previous;
      await this.#marks.addNote(accountId, dayOf(back), text);
    }, Promise.resolve());
    const weights = await this.#weights.readings(accountId, dayOf(0));
    const latest = weights.at(-1);
    if (latest !== undefined) {
      const step = latest.weightKg < weights[0]!.weightKg ? -2 : 2;
      const goal = Math.round(latest.weightKg + step);
      await this.#days.setWeightGoal(accountId, goal, dayOf(Math.min(45, length - 1)));
    }
  }

  async #shelf(accountId: string, catalog: ReadonlyMap<string, Food>): Promise<string> {
    const existing = (await this.#shelfStore.ownFoods(accountId))
      .find((food) => food.name === ownFood);
    if (existing) {
      return existing.id;
    }
    const shelf = new FoodShelf({
      foods: this.#loggable,
      shelf: this.#shelfStore,
      recent: this.#diary,
      newId: () => randomUUID(),
      now: () => new Date(),
    });
    const bar = await shelf.saveOwnFood(accountId, {
      name: ownFood,
      brand: null,
      portionGrams: 40,
      values: {
        calories: 152, protein: 13, carbohydrate: 14, fat: 5, fiber: 4, sodium: 80, calcium: 60,
      },
    });
    if (bar.status !== 'ok') {
      throw new Error(`seed: the demo own food was not saved (${bar.status}).`);
    }
    const ref = (name: string) => ({ foodId: catalog.get(name)!.id, ownFoodId: null });
    await ['Aveia', 'Filé de Frango', 'Iogurte Natural'].reduce(async (previous, name) => {
      await previous;
      await shelf.setFavorite(accountId, ref(name), true);
    }, Promise.resolve());
    await shelf.saveMeal(accountId, {
      name: 'Almoço da semana',
      yieldPortions: null,
      items: [
        { ...ref('Filé de Frango'), grams: 140 },
        { ...ref('Arroz Branco'), grams: 130 },
        { ...ref('Feijão Carioca'), grams: 35 },
        { ...ref('Brócolis'), grams: 90 },
      ],
    });
    await shelf.saveMeal(accountId, {
      name: 'Panqueca de banana e aveia',
      yieldPortions: 4,
      items: [
        { ...ref('Banana prata'), grams: 300 },
        { ...ref('Aveia'), grams: 120 },
        { ...ref('Ovo de Galinha'), grams: 200 },
      ],
    });
    await shelf.setAvoided(accountId, ref(avoidedFood), true);
    await shelf.addMeasure(accountId, { ...ref('Filé de Frango'), label: 'filé da marmita', grams: 110 });
    await this.#days.setGoal(accountId, 2500);
    return bar.food.ownFoodId!;
  }

  /** The catalog food of each menu name, read once; a missing one stops the seed early. */
  async load(): Promise<ReadonlyMap<string, Food>> {
    if (this.#catalog !== null) {
      return this.#catalog;
    }
    const found = await demoFoodNames.reduce(async (previous, name) => {
      const map = await previous;
      const food = (await this.#foods.search(name)).find((hit) => hit.namePt === name);
      return food === undefined ? map : map.set(name, food);
    }, Promise.resolve(new Map<string, Food>()));
    const absent = demoFoodNames.filter((name) => !found.has(name));
    if (absent.length > 0) {
      throw new Error(`seed: the demo foods are not in the food snapshot (${absent.join(', ')}).`);
    }
    this.#catalog = found;
    return found;
  }
}
