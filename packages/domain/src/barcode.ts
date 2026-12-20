/**
 * The code printed on a package (021/FR-001): EAN-13, EAN-8, or UPC-A with a right check digit.
 * UPC-A is kept in its EAN-13 form, so one product has one code.
 */
export default class Barcode {
  readonly code: string;

  private constructor(code: string) {
    this.code = code;
  }

  /** Null when the text is not a whole code of one of the three kinds. */
  static parse(text: string): Barcode | null {
    const digits = text.replace(/[\s-]/gu, '');
    if (!/^(?:\d{8}|\d{12,13})$/u.test(digits)) {
      return null;
    }
    // Weights run 3, 1, 3… from the digit beside the check digit, whatever the length.
    const sum = [...digits].reverse().reduce((total, digit, index) => (
      total + Number(digit) * (index % 2 === 0 ? 1 : 3)
    ), 0);
    return sum % 10 === 0 ? new Barcode(digits.length === 12 ? `0${digits}` : digits) : null;
  }
}
