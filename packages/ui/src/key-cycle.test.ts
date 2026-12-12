import { describe, expect, it } from 'bun:test';
import KeyCycle from './key-cycle';

describe('KeyCycle', () => {
  it('walks horizontally and wraps at both ends', () => {
    expect(KeyCycle.move(0, 3, 'ArrowRight', 'horizontal')).toBe(1);
    expect(KeyCycle.move(2, 3, 'ArrowRight', 'horizontal')).toBe(0);
    expect(KeyCycle.move(0, 3, 'ArrowLeft', 'horizontal')).toBe(2);
    expect(KeyCycle.move(1, 3, 'Home', 'horizontal')).toBe(0);
    expect(KeyCycle.move(0, 3, 'End', 'horizontal')).toBe(2);
  });

  it('walks vertically and ignores the other axis', () => {
    expect(KeyCycle.move(0, 2, 'ArrowDown', 'vertical')).toBe(1);
    expect(KeyCycle.move(1, 2, 'ArrowUp', 'vertical')).toBe(0);
    expect(KeyCycle.move(0, 2, 'ArrowRight', 'vertical')).toBeNull();
    expect(KeyCycle.move(0, 2, 'ArrowDown', 'horizontal')).toBeNull();
  });

  it('does nothing for an empty list or an unknown key', () => {
    expect(KeyCycle.move(0, 0, 'ArrowRight', 'horizontal')).toBeNull();
    expect(KeyCycle.move(0, 2, 'Enter', 'horizontal')).toBeNull();
  });
});
