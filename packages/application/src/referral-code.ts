/** The affiliate code that a link carries (001/FR-037, 002/FR-020). */
export default class ReferralCode {
  /** A code that could name an affiliate, or null; a bad code never blocks sign-up. */
  static from(ref: string | undefined): string | null {
    const code = (ref ?? '').trim().toLowerCase();
    return code.length >= 3 && code.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/u.test(code)
      ? code
      : null;
  }
}
