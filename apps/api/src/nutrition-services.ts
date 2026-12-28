import { randomUUID } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import {
  accountTimeZone,
  PostgresAssessmentStore,
  PostgresCheckInStore,
  type HealthFieldVault,
  PostgresDiaryStore,
  PostgresDietStore,
  PostgresEvolutionStore,
  PostgresFoodShelfStore,
  PostgresFoodStore,
  PostgresMealPhotoStore,
  PostgresMeasurementStore,
  PostgresNutritionGrantStore,
  RandomTokens,
  PostgresNutritionDayStore,
  PostgresNutritionSettingsStore,
  PostgresPlanStore,
  PostgresProfileStore,
  PostgresReminderStore,
  PostgresWeightStore,
} from '@x-nurse/adapters';
import {
  DishBook, FoodShelf, HomeFoods, LoggableFoods, LogMeal, MealProposal, MealSuggestions,
  NutritionDay,
  NutritionEvolution,
  NutritionGrants,
  NutritionMember,
  NutritionPlan, localDayIn,
  type Clock, type MealReaderPort,
} from '@x-nurse/application';

/**
 * The member nutrition stores and use cases, built once by the composition root and shared by
 * the nutrition controllers, so a target, a meal, and a day follow one set of rules.
 */
export default class NutritionServices {
  readonly foods: PostgresFoodStore;

  readonly diary: PostgresDiaryStore;

  readonly settings: PostgresNutritionSettingsStore;

  readonly measurements: PostgresMeasurementStore;

  readonly profiles: PostgresProfileStore;

  readonly days: PostgresNutritionDayStore;

  readonly shelfStore: PostgresFoodShelfStore;

  readonly assessments: PostgresAssessmentStore;

  readonly diets: PostgresDietStore;

  readonly checkIns: PostgresCheckInStore;

  readonly reminders: PostgresReminderStore;

  readonly plans: PostgresPlanStore;

  readonly evolutionStore: PostgresEvolutionStore;

  readonly member: NutritionMember;

  readonly meals: LogMeal;

  readonly loggableFoods: LoggableFoods;

  readonly day: NutritionDay;

  readonly shelf: FoodShelf;

  readonly photoAccess: PostgresMealPhotoStore;

  readonly photos: MealProposal;

  readonly grantStore: PostgresNutritionGrantStore;

  readonly grants: NutritionGrants;

  readonly plan: NutritionPlan;

  readonly suggestions: MealSuggestions;

  readonly home: HomeFoods;

  readonly evolution: NutritionEvolution;

  readonly #sequelize: Sequelize;

  readonly #clock: Clock;

  constructor(deps: {
    sequelize: Sequelize;
    clock: Clock;
    vault: HealthFieldVault;
    mealReader: MealReaderPort | null;
  }) {
    const { sequelize, clock, vault } = deps;
    this.#sequelize = sequelize;
    this.#clock = clock;
    this.foods = new PostgresFoodStore(sequelize);
    this.diary = new PostgresDiaryStore(sequelize);
    this.settings = new PostgresNutritionSettingsStore(sequelize);
    this.measurements = new PostgresMeasurementStore(sequelize);
    this.profiles = new PostgresProfileStore(sequelize, vault, clock);
    this.days = new PostgresNutritionDayStore(sequelize);
    this.shelfStore = new PostgresFoodShelfStore(sequelize);
    this.assessments = new PostgresAssessmentStore(sequelize, vault);
    this.diets = new PostgresDietStore(sequelize);
    this.checkIns = new PostgresCheckInStore(sequelize, vault);
    this.reminders = new PostgresReminderStore(sequelize);
    this.plans = new PostgresPlanStore(sequelize, this.diary);
    this.evolutionStore = new PostgresEvolutionStore(sequelize, vault);
    const weights = new PostgresWeightStore(sequelize);
    this.member = new NutritionMember({
      profiles: this.profiles,
      settings: this.settings,
      measurements: this.measurements,
      weights,
    });
    const foods = new LoggableFoods(this.foods.memberReader(), this.shelfStore);
    this.loggableFoods = foods;
    this.meals = new LogMeal({
      foods,
      diary: this.diary,
      links: { link: (link) => this.foods.linkCatalog(link) },
    });
    this.day = new NutritionDay({
      diary: this.diary,
      foods,
      meals: this.meals,
      targets: this.days,
      water: this.days,
      member: this.member,
    });
    this.shelf = new FoodShelf({
      foods,
      shelf: this.shelfStore,
      recent: this.diary,
      newId: () => randomUUID(),
      now: () => new Date(),
    });
    this.photoAccess = new PostgresMealPhotoStore(sequelize);
    this.grantStore = new PostgresNutritionGrantStore(sequelize);
    this.grants = new NutritionGrants({
      store: this.grantStore, tokens: new RandomTokens(), ids: { next: () => randomUUID() },
    });
    this.photos = new MealProposal({
      reader: deps.mealReader,
      store: this.photoAccess,
      shelf: this.shelfStore,
      catalog: this.foods,
    });
    this.plan = new NutritionPlan({
      store: this.plans,
      foods,
      meals: this.meals,
      targets: this.days,
      diary: this.diary,
      newId: () => randomUUID(),
    });
    const book = new DishBook({ catalog: this.diets, shelf: this.shelfStore, foods });
    this.home = new HomeFoods({ store: this.shelfStore, foods, book });
    this.suggestions = new MealSuggestions({
      book,
      plans: this.plans,
      plan: this.plan,
      diary: this.diary,
      targets: this.days,
      diets: this.diets,
      newId: () => randomUUID(),
    });
    this.evolution = new NutritionEvolution({
      store: this.evolutionStore,
      goals: this.days,
      targets: this.days,
      weights,
      measurements: this.measurements,
      member: this.member,
      plan: this.plans,
    });
  }

  /** Today in the account's own time zone (001/FR-022). */
  async today(memberId: string): Promise<string> {
    const timeZone = await accountTimeZone(this.#sequelize, memberId);
    return localDayIn(timeZone)(this.#clock.now());
  }

  /** The hour of now, 0 to 23, in the account's own time zone (029/FR-010). */
  async hourNow(memberId: string): Promise<number> {
    const timeZone = await accountTimeZone(this.#sequelize, memberId);
    return Number(new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', hourCycle: 'h23',
    }).format(this.#clock.now()));
  }

  /** Every nutrition row of the member, deleted on request (008/FR-015, 014/FR-015). */
  async purge(memberId: string): Promise<void> {
    await this.diary.purge(memberId);
    await this.plans.purge(memberId);
    await this.shelfStore.purge(memberId);
    await this.days.purge(memberId);
    await this.photoAccess.purge(memberId);
    await this.grantStore.purge(memberId);
    await this.assessments.purge(memberId);
    await this.diets.purge(memberId);
    await this.checkIns.purge(memberId);
    await this.reminders.purge(memberId);
    await this.evolutionStore.purge(memberId);
    await this.settings.purge(memberId);
    await this.measurements.purge(memberId);
    await this.profiles.purge(memberId);
  }
}
