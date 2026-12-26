import { CopyBook } from '@x-nurse/i18n';
import { FormatLocale } from './format';

/** Fixed copy of the customer area in the active language (032/FR-003, FR-007). */
export function say(source: string): string {
  return CopyBook.say(FormatLocale.current(), source);
}

/** Reads a copy table at render time so the shell language switch updates the labels. */
export function spoken<T extends Record<string, string>>(source: T): T {
  const table = {} as T;
  (Object.keys(source) as (keyof T)[]).forEach((key) => {
    Object.defineProperty(table, key, {
      enumerable: true,
      get: () => say(source[key]),
    });
  });
  return table;
}
