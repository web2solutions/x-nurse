/**
 * Password length rule of 002/FR-027: 12 to 128 characters, any Unicode character, no
 * composition rule, never truncated. Length counts code points, so an emoji counts once.
 */
export default class PasswordPolicy {
  static readonly min = 12;

  static readonly max = 128;

  readonly #min = PasswordPolicy.min;

  readonly #max = PasswordPolicy.max;

  accepts(password: string): boolean {
    const { length } = [...password];
    return length >= this.#min && length <= this.#max;
  }
}
