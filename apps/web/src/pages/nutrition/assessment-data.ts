import type {
  MeasurementSaveInput, ProfileView, SettingsPatchInput, SettingsView, TargetView,
} from '@x-nurse/contracts';
import { plateShares, type Macro } from './amounts';
import { spokenTree } from '../../say';

export type MeasureField = keyof MeasurementSaveInput['values'];

export type Method = 'navy' | 'jp3' | 'jp7' | 'manual' | 'tape';

/** The formula of 008 section 8 that each method feeds; plain circumferences feed none. */
export const methodFormula: Record<Method, string | null> = {
  navy: 'us-navy', jp3: 'jackson-pollock-3', jp7: 'jackson-pollock-7', manual: 'manual', tape: null,
};

const sevenSites: readonly MeasureField[] = spokenTree([
  'chestMm', 'midaxillaryMm', 'tricepsMm', 'subscapularMm', 'abdomenMm', 'suprailiacMm', 'thighMm',
]);

/**
 * What a method measures on this member. Null when the formula exists for the male and the female
 * sex only and the member has neither recorded.
 */
export function fieldsOf(
  method: Method,
  sex: ProfileView['biologicalSex'],
): readonly MeasureField[] | null {
  if (method === 'manual') {
    return [];
  }
  if (method === 'tape') {
    return ['waistCm', 'hipCm', 'neckCm'];
  }
  if (sex !== 'male' && sex !== 'female') {
    return null;
  }
  if (method === 'jp7') {
    return sevenSites;
  }
  const fields: Record<'navy' | 'jp3', Record<'male' | 'female', readonly MeasureField[]>> = {
    navy: { male: ['waistCm', 'neckCm'], female: ['waistCm', 'neckCm', 'hipCm'] },
    jp3: {
      male: ['chestMm', 'abdomenMm', 'thighMm'], female: ['tricepsMm', 'suprailiacMm', 'thighMm'],
    },
  };
  return fields[method][sex];
}

/** What was typed, by field; an absent one keeps the recorded value. */
export type Typed<Field extends string> = Partial<Record<Field, string>>;

const numberOf = (text: string): number | null => (text.trim() === '' ? null : Number(text));

/** Only the fields that changed; an emptied one goes as null and clears the recorded value. */
export function measuresToSave(
  typed: Typed<MeasureField>,
  stored: Readonly<Record<string, number | null>>,
): MeasurementSaveInput['values'] {
  return Object.fromEntries(Object.entries(typed)
    .map(([field, text]) => [field, numberOf(text)] as const)
    .filter(([field, value]) => value !== (stored[field] ?? null)));
}

export type TargetField = 'factor' | 'adjustmentKcal' | 'proteinRatePerKg' | 'fatPercent';

export type TargetDraft = Typed<TargetField> & { goal?: SettingsView['goal'] };

export const percentOf = (share: number): number => Number((share * 100).toFixed(1));

/** The number a field shows before the member types. */
export function recordedText(settings: SettingsView, field: TargetField): string {
  return String(field === 'fatPercent' ? percentOf(settings.fatShare) : settings[field]);
}

/**
 * The change the member is trying, or null when nothing differs from what is recorded. A new goal
 * brings its own defaults, so there the typed numbers always go along (008/FR-007).
 */
export function settingsPatch(
  draft: TargetDraft,
  current: SettingsView,
): SettingsPatchInput | null {
  const newGoal = draft.goal !== undefined && draft.goal !== current.goal;
  const changed = (field: TargetField): number | undefined => {
    const text = draft[field];
    const same = text === undefined || text.trim() === ''
      || Number(text) === Number(recordedText(current, field));
    return same && !(newGoal && text !== undefined && text.trim() !== '') ? undefined : Number(text);
  };
  const factor = changed('factor');
  const adjustmentKcal = changed('adjustmentKcal');
  const proteinRatePerKg = changed('proteinRatePerKg');
  const fatPercent = changed('fatPercent');
  const patch: SettingsPatchInput = {
    ...(newGoal ? { goal: draft.goal } : {}),
    ...(factor === undefined ? {} : { factor }),
    ...(adjustmentKcal === undefined ? {} : { adjustmentKcal }),
    ...(proteinRatePerKg === undefined ? {} : { proteinRatePerKg }),
    ...(fatPercent === undefined ? {} : { fatShare: fatPercent / 100 }),
  };
  return Object.keys(patch).length === 0 ? null : patch;
}

type Target = NonNullable<TargetView['target']>;

/** The grams of a target by macronutrient, with the part of its energy each one gives. */
export function macrosOf(target: Target): { macro: Macro; grams: number; share: number }[] {
  const grams: Record<Macro, number> = {
    protein: target.proteinGrams, carbohydrate: target.carbohydrateGrams, fat: target.fatGrams,
  };
  const shares = plateShares(grams);
  return (['protein', 'carbohydrate', 'fat'] as const).map((macro) => ({
    macro, grams: grams[macro], share: shares[macro],
  }));
}

/** Adds a suggestion to a text once; a text that already names it stays as it is. */
export function withSuggestion(text: string, suggestion: string): string {
  // Whole words: "leiteiro" does not name "Leite".
  const words = (value: string) => ` ${value.toLocaleLowerCase('pt-BR').split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
  if (words(text).includes(words(suggestion))) {
    return text;
  }
  const clean = text.trimEnd();
  return clean === '' ? suggestion : `${clean}, ${suggestion}`;
}
