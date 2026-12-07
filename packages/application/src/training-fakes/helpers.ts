import type { Clock, IdSource } from '../ports';

export const fixedClock: Clock = { now: () => new Date('2026-12-07T10:00:00Z') };

export function fixedIds(start = 1): IdSource {
  let next = start;
  return {
    next: () => {
      const id = `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`;
      next += 1;
      return id;
    },
  };
}

/** Deep copy that keeps Date instances as Date, unlike a JSON round trip. */
function copyValue<T>(value: T): T {
  if (value instanceof Date) {
    return new Date(value.getTime()) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => copyValue(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, copyValue(item)]),
    ) as T;
  }
  return value;
}

export const copy = <T>(value: T): T => copyValue(value);
