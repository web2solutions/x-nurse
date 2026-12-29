import { pausable, problemOf, type NginxSettings } from './nginx-settings.ts';

export type NginxChangeRequest = { expected: NginxSettings; next: NginxSettings };
type Read = { ok: true; value: NginxChangeRequest } | { ok: false; message: string };

/** 040/T-022: the effective base must still match inside the protected apply lock. */
export default class NginxChange {
  static read(input: unknown): Read {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, message: 'Os valores e sua versão de origem não chegaram.' };
    }
    const object = input as Record<string, unknown>;
    if (Object.keys(object).length !== 2 || !Object.hasOwn(object, 'expected')
      || !Object.hasOwn(object, 'next')) {
      return { ok: false, message: 'Reabra os ajustes para enviar a versão de origem.' };
    }
    const problem = problemOf(object.expected) ?? problemOf(object.next);
    if (problem) return { ok: false, message: problem };
    // Both objects were checked field by field by the shared settings boundary above.
    const value = object as NginxChangeRequest;
    return { ok: true, value: { expected: { ...value.expected }, next: { ...value.next } } };
  }

  static conflict(change: NginxChangeRequest, current: NginxSettings): string | null {
    const maintenance = Object.fromEntries(pausable.map((name) => [`${name}.maintenance`, false]));
    const expected = { ...maintenance, ...change.expected };
    const actual = { ...maintenance, ...current };
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    return [...keys].some((key) => expected[key] !== actual[key])
      ? 'Os ajustes mudaram desde que este rascunho foi aberto. Recarregue e confira as diferenças antes de aplicar.'
      : null;
  }
}
