export type Fields = Record<string, unknown>;

/** Reads untrusted JSON. A missing or mistyped field is an error, never a default. */
export default class Shape {
  static object(value: unknown, name: string): Fields {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Unexpected answer: ${name} is not an object.`);
    }
    return Object.fromEntries(Object.entries(value));
  }

  static list(value: unknown, name: string): Fields[] {
    if (!Array.isArray(value)) throw new Error(`Unexpected answer: ${name} is not a list.`);
    return value.map((item) => Shape.object(item, name));
  }

  static text(value: unknown, name: string): string {
    if (typeof value !== 'string') throw new Error(`Unexpected answer: ${name} is not text.`);
    return value;
  }

  static number(value: unknown, name: string): number {
    if (typeof value !== 'number') throw new Error(`Unexpected answer: ${name} is not a number.`);
    return value;
  }
}
