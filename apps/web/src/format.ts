/* eslint-disable max-classes-per-file -- locale formatters stay beside the shell selector */
import { LocaleChoice, type Locale } from '@x-nurse/i18n';

/**
 * Number and day formatting for the customer area (011/FR-002, 032/FR-003). The active
 * locale is the one the shell selector chose.
 */
export default class FormatLocale {
  static #locale: Locale = 'pt';

  static set(locale: Locale): void {
    FormatLocale.#locale = locale;
  }

  static current(): Locale {
    return FormatLocale.#locale;
  }

  static tag(): string {
    return LocaleChoice.intl(FormatLocale.#locale);
  }
}

const numberCache = new Map<string, Intl.NumberFormat>();

function formatter(fractionDigits: number): Intl.NumberFormat {
  const key = `${FormatLocale.tag()}:${fractionDigits}`;
  const cached = numberCache.get(key);
  if (cached) {
    return cached;
  }
  const created = new Intl.NumberFormat(FormatLocale.tag(), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  numberCache.set(key, created);
  return created;
}

/** `1359.0` → `1359,0` in Portuguese and `1,359.0` in English. */
export function formatNumber(value: number, fractionDigits = 1): string {
  return formatter(fractionDigits).format(value);
}

/** `45.1` → `45,1 kg` or `45.1 kg`. */
export function formatKg(value: number, fractionDigits = 1): string {
  return `${formatNumber(value, fractionDigits)} kg`;
}

/**
 * A secondary nutrient (011/AC-001.1): small masses keep enough digits to never read as
 * zero — `0.002` → `0,002`, `0.06` → `0,06`, `1.25` → `1,3`.
 */
export function formatNutrient(value: number): string {
  if (value > 0 && value < 0.01) {
    return formatNumber(value, 3);
  }
  if (value > 0 && value < 1) {
    return formatNumber(value, 2);
  }
  return formatNumber(value, 1);
}

const day = { day: 'numeric', month: 'short', year: 'numeric' } as const;

/** Date formatting that follows the active locale. Kept as EnglishFormat for existing screens. */
export class EnglishFormat {
  static number(value: number, fractionDigits = 1): string {
    return value.toLocaleString(FormatLocale.tag(), {
      minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits,
    });
  }

  static kg(value: number): string {
    return `${EnglishFormat.number(value)} kg`;
  }

  static hours(value: number): string {
    return value.toLocaleString(FormatLocale.tag());
  }

  static date(moment: Date): string {
    return moment.toLocaleDateString(FormatLocale.tag(), day);
  }

  static day(isoDay: string): string {
    return new Date(`${isoDay}T00:00:00Z`)
      .toLocaleDateString(FormatLocale.tag(), { ...day, timeZone: 'UTC' });
  }

  static moment(moment: Date): string {
    return moment.toLocaleString(FormatLocale.tag(), { ...day, hour: '2-digit', minute: '2-digit' });
  }
}

/** The day of a moment where the reader is (032/FR-003). */
export function formatDate(moment: Date): string {
  if (FormatLocale.current() === 'en') {
    return EnglishFormat.date(moment);
  }
  return moment.toLocaleDateString('pt-BR');
}

/** An ISO day (`2026-12-12`) rendered as the member reads it. */
export function formatDay(isoDay: string): string {
  const [year, month, dayPart] = isoDay.split('-');
  if (!year || !month || !dayPart) {
    return isoDay;
  }
  if (FormatLocale.current() === 'en') {
    return EnglishFormat.day(isoDay);
  }
  return `${dayPart}/${month}/${year}`;
}

export { FormatLocale };
