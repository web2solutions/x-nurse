import {
  ActivityFactor,
  BodyFatReport,
  DailyTarget,
  DiaryAccessPolicy,
  LocalDayMath,
  Measurement,
  MifflinStJeor,
  NutritionLogRedactor,
  nutrientKeys,
  type BiologicalSex,
  type BodyFatResult,
  type FactorSettings,
  type MeasurementField,
  type MeasurementPatch,
  type NutritionGoal,
  type NutrientKey,
  type ProfileActivity,
  type TargetResult,
} from '@x-nurse/domain';

/** Re-exported for the api serializers and test seeds; the api never imports the domain. */
export { Food } from '@x-nurse/domain';
export type { MeasurementPatch, NutritionGoal, NutrientKey } from '@x-nurse/domain';

/** The profile inputs the target and the body-fat formulas read (008/FR-005, FR-006). */
export type NutritionProfileView = {
  readonly biologicalSex: BiologicalSex | null;
  readonly birthDay: string | null;
  readonly heightCm: number | null;
  readonly activity: ProfileActivity | null;
};

/** The resolved settings view: the factor follows the profile until edited (008/FR-006). */
export type NutritionSettingsView = {
  readonly factor: number;
  readonly factorEdited: boolean;
  readonly goal: NutritionGoal;
  readonly adjustmentKcal: number;
  readonly proteinRatePerKg: number;
  readonly fatShare: number;
};

/** The stored settings row, as the store answers it. */
export type NutritionSettingsRecord = {
  readonly factor: number;
  readonly factorEdited: boolean;
  readonly goal: NutritionGoal;
  readonly adjustmentKcal: number;
  readonly proteinRatePerKg: number;
  readonly fatShare: number;
};

/** The settings patch of the PUT route; every key is optional. */
export type NutritionSettingsPatch = {
  /** Null follows the activity level again. */
  readonly factor?: number | null;
  readonly goal?: NutritionGoal;
  readonly adjustmentKcal?: number;
  readonly proteinRatePerKg?: number;
  readonly fatShare?: number;
};

/** One measurement day: the ten fields plus the manual body-fat reading. */
export type MeasurementRecordView = {
  readonly localDay: string;
  readonly values: Readonly<Record<MeasurementField, number | null>>;
  readonly manualBodyFatPercent: number | null;
};

/** The measurement save input; absent keys leave the stored value untouched. */
export type MeasurementSaveValues = {
  readonly values: MeasurementPatch;
  readonly manualBodyFatPercent?: number | null;
};

export type MeasurementSaveOutcome =
  | { readonly status: 'ok'; readonly view: MeasurementRecordView; readonly recordId: string }
  | { readonly status: 'refused'; readonly fields: readonly string[] };

export type SettingsOutcome =
  | { readonly status: 'ok'; readonly settings: NutritionSettingsView }
  | { readonly status: 'refused'; readonly reason: string };

/** The target answer: the computed macros or the missing inputs (008/FR-005, FR-007). */
export type TargetComputation = {
  readonly settings: NutritionSettingsView;
  readonly profile: NutritionProfileView;
  readonly weightKg: number | null;
  /** The local day of the weight record the target used. Profile weight is not a source. */
  readonly weightDay: string | null;
  readonly weightSource: WeightReading['source'] | null;
  readonly basalRate: number | null;
  readonly missing: readonly string[];
  readonly target: TargetResult | null;
};

export type PreviewOutcome =
  | { readonly status: 'ok'; readonly view: TargetComputation }
  | { readonly status: 'refused'; readonly reason: string };

export interface NutritionProfilePort {
  read(memberId: string): Promise<NutritionProfileView>;
  save(memberId: string, profile: NutritionProfileView): Promise<void>;
}

export interface NutritionSettingsPort {
  read(memberId: string): Promise<NutritionSettingsRecord | null>;
  save(memberId: string, record: NutritionSettingsRecord): Promise<void>;
}

export interface NutritionMeasurementPort {
  read(memberId: string, localDay: string): Promise<{
    values: MeasurementPatch;
    manualBodyFatPercent: number | null;
  } | null>;
  save(memberId: string, localDay: string, record: {
    values: MeasurementPatch;
    manualBodyFatPercent: number | null;
  }): Promise<void>;
}

/** A weight record, its day, and where the member recorded it (014/FR-007). */
export type WeightReading = {
  readonly weightKg: number;
  readonly localDay: string;
  readonly source: 'training' | 'progress';
};

export interface NutritionWeightPort {
  /** The latest record up to the day, from training or from progress (014/FR-007). */
  latestReading(memberId: string, localDay: string): Promise<WeightReading | null>;
}

/** Who may write a diary: only the member themselves, on their own account. */
export function diaryWriteAllowed(memberId: string, target: string): boolean {
  return DiaryAccessPolicy.canWriteDiary(
    { kind: 'member', memberId },
    { memberId: target, hasAccount: true, shareWithOwner: false },
  );
}

/** Who may read a shared diary: the group owner, only while the share flag is on. */
export function diaryOwnerReadAllowed(shareWithOwner: boolean): boolean {
  return DiaryAccessPolicy.canReadDiary(
    { kind: 'owner' },
    { memberId: 'target', hasAccount: true, shareWithOwner },
  );
}

/** The nutrient key of a confirm or estimate call, or null for an unknown field. */
export function nutritionNutrientKey(field: string): NutrientKey | null {
  return (nutrientKeys as readonly string[]).includes(field) ? field as NutrientKey : null;
}

/** The redacted log lines of 008/FR-015: the action and the record id, nothing else. */
export function diaryEntryLoggedLine(entryId: string): Record<string, string> {
  return NutritionLogRedactor.diaryEntryLogged(entryId);
}

export function measurementSavedLine(recordId: string): Record<string, string> {
  return NutritionLogRedactor.measurementSaved(recordId);
}

/**
 * The member-side nutrition composition of 008 (T-018, T-019): resolves the settings
 * against the profile, computes the Mifflin target, merges measurement days, and runs
 * the body-fat formulas. The api wires the Postgres stores onto these ports; nothing
 * here knows HTTP.
 */
export default class NutritionMember {
  readonly #profiles: NutritionProfilePort;

  readonly #settings: NutritionSettingsPort;

  readonly #measurements: NutritionMeasurementPort;

  readonly #weights: NutritionWeightPort;

  constructor(deps: {
    profiles: NutritionProfilePort;
    settings: NutritionSettingsPort;
    measurements: NutritionMeasurementPort;
    weights: NutritionWeightPort;
  }) {
    this.#profiles = deps.profiles;
    this.#settings = deps.settings;
    this.#measurements = deps.measurements;
    this.#weights = deps.weights;
  }

  async profile(memberId: string): Promise<NutritionProfileView> {
    return this.#profiles.read(memberId);
  }

  async saveProfile(memberId: string, input: NutritionProfileView): Promise<NutritionProfileView> {
    await this.#profiles.save(memberId, input);
    return input;
  }

  async settings(memberId: string): Promise<NutritionSettingsView> {
    const stored = await this.#settings.read(memberId);
    const profile = await this.#profiles.read(memberId);
    return NutritionMember.resolve(stored, profile);
  }

  async updateSettings(memberId: string, patch: NutritionSettingsPatch): Promise<SettingsOutcome> {
    const outcome = await this.#changed(memberId, patch);
    if (outcome.status === 'ok') {
      await this.#settings.save(memberId, outcome.settings);
    }
    return outcome;
  }

  /** The target of settings the member has not saved; it stores nothing (014/FR-040). */
  async preview(
    memberId: string,
    localDay: string,
    patch: NutritionSettingsPatch,
  ): Promise<PreviewOutcome> {
    const outcome = await this.#changed(memberId, patch);
    return outcome.status === 'ok'
      ? { status: 'ok', view: await this.#compute(memberId, localDay, outcome.settings) }
      : outcome;
  }

  async #changed(memberId: string, patch: NutritionSettingsPatch): Promise<SettingsOutcome> {
    const stored = await this.#settings.read(memberId);
    const profile = await this.#profiles.read(memberId);
    // A goal choice resets its preset defaults; the individual edits of the same
    // patch override them (008/AC-006.1, AC-007.3).
    let settings: TargetSettingsInput;
    if (patch.goal !== undefined) {
      settings = DailyTarget.settingsForGoal(patch.goal);
    } else if (stored === null) {
      settings = DailyTarget.settingsForGoal('maintain');
    } else {
      settings = {
        goal: stored.goal,
        adjustmentKcal: stored.adjustmentKcal,
        proteinRatePerKg: stored.proteinRatePerKg,
        fatShare: stored.fatShare,
      };
    }
    if (patch.adjustmentKcal !== undefined) {
      settings = DailyTarget.editAdjustment(settings, patch.adjustmentKcal);
    }
    if (patch.proteinRatePerKg !== undefined) {
      settings = DailyTarget.editProteinRate(settings, patch.proteinRatePerKg);
    }
    if (patch.fatShare !== undefined) {
      settings = DailyTarget.editFatShare(settings, patch.fatShare);
    }
    let factor: FactorSettings;
    if (patch.factor === null) {
      factor = ActivityFactor.forProfile(profile.activity ?? 'sedentary', null);
    } else if (patch.factor !== undefined) {
      const edit = ActivityFactor.edit(patch.factor);
      if (!edit.ok) {
        return { status: 'refused', reason: edit.reason };
      }
      factor = edit.settings;
    } else {
      const storedFactor = stored === null
        ? null
        : { factor: stored.factor, edited: stored.factorEdited };
      factor = ActivityFactor.forProfile(profile.activity ?? 'sedentary', storedFactor);
    }
    const record: NutritionSettingsRecord = {
      factor: factor.factor,
      factorEdited: factor.edited,
      goal: settings.goal,
      adjustmentKcal: settings.adjustmentKcal,
      proteinRatePerKg: settings.proteinRatePerKg,
      fatShare: settings.fatShare,
    };
    return { status: 'ok', settings: record };
  }

  /** The basal rate and the computed macros, or the missing inputs (008/AC-005.2). */
  async target(memberId: string, localDay: string): Promise<TargetComputation> {
    return this.#compute(memberId, localDay, await this.settings(memberId));
  }

  async #compute(
    memberId: string,
    localDay: string,
    settings: NutritionSettingsView,
  ): Promise<TargetComputation> {
    const profile = await this.#profiles.read(memberId);
    const reading = await this.#weights.latestReading(memberId, localDay);
    const weightKg = reading?.weightKg ?? null;
    const weightDay = reading?.localDay ?? null;
    const weightSource = reading?.source ?? null;
    const basal = MifflinStJeor.basalRate({
      biologicalSex: profile.biologicalSex ?? 'other',
      birthDay: profile.birthDay,
      heightCm: profile.heightCm,
      weightKg,
      localDay,
    });
    if (!basal.ok) {
      return {
        settings,
        profile,
        weightKg,
        weightDay,
        weightSource,
        basalRate: null,
        missing: basal.missing,
        target: null,
      };
    }
    const computed = DailyTarget.compute({
      basalRate: basal.rate,
      factor: settings.factor,
      settings: {
        goal: settings.goal,
        adjustmentKcal: settings.adjustmentKcal,
        proteinRatePerKg: settings.proteinRatePerKg,
        fatShare: settings.fatShare,
      },
      weightKg: weightKg as number,
    });
    return {
      settings,
      profile,
      weightKg,
      weightDay,
      weightSource,
      basalRate: basal.rate,
      missing: [],
      target: computed,
    };
  }

  async weight(memberId: string, localDay: string): Promise<WeightReading | null> {
    return this.#weights.latestReading(memberId, localDay);
  }

  async measurement(memberId: string, localDay: string): Promise<MeasurementRecordView> {
    const record = await this.#measurements.read(memberId, localDay);
    const values = Measurement.restore(memberId, localDay, record?.values ?? {}).values();
    return {
      localDay,
      values,
      manualBodyFatPercent: record?.manualBodyFatPercent ?? null,
    };
  }

  /** One row per member per local day; a refused value changes nothing (008/AC-009.2). */
  async saveMeasurement(
    memberId: string,
    localDay: string,
    input: MeasurementSaveValues,
  ): Promise<MeasurementSaveOutcome> {
    const existing = await this.#measurements.read(memberId, localDay);
    const restored = Measurement.restore(memberId, localDay, existing?.values ?? {});
    const saved = restored.save(input.values);
    if (!saved.ok) {
      return { status: 'refused', fields: saved.refused };
    }
    const manual = input.manualBodyFatPercent === undefined
      ? existing?.manualBodyFatPercent ?? null
      : input.manualBodyFatPercent;
    await this.#measurements.save(memberId, localDay, {
      values: saved.measurement.values(),
      manualBodyFatPercent: manual,
    });
    return {
      status: 'ok',
      view: {
        localDay,
        values: saved.measurement.values(),
        manualBodyFatPercent: manual,
      },
      recordId: `${memberId}:${localDay}`,
    };
  }

  /** Every body-fat formula whose inputs exist, each labeled (008/FR-008). */
  async bodyFat(memberId: string, localDay: string): Promise<{ results: BodyFatResult[] }> {
    const profile = await this.#profiles.read(memberId);
    const weightKg = (await this.#weights.latestReading(memberId, localDay))?.weightKg ?? null;
    const measurement = await this.#measurements.read(memberId, localDay);
    return {
      results: NutritionMember.bodyFatResults({
        profile,
        localDay,
        weightKg,
        values: measurement?.values ?? {},
        manualPercent: measurement?.manualBodyFatPercent ?? null,
      }),
    };
  }

  /** The results of one measurement day from values already read. */
  static bodyFatResults(input: {
    readonly profile: NutritionProfileView;
    readonly localDay: string;
    readonly weightKg: number | null;
    readonly values: MeasurementPatch;
    readonly manualPercent: number | null;
  }): BodyFatResult[] {
    const { profile, localDay } = input;
    return BodyFatReport.results({
      ...Measurement.restore('', localDay, input.values).values(),
      sex: profile.biologicalSex ?? 'other',
      ageYears: profile.birthDay === null
        ? null
        : LocalDayMath.completedYears(profile.birthDay, localDay),
      heightCm: profile.heightCm,
      weightKg: input.weightKg,
      manualPercent: input.manualPercent,
    });
  }

  /** The resolved settings: the stored row wins, else the maintain defaults (008/FR-007). */
  static resolve(
    stored: NutritionSettingsRecord | null,
    profile: NutritionProfileView,
  ): NutritionSettingsView {
    const storedFactor = stored === null
      ? null
      : { factor: stored.factor, edited: stored.factorEdited };
    const factor = ActivityFactor.forProfile(profile.activity ?? 'sedentary', storedFactor);
    const target = stored === null
      ? DailyTarget.settingsForGoal('maintain')
      : {
        goal: stored.goal,
        adjustmentKcal: stored.adjustmentKcal,
        proteinRatePerKg: stored.proteinRatePerKg,
        fatShare: stored.fatShare,
      };
    return {
      factor: factor.factor,
      factorEdited: factor.edited,
      goal: target.goal,
      adjustmentKcal: target.adjustmentKcal,
      proteinRatePerKg: target.proteinRatePerKg,
      fatShare: target.fatShare,
    };
  }
}

type TargetSettingsInput = {
  goal: NutritionGoal;
  adjustmentKcal: number;
  proteinRatePerKg: number;
  fatShare: number;
};
