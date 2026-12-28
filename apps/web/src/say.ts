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

function looksCopy(source: string): boolean {
  const text = source.trim();
  if (text.length < 2) return false;
  if (text.startsWith('/') || text.startsWith('http') || text.startsWith('var(') || text.startsWith('url(')) {
    return false;
  }
  if (/^[a-z0-9_.:-]+$/.test(text)) return false;
  if (/^[a-z][a-zA-Z0-9]*$/.test(text) && /[A-Z]/.test(text)) return false;
  if (/^(rotate|scale|translate|matrix)\(/.test(text)) return false;
  if (text.includes('/') && !text.includes(' ') && !/[À-ú]/.test(text)) return false;
  if (/\b(flex|grid|lg:|sm:|bg-|text-|border-|rounded-|px-|py-)\b/.test(text) || text.includes('lg:') || text.includes('bg-')) {
    return false;
  }
  if (text.startsWith('[') || text.startsWith('input,') || text.includes('data-testid') || text.includes('script[')) {
    return false;
  }
  return /[A-Za-zÀ-ú]/.test(text);
}

/** Same as `spoken`, for nested copy tables, lists, and source strings (032/FR-003). */
export function spokenTree<T>(value: T): T {
  if (typeof value === 'string') {
    return (looksCopy(value) ? say(value) : value) as T;
  }
  if (value instanceof RegExp || typeof value === 'function') {
    return value;
  }
  if (Array.isArray(value)) {
    const list = value as unknown[];
    const out: unknown[] = [];
    list.forEach((_, index) => {
      Object.defineProperty(out, index, {
        enumerable: true,
        configurable: true,
        get: () => spokenTree(list[index]),
      });
    });
    out.length = list.length;
    return out as T;
  }
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    Object.keys(source).forEach((key) => {
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => spokenTree(source[key]),
      });
    });
    return out as T;
  }
  return value;
}
