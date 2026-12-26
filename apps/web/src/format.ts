/**
 * pt-BR number and day formatting for the customer area (011/FR-002). One module owns the
 * locale so a future account-language switch changes a single place.
 */
const numberCache = new Map<number, Intl.NumberFormat>();

function formatter(fractionDigits: number): Intl.NumberFormat {
  const cached = numberCache.get(fractionDigits);
  if (cached) {
    return cached;
  }
  const created = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  numberCache.set(fractionDigits, created);
  return created;
}

/** `1359.0` → `1359,0`. */
export function formatNumber(value: number, fractionDigits = 1): string {
  return formatter(fractionDigits).format(value);
}

/** `45.1` → `45,1 kg`. */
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

/** English text formatting, for the screens written after decision 0027. */
export class EnglishFormat {
  static readonly #day = { day: 'numeric', month: 'short', year: 'numeric' } as const;

  static number(value: number, fractionDigits = 1): string {
    return value.toLocaleString('en-GB', {
      minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits,
    });
  }

  /** `45.1` → `45.1 kg`. */
  static kg(value: number): string {
    return `${EnglishFormat.number(value)} kg`;
  }

  /** `7.5` → `7.5`, and `8` → `8`. */
  static hours(value: number): string {
    return value.toLocaleString('en-GB');
  }

  /** The day of a moment where the reader is: `19 Dec 2026`, with no doubt about the month. */
  static date(moment: Date): string {
    return moment.toLocaleDateString('en-GB', EnglishFormat.#day);
  }

  /** An ISO day, the same everywhere. */
  static day(isoDay: string): string {
    return new Date(`${isoDay}T00:00:00Z`)
      .toLocaleDateString('en-GB', { ...EnglishFormat.#day, timeZone: 'UTC' });
  }

  static moment(moment: Date): string {
    return moment.toLocaleString('en-GB', { ...EnglishFormat.#day, hour: '2-digit', minute: '2-digit' });
  }
}

/** The day of a moment where the reader is: `24/12/2026`. */
export function formatDate(moment: Date): string {
  return moment.toLocaleDateString('pt-BR');
}

/** An ISO day (`2026-12-12`) rendered as the member reads it: `12/12/2026`. */
export function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-');
  if (!year || !month || !day) {
    return isoDay;
  }
  return `${day}/${month}/${year}`;
}
