import type { ProtocolFrequency } from './protocol-calendar';
import BackendError from './backend-error';

/**
 * 001/FR-026: a free-text protocol description becomes a proposal in process. The
 * health text never leaves the process — there is no outside model — and the proposal
 * is never saved on its own (001/NFR-004); only the person's confirmation writes
 * anything, and it writes the confirmed fields, not the text.
 *
 * The parse is deliberately rule-based and English-only (decision 0027). It proposes
 * what it can prove from the text and lists the rest as ambiguities.
 */

export type Proposal = {
  saved: false;
  dose: string | null;
  unit: string | null;
  frequency: ProtocolFrequency | null;
  /** The N of every_n_days; null for every other frequency. */
  intervalDays: number | null;
  /** Weekday numbers (0 = Sunday) for weekly-style frequencies. */
  weekdays: number[];
  /** The first proposed dose time, HH:mm. */
  time: string | null;
  ambiguities: string[];
};

export const dosePattern = /\d+(?:[.,]\d+)?\s?(?:mcg|mg|g|ml)/giu;

/** The complete callback exists so the caller proves the text stays in process;
 * it must never be invoked. */
type Outbound = { complete: (prompt: string) => string };

const dayNames: ReadonlyArray<readonly [string, number]> = [
  ['sunday', 0], ['monday', 1], ['tuesday', 2], ['wednesday', 3],
  ['thursday', 4], ['friday', 5], ['saturday', 6],
];

const wordNumbers: Readonly<Record<string, number>> = {
  two: 2, three: 3, four: 4, five: 5, six: 6,
};

type FrequencyMatch = { frequency: ProtocolFrequency; intervalDays: number | null };

const frequencyRules: ReadonlyArray<readonly [RegExp, FrequencyMatch]> = [
  [/\b(?:twice|two times|2\s?x)\s+a\s+day\b|\btwice daily\b/iu, { frequency: 'twice_a_day', intervalDays: null }],
  [/\b(?:once|1\s?x)\s+a\s+day\b|\bevery day\b|\bdaily\b|\beach day\b/iu, { frequency: 'daily', intervalDays: null }],
  [/\bonce\s+a\s+week\b|\bweekly\b|\bevery week\b/iu, { frequency: 'weekly', intervalDays: null }],
  [/\bevery (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/iu, { frequency: 'weekly', intervalDays: null }],
  [/\bevery (?:two|2) weeks?\b|\bbi-?weekly\b|\bfortnightly\b/iu, { frequency: 'every_two_weeks', intervalDays: null }],
  [/\bevery other day\b|\balternate days\b|\bevery (?:two|2) days\b/iu, { frequency: 'alternate_days', intervalDays: null }],
  [/\bas needed\b|\bwhen needed\b/iu, { frequency: 'as_needed', intervalDays: null }],
];

const perWeekRule = /\b(?:([2-6])|(?:two|three|four|five|six)(?=\s+times)|([2-6])\s?x)\s+(?:times?\s+)?(?:a|per)\s+week\b|\b(?:twice)\s+a\s+week\b/iu;

const everyNDaysRule = /\bevery (\d+) days?\b/iu;

const perWeekWordRule = /\b(two|three|four|five|six)\s+times\s+(?:a|per)\s+week\b/iu;

function findFrequency(lower: string): { matches: FrequencyMatch[] } {
  const matches = frequencyRules
    .filter(([pattern]) => pattern.test(lower))
    .map(([, match]) => match);
  const perWeek = perWeekRule.exec(lower);
  if (perWeek) {
    const n = perWeek[1] ?? perWeek[2] ?? (perWeek[0].startsWith('twice') ? '2' : null);
    const count = n ? Number(n) : wordNumbers[perWeekWordRule.exec(lower)?.[1] ?? ''] ?? null;
    if (count && count >= 2 && count <= 6) {
      matches.push({ frequency: `${count}_per_week` as ProtocolFrequency, intervalDays: null });
    }
  }
  const everyN = everyNDaysRule.exec(lower);
  if (everyN) {
    const n = Number(everyN[1]);
    if (n >= 1 && n <= 366) {
      matches.push({ frequency: 'every_n_days', intervalDays: n });
    }
  }
  return { matches };
}

function findWeekdays(lower: string): number[] {
  const found = dayNames.filter(([name]) => lower.includes(name)).map(([, day]) => day);
  return [...new Set(found)].sort((a, b) => a - b);
}

function toHour(
  hour: string,
  minute: string | undefined,
  meridiem: string | undefined,
): string | null {
  let h = Number(hour);
  const m = minute ?? '00';
  if (meridiem) {
    const pm = meridiem.toLowerCase() === 'pm';
    if (h < 12 && pm) {
      h += 12;
    }
    if (h === 12 && !pm) {
      h = 0;
    }
  }
  if (h > 23 || Number(m) > 59) {
    return null;
  }
  return `${String(h).padStart(2, '0')}:${m}`;
}

function findTimes(lower: string): string[] {
  const times = new Set<string>();
  const meridiem = /\b(?:at\s+)?(1\d|2[0-3]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/giu;
  const withMeridiem = [...lower.matchAll(meridiem)]
    .map((match) => toHour(match[1]!, match[2], match[3]))
    .filter((hour): hour is string => hour !== null);
  withMeridiem.forEach((hour) => times.add(hour));
  const clock = /\b([01]\d|2[0-3]):([0-5]\d)\b/gu;
  [...lower.matchAll(clock)]
    .map((match) => `${match[1]}:${match[2]}`)
    .forEach((time) => times.add(time));
  return [...times].sort();
}

export function interpretInProcess(text: string, outbound: Outbound): Proposal {
  if (typeof outbound.complete !== 'function') {
    throw new BackendError('internal', 'model.outside', 'health content is not sent to an outside model');
  }
  const lower = text.toLowerCase();
  const ambiguities: string[] = [];

  const amounts: string[] = lower.match(dosePattern) ?? [];
  const unique = amounts.filter((amount, index) => amounts.indexOf(amount) === index);
  const single = unique.length === 1 ? unique[0]! : null;
  if (unique.length > 1) {
    ambiguities.push('dose');
  }
  const unit = single?.match(/mcg|mg|g|ml/iu)?.[0]?.toLowerCase() ?? null;
  if (unit && !['mcg', 'mg'].includes(unit)) {
    ambiguities.push('unit');
  }

  const { matches } = findFrequency(lower);
  const distinct = new Map(matches.map((m) => [m.frequency, m]));
  let frequency: ProtocolFrequency | null = null;
  let intervalDays: number | null = null;
  if (distinct.size === 1) {
    const only = [...distinct.values()][0]!;
    frequency = only.frequency;
    intervalDays = only.intervalDays;
  } else if (distinct.size > 1) {
    ambiguities.push('frequency');
  }

  const times = findTimes(lower);
  if (times.length > 1) {
    ambiguities.push('time');
  }

  return {
    saved: false,
    dose: single ? (single.replace(/[^\d.,]/gu, '') || null) : null,
    unit,
    frequency,
    intervalDays,
    weekdays: findWeekdays(lower),
    time: times[0] ?? null,
    ambiguities: [...new Set(ambiguities)],
  };
}
