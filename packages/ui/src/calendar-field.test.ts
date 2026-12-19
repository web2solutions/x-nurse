import { describe, expect, test } from 'bun:test';
import { dayAsMask, dayFromTyped } from './calendar-mask';

describe('the day mask', () => {
  test('a typed day and an ISO day become the same stored day', () => {
    expect(dayFromTyped('19/12/2026')).toBe('2026-12-19');
    expect(dayFromTyped('2026-12-19')).toBe('2026-12-19');
    expect(dayFromTyped('19-12')).toBe('');
    expect(dayAsMask('2026-12-19')).toBe('19/12/2026');
  });
});
