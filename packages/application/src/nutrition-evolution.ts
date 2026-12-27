import {
  IntakeSeries, LocalDayMath, mineralKeys, NutrientReference, NutrientUnit, ObservedExpenditure,
  Rounding, vitaminKeys, WeightTrend,
  type BodyFatResult, type IntakeDay, type IntakeMean, type LoggedNutrientKey, type MacroAmounts,
  type MealSlot, type MeasurementPatch, type ObservedExpenditureResult, type ReferenceAmount,
  type TargetAdherence, type WeightChange, type WeightPoint,
} from '@x-nurse/domain';
import type { RecordedTarget, RecordedTargetStore } from './nutrition-day';
import NutritionMember from './nutrition-member';
import type { PlanAdherence, PlanAdherenceReader } from './nutrition-plan';

export const evolutionMaximumDays = 365;

export type TimelineNote = {
  readonly id: string; readonly localDay: string; readonly text: string;
};

/** The marks nutrition knows. Photos and lab results keep their own routes (012). */
export type EvolutionMark =
  | ({ readonly kind: 'note' } & TimelineNote)
  | {
    readonly kind: 'target'; readonly localDay: string; readonly calories: number;
    readonly previousCalories: number | null;
  }
  | { readonly kind: 'weight-goal'; readonly localDay: string; readonly weightKg: number };

export type WeightGoal = { readonly weightKg: number; readonly setOn: string };

export type MealEnergy = {
  /** Null for the entries with no meal. */
  readonly mealSlot: MealSlot | null;
  readonly days: number;
  readonly calories: number;
};

export type NutrientSource = {
  readonly key: string; readonly name: string; readonly total: number; readonly known: number;
};

export type NutrientEvolution = {
  readonly key: LoggedNutrientKey;
  readonly unit: string;
  /** Mean per logged day; null when no food had the value. */
  readonly mean: number | null;
  readonly known: number;
  readonly foods: number;
  readonly reference: ReferenceAmount | null;
  readonly sources: readonly { readonly name: string; readonly total: number }[];
};

export type Variety = {
  readonly entries: number;
  readonly foods: number;
  readonly groups: readonly { readonly category: string | null; readonly entries: number }[];
};

export type MeasurementPoint = {
  readonly localDay: string;
  readonly values: MeasurementPatch;
  readonly manualBodyFatPercent: number | null;
};

export type LengthChange = { readonly first: number; readonly last: number };

export type PeriodSummary = {
  readonly from: string;
  readonly to: string;
  readonly totalDays: number;
  readonly intake: IntakeMean;
  readonly adherence: TargetAdherence;
  readonly weight: WeightChange | null;
  readonly waistCm: LengthChange | null;
  readonly plan: PlanAdherence;
};

export type EvolutionView = {
  readonly today: string;
  readonly summary: PeriodSummary;
  readonly previous: PeriodSummary | null;
  readonly days: readonly IntakeDay[];
  readonly weeks: ReturnType<IntakeSeries['weeks']>;
  readonly weekdays: readonly IntakeMean[];
  readonly meals: readonly MealEnergy[];
  readonly weights: readonly (WeightPoint & { readonly mean7: number })[];
  readonly weightGoal: WeightGoal | null;
  readonly measurements: readonly (MeasurementPoint & {
    readonly bodyFat: readonly BodyFatResult[];
  })[];
  readonly nutrients: readonly NutrientEvolution[];
  /** What the reference needs and the profile does not have. */
  readonly referenceMissing: readonly string[];
  readonly variety: Variety;
  readonly expenditure: ObservedExpenditureResult;
  readonly marks: readonly EvolutionMark[];
};

export interface EvolutionStore {
  intakeByDay(
    memberId: string, from: string, to: string,
  ): Promise<ReadonlyMap<string, MacroAmounts>>;
  mealEnergy(memberId: string, from: string, to: string): Promise<readonly MealEnergy[]>;
  /** The amount each food gave of each nutrient, the largest first. */
  nutrientSources(memberId: string, from: string, to: string): Promise<readonly NutrientSource[]>;
  variety(memberId: string, from: string, to: string): Promise<Variety>;
  notes(memberId: string, from: string, to: string): Promise<readonly TimelineNote[]>;
  addNote(memberId: string, localDay: string, text: string): Promise<string>;
  removeNote(memberId: string, id: string): Promise<boolean>;
}

export interface EvolutionGoalStore {
  waterByDay(memberId: string, from: string, to: string): Promise<ReadonlyMap<string, number>>;
  weightGoal(memberId: string): Promise<WeightGoal | null>;
}

export interface WeightHistoryPort {
  /** One weight for each day that has one, up to the day, in order (014/FR-007). */
  readings(memberId: string, to: string): Promise<readonly WeightPoint[]>;
}

export interface MeasurementHistoryPort {
  exportRows(memberId: string): Promise<readonly MeasurementPoint[]>;
}

export type EvolutionRange = { readonly from: string; readonly to: string };

/**
 * Vitamin A is absent: the catalog snapshot writes it in micrograms for some foods and in
 * international units for others, so neither its sum nor its reference holds (XNU-187).
 */
const micronutrients: readonly LoggedNutrientKey[] = (
  ['fiber', ...vitaminKeys, ...mineralKeys] as const
).filter((key) => key !== 'vitaminA');

const sourcesShown = 3;

/**
 * How body, target, and diet quality moved over a range (014/FR-020 to FR-028). It only reads
 * what the diary, the weights, and the measurements already hold.
 */
export default class NutritionEvolution {
  readonly #store: EvolutionStore;

  readonly #goals: EvolutionGoalStore;

  readonly #targets: RecordedTargetStore;

  readonly #weights: WeightHistoryPort;

  readonly #measurements: MeasurementHistoryPort;

  readonly #member: NutritionMember;

  readonly #plan: PlanAdherenceReader;

  constructor(deps: {
    store: EvolutionStore;
    goals: EvolutionGoalStore;
    targets: RecordedTargetStore;
    weights: WeightHistoryPort;
    measurements: MeasurementHistoryPort;
    member: NutritionMember;
    plan: PlanAdherenceReader;
  }) {
    this.#store = deps.store;
    this.#goals = deps.goals;
    this.#targets = deps.targets;
    this.#weights = deps.weights;
    this.#measurements = deps.measurements;
    this.#member = deps.member;
    this.#plan = deps.plan;
  }

  /** A range of up to 365 days that ends today or earlier (014/FR-020). */
  static allows({ from, to }: EvolutionRange, today: string): boolean {
    return LocalDayMath.isDay(from) && LocalDayMath.isDay(to) && from <= to && to <= today
      && LocalDayMath.between(from, to) < evolutionMaximumDays;
  }

  /** The last days up to the given one, which counts. */
  static ending(to: string, days: number): EvolutionRange {
    return { from: LocalDayMath.shift(to, 1 - days), to };
  }

  /** The range of the same length just before. */
  static before({ from, to }: EvolutionRange): EvolutionRange {
    const length = LocalDayMath.between(from, to) + 1;
    return { from: LocalDayMath.shift(from, -length), to: LocalDayMath.shift(from, -1) };
  }

  async view(
    memberId: string,
    range: EvolutionRange,
    options: { readonly today: string; readonly compare: boolean },
  ): Promise<EvolutionView> {
    const { from, to } = range;
    // One read after another, so a screen holds one connection of the pool at a time.
    const trend = new WeightTrend(await this.#weights.readings(memberId, to));
    const measured = await this.#measurements.exportRows(memberId);
    const { summary, series, days } = await this.#period(
      memberId,
      range,
      trend,
      measured,
      options.today,
    );
    const previous = options.compare
      ? (await this.#period(
        memberId,
        NutritionEvolution.before(range),
        trend,
        measured,
        options.today,
      )).summary
      : null;
    // The open day enters no mean, so what the means are made of stops before it (029/FR-052).
    const ended = NutritionEvolution.#lastEnded(to, options.today);
    const meals = await this.#store.mealEnergy(memberId, from, ended);
    const sources = await this.#store.nutrientSources(memberId, from, ended);
    const variety = await this.#store.variety(memberId, from, ended);
    const weightGoal = await this.#goals.weightGoal(memberId);
    const profile = await this.#member.profile(memberId);
    const ageYears = profile.birthDay === null
      ? null
      : LocalDayMath.completedYears(profile.birthDay, to);
    const person = { sex: profile.biologicalSex, ageYears };
    return {
      today: options.today,
      summary,
      previous,
      days,
      weeks: series.weeks(),
      weekdays: series.weekdays(),
      meals,
      weights: trend.between(from, to).map((point) => ({
        ...point, mean7: trend.mean7(point.localDay) as number,
      })),
      weightGoal,
      measurements: measured
        .filter(({ localDay }) => localDay >= from && localDay <= to)
        .map((point) => ({
          ...point,
          bodyFat: NutritionMember.bodyFatResults({
            profile,
            localDay: point.localDay,
            weightKg: trend.at(point.localDay)?.weightKg ?? null,
            values: point.values,
            manualPercent: point.manualBodyFatPercent,
          }),
        })),
      nutrients: NutritionEvolution.#nutrients(
        sources,
        variety.entries,
        summary.intake.days,
        person,
      ),
      referenceMissing: NutritionEvolution.#missing(person),
      variety,
      expenditure: ObservedExpenditure.of({
        meanIntake: summary.intake.mean?.calories ?? null,
        loggedDays: summary.intake.days,
        weight: summary.weight,
      }),
      marks: await this.#marks(memberId, range, trend, weightGoal),
    };
  }

  async #period(
    memberId: string,
    { from, to }: EvolutionRange,
    trend: WeightTrend,
    measured: readonly MeasurementPoint[],
    today: string,
  ): Promise<{ summary: PeriodSummary; series: IntakeSeries; days: IntakeDay[] }> {
    const intake = await this.#store.intakeByDay(memberId, from, to);
    const water = await this.#goals.waterByDay(memberId, from, to);
    const targets = await this.#targetsOf(memberId, { from, to });
    // A meal planned for today may still be eaten (014/FR-043).
    const past = NutritionEvolution.#lastEnded(to, today);
    const plan = await this.#plan.adherence(memberId, from, past);
    const totalDays = LocalDayMath.between(from, to) + 1;
    const days = Array.from({ length: totalDays }, (_unused, index): IntakeDay => {
      const localDay = LocalDayMath.shift(from, index);
      const target = targets.filter(({ effectiveDay }) => effectiveDay <= localDay).at(-1);
      return {
        localDay,
        intake: intake.get(localDay) ?? null,
        target: target === undefined ? null : NutritionEvolution.#amounts(target),
        waterMl: water.get(localDay) ?? null,
      };
    });
    const series = new IntakeSeries(days).finished(today);
    const waists = measured.flatMap(({ localDay, values }) => (
      localDay >= from && localDay <= to && typeof values.waistCm === 'number'
        ? [values.waistCm]
        : []
    ));
    return {
      days,
      series,
      summary: {
        from,
        to,
        totalDays,
        intake: series.mean(),
        adherence: series.adherence(today),
        weight: trend.change(from, to),
        waistCm: waists.length < 2 ? null : { first: waists[0]!, last: waists.at(-1)! },
        plan,
      },
    };
  }

  /** The target in force when the range starts, then each change inside it (014/FR-006). */
  async #targetsOf(memberId: string, { from, to }: EvolutionRange): Promise<RecordedTarget[]> {
    const before = await this.#targets.upTo(memberId, LocalDayMath.shift(from, -1));
    const changes = await this.#targets.between(memberId, from, to);
    return [...(before === null ? [] : [before]), ...changes];
  }

  async #marks(
    memberId: string,
    range: EvolutionRange,
    trend: WeightTrend,
    goal: WeightGoal | null,
  ): Promise<EvolutionMark[]> {
    const { from, to } = range;
    const notes = await this.#store.notes(memberId, from, to);
    const targets = await this.#targetsOf(memberId, range);
    const reached = goal === null ? null : trend.reached(goal.weightKg, goal.setOn);
    const marks: EvolutionMark[] = [
      ...targets.flatMap((target, index): EvolutionMark[] => (target.effectiveDay < from ? [] : [{
        kind: 'target',
        localDay: target.effectiveDay,
        calories: target.calories,
        previousCalories: targets[index - 1]?.calories ?? null,
      }])),
      ...(goal === null || reached === null || reached.localDay < from ? [] : [{
        kind: 'weight-goal' as const, localDay: reached.localDay, weightKg: goal.weightKg,
      }]),
      ...notes.map((note) => ({ kind: 'note' as const, ...note })),
    ];
    return marks.sort((first, second) => first.localDay.localeCompare(second.localDay));
  }

  static #lastEnded(to: string, today: string): string {
    return to < today ? to : LocalDayMath.shift(today, -1);
  }

  static #amounts({
    calories, protein, carbohydrate, fat,
  }: RecordedTarget): MacroAmounts {
    return {
      calories, protein, carbohydrate, fat,
    };
  }

  /** Vitamins and minerals always have a line; fiber has one when a food had the value. */
  static #nutrients(
    sources: readonly NutrientSource[],
    entries: number,
    loggedDays: number,
    person: Parameters<typeof NutrientReference.of>[1],
  ): NutrientEvolution[] {
    if (entries === 0) {
      return [];
    }
    return micronutrients.flatMap((key) => {
      const given = sources.filter((source) => source.key === key);
      const known = given.reduce((sum, source) => sum + source.known, 0);
      if (key === 'fiber' && known === 0) {
        return [];
      }
      const total = given.reduce((sum, source) => sum + source.total, 0);
      return [{
        key,
        unit: NutrientUnit.of(key) as string,
        mean: known === 0 ? null : Rounding.halfAwayFromZero(total / loggedDays, 3),
        known,
        foods: entries,
        reference: NutrientReference.of(key, person),
        sources: given.filter((source) => source.total > 0).slice(0, sourcesShown)
          .map((source) => ({
            name: source.name, total: Rounding.halfAwayFromZero(source.total, 3),
          })),
      }];
    });
  }

  /** The daily reference of one member for each vitamin and mineral, and fiber (029/FR-008). */
  async reference(memberId: string, today: string): Promise<{
    amounts: Record<string, number>; missing: readonly string[];
  }> {
    const profile = await this.#member.profile(memberId);
    const person = {
      sex: profile.biologicalSex,
      ageYears: profile.birthDay === null
        ? null
        : LocalDayMath.completedYears(profile.birthDay, today),
    };
    return {
      amounts: Object.fromEntries(micronutrients.flatMap((key) => {
        const reference = NutrientReference.of(key, person);
        return reference === null ? [] : [[key, reference.amount]];
      })),
      missing: NutritionEvolution.#missing(person),
    };
  }

  static #missing({ sex, ageYears }: Parameters<typeof NutrientReference.of>[1]): string[] {
    return [
      ...(sex === 'male' || sex === 'female' ? [] : ['biologicalSex']),
      ...(ageYears === null ? ['dateOfBirth'] : []),
      ...(ageYears !== null && ageYears < 9 ? ['age'] : []),
    ];
  }
}
