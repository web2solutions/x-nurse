/**
 * The kept form of a typed or read code, as the server keeps it (021/FR-001): digits only, UPC-A
 * as its EAN-13 form, and null when the check digit is wrong. It only gives an answer at once and
 * finds the food on the shelf; the server checks again when the food is saved.
 */
export function barcodeOf(text: string): string | null {
  const digits = text.replace(/[\s-]/gu, '');
  if (!/^(?:\d{8}|\d{12,13})$/u.test(digits)) {
    return null;
  }
  const code = digits.length === 12 ? `0${digits}` : digits;
  const sum = [...code].reverse()
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return sum % 10 === 0 ? code : null;
}

/** A code counts after two equal readings in a row, so one bad frame is not taken. */
export class SteadyCode {
  #last: string | null = null;

  accept(text: string | null): string | null {
    const code = text === null ? null : barcodeOf(text);
    if (code === null) {
      return null;
    }
    const steady = code === this.#last;
    this.#last = code;
    return steady ? code : null;
  }
}
