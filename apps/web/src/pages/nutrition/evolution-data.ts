import type {
  EvolutionMark, EvolutionView, LabResult, ProgressList, PhotoAngle,
} from '@x-nurse/contracts';
import { dayText, shiftDay } from './amounts';
import { say } from '../../say';

export type Point = { day: string; value: number };

export const dayCount = (from: string, to: string): number => (
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
);

/** The latest point up to a day. */
export const pointAt = (points: readonly Point[], day: string): Point | undefined => (
  points.filter((point) => point.day <= day).at(-1)
);

export type Reading = { now: Point; before: Point | null };

/** The value on a day, and the record before it (029/FR-053). */
export function readingAt(points: readonly Point[], day: string): Reading | null {
  const known = points.filter((point) => point.day <= day);
  const now = known.at(-1);
  return now === undefined ? null : { now, before: known.at(-2) ?? null };
}

export type Answer =
  | { kind: 'none' }
  | { kind: 'one'; weight: Point }
  | {
    kind: 'change';
    first: number;
    last: number;
    changeKg: number;
    spanDays: number;
    /** `leftKg` is 0 once the target was reached, also when the weight went past it. */
    goal: { weightKg: number; leftKg: number } | null;
  };

/** What the period says about the weight, or what is still missing to say it (029/FR-050). */
export function answerOf({ summary, weights, weightGoal }: EvolutionView): Answer {
  const only = weights.at(-1);
  if (only === undefined) {
    return { kind: 'none' };
  }
  if (summary.weight === null) {
    return { kind: 'one', weight: { day: only.localDay, value: only.weightKg } };
  }
  const { changeKg, spanDays } = summary.weight;
  const [first, last] = [summary.weight.first.weightKg, summary.weight.last.weightKg];
  const goalOf = (weightKg: number) => {
    const left = Math.round(Math.abs(last - weightKg) * 10) / 10;
    const passed = (first - weightKg) * (last - weightKg) < 0;
    return { weightKg, leftKg: passed ? 0 : left };
  };
  return {
    kind: 'change',
    first,
    last,
    changeKg,
    spanDays,
    goal: weightGoal === null ? null : goalOf(weightGoal.weightKg),
  };
}

export const shortDay = (day: string): string => dayText(day, { day: '2-digit', month: '2-digit' });

/** Round axis values that hold the data, from three to six of them. */
export function axisTicks(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) * 0.1 || 1;
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough) as number;
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  return Array.from({ length: last - first + 1 }, (_unused, index) => (
    Number(((first + index) * step).toPrecision(12))
  ));
}

/** Evenly spaced days for the axis, the first and the last included. */
export function axisDays(from: string, to: string, most: number): string[] {
  const last = dayCount(from, to) - 1;
  const count = Math.min(most, last + 1);
  return count === 1 ? [from] : Array.from({ length: count }, (_unused, index) => (
    shiftDay(from, Math.round((index * last) / (count - 1)))
  ));
}

export type Photo = {
  id: string; day: string; weightKg: number; angle: PhotoAngle; url: string;
};

export const photosOf = (progress: ProgressList | undefined): Photo[] => (
  (progress?.records ?? []).flatMap((record) => record.photos.map((photo) => ({
    id: photo.id, day: record.day, weightKg: record.weightKg, angle: photo.angle, url: photo.url,
  }))).sort((first, second) => first.day.localeCompare(second.day))
);

/**
 * The first photo of the range and the latest one up to the chosen day. A range with no photo
 * looks at the whole history up to that day.
 */
export function photoPair(photos: readonly Photo[], from: string, chosen: string): Photo[] {
  const known = photos.filter(({ day }) => day <= chosen);
  const within = known.filter(({ day }) => day >= from);
  const source = within.length > 1 ? within : known;
  return source.length < 2 ? [...source] : [source[0]!, source.at(-1)!];
}

/** A lab value as a number, or null for a text such as "< 0,5" or "negativo". */
export function labNumber(value: string): number | null {
  return /^\d+([.,]\d+)?$/u.test(value.trim()) ? Number(value.trim().replace(',', '.')) : null;
}

export type LabSeries = {
  key: string;
  analyte: string;
  unit: string;
  values: { day: string; text: string }[];
  points: Point[];
};

/** One series for each analyte and unit: two units are never joined (014/FR-025). */
export function labSeries(results: readonly LabResult[], from: string, to: string): LabSeries[] {
  const series = new Map<string, LabSeries>();
  results
    .filter(({ collectedOn }) => collectedOn >= from && collectedOn <= to)
    .sort((first, second) => first.collectedOn.localeCompare(second.collectedOn))
    .forEach((result) => result.values.forEach(({ analyte, unit, value }) => {
      const key = `${analyte.trim().toLocaleLowerCase('pt-BR')} ${unit.trim()}`;
      const one = series.get(key) ?? {
        key, analyte: analyte.trim(), unit: unit.trim(), values: [], points: [],
      };
      const number = labNumber(value);
      one.values.push({ day: result.collectedOn, text: value });
      if (number !== null) {
        one.points.push({ day: result.collectedOn, value: number });
      }
      series.set(key, one);
    }));
  return [...series.values()].sort((first, second) => (
    first.analyte.localeCompare(second.analyte, 'pt-BR') || first.unit.localeCompare(second.unit)
  ));
}

export type Mark = EvolutionMark
| { kind: 'photo'; localDay: string; count: number }
| { kind: 'lab'; localDay: string; count: number };

/** Photos and lab results of 012 join the marks nutrition keeps (014/FR-026). */
export function marksOf(
  view: EvolutionView,
  photos: readonly Photo[],
  results: readonly LabResult[],
): Mark[] {
  const { from, to } = view.summary;
  const daily = (kind: 'photo' | 'lab', days: readonly string[]): Mark[] => (
    [...new Set(days)].filter((day) => day >= from && day <= to).map((localDay) => ({
      kind, localDay, count: days.filter((day) => day === localDay).length,
    }))
  );
  return [
    ...view.marks,
    ...daily('photo', photos.map(({ day }) => day)),
    ...daily('lab', results.map(({ collectedOn }) => collectedOn)),
  ].sort((first, second) => first.localDay.localeCompare(second.localDay));
}

export type DayStatus = 'inside' | 'outside' | 'open' | 'logged' | 'gap';

/** 90% to 110% of the energy target is inside; today is open until it ends (014/FR-023). */
export function dayStatus(day: EvolutionView['days'][number], today: string): DayStatus {
  const { intake, target } = day;
  if (intake === null) {
    return 'gap';
  }
  if (target === null || target.calories <= 0) {
    return 'logged';
  }
  if (day.localDay >= today) {
    return 'open';
  }
  const share = intake.calories / target.calories;
  return share >= 0.9 && share <= 1.1 ? 'inside' : 'outside';
}

const csvNumber = (value: number | null | undefined): string => (
  value === null || value === undefined ? '' : String(value).replace('.', ',')
);

/** One line for each logged day, in the format a Brazilian spreadsheet opens (014/FR-029). */
export function evolutionCsv(view: EvolutionView): string {
  const weights = new Map(view.weights.map((point) => [point.localDay, point.weightKg]));
  const lines = view.days.flatMap((day) => (day.intake === null ? [] : [[
    day.localDay,
    ...[
      day.intake.calories, day.intake.protein, day.intake.carbohydrate, day.intake.fat,
      day.target?.calories, day.waterMl, weights.get(day.localDay),
    ].map(csvNumber),
  ].join(';')]));
  const header = say('dia;energia_kcal;proteina_g;carboidrato_g;gordura_g;meta_kcal;agua_ml;peso_kg');
  return `\uFEFF${[header, ...lines].join('\r\n')}\r\n`;
}
