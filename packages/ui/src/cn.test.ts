import { describe, expect, it } from 'bun:test';
import { cn } from './cn';

describe('cn', () => {
  it('drops falsy values and lets the later Tailwind class win', () => {
    expect(cn('px-2', false, 'px-4', undefined, 'text-sm')).toBe('px-4 text-sm');
  });
});
