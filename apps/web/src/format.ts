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

/** An ISO day (`2026-12-12`) rendered as the member reads it: `12/12/2026`. */
export function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-');
  if (!year || !month || !day) {
    return isoDay;
  }
  return `${day}/${month}/${year}`;
}
