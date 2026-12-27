export type GuideScalar = string | number | null;

/** An amount in micrograms, with the unit it was published in. */
export type Dose = { mcg: number; unit: 'mcg' | 'mg'; raw: string };
export type DoseRange = { min: Dose; max: Dose; raw: string };

/** Number formatting with at most `digits` decimals. Follows the document language (032/FR-003). */
export function formatNumber(value: number, digits = 2): string {
  const tag = (typeof document === 'undefined' || !document.documentElement.lang.toLowerCase().startsWith('en'))
    ? 'pt-BR'
    : 'en-GB';
  return Number(value.toFixed(digits)).toLocaleString(tag);
}

/** Parses published amounts such as `100 mcg`, `1,5 mg` or `100 – 200 mcg`. */
export class DoseParser {
  static #amount = /(\d+(?:[.,]\d+)?)\s*(mcg|µg|ug|mg)\b/iu;

  static #range = /(\d+(?:[.,]\d+)?)\s*(mcg|µg|ug|mg)?\s*(?:–|-|a|to)\s*(\d+(?:[.,]\d+)?)\s*(mcg|µg|ug|mg)\b/iu;

  static #number(value: string): number {
    const text = value.trim();
    if (/^\d{1,3}(?:\.\d{3})+$/u.test(text)) return Number(text.replaceAll('.', ''));
    if (/^\d{1,3}(?:,\d{3})+$/u.test(text)) return Number(text.replaceAll(',', ''));
    return Number(text.replace(',', '.'));
  }

  static #unit(value: string): 'mcg' | 'mg' {
    return value.toLowerCase() === 'mg' ? 'mg' : 'mcg';
  }

  static dose(raw: GuideScalar | undefined): Dose | null {
    const text = String(raw ?? '');
    const match = text.match(DoseParser.#amount);
    if (!match) return null;
    const unit = DoseParser.#unit((match[2] ?? ''));
    const value = DoseParser.#number((match[1] ?? ''));
    if (!Number.isFinite(value) || value <= 0) return null;
    return { mcg: unit === 'mg' ? value * 1000 : value, unit, raw: match[0] };
  }

  static range(raw: GuideScalar | undefined): DoseRange | null {
    const text = String(raw ?? '');
    const match = text.match(DoseParser.#range);
    if (match) {
      const maxUnit = DoseParser.#unit((match[4] ?? ''));
      const minUnit = match[2] ? DoseParser.#unit(match[2]) : maxUnit;
      const min = DoseParser.#number((match[1] ?? '')) * (minUnit === 'mg' ? 1000 : 1);
      const max = DoseParser.#number((match[3] ?? '')) * (maxUnit === 'mg' ? 1000 : 1);
      if (min > 0 && max >= min) {
        return {
          min: { mcg: min, unit: minUnit, raw: `${match[1]} ${minUnit}` },
          max: { mcg: max, unit: maxUnit, raw: `${match[3]} ${maxUnit}` },
          raw: match[0],
        };
      }
    }
    const single = DoseParser.dose(text);
    return single ? { min: single, max: single, raw: single.raw } : null;
  }

  /** Human formatting: `250 mcg`, `1,5 mg`. */
  static format(mcg: number): string {
    if (mcg >= 1000) return `${formatNumber(mcg / 1000)} mg`;
    return `${formatNumber(mcg)} mcg`;
  }
}
