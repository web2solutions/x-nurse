import { describe, expect, it } from 'bun:test';
import { inSight } from './toasts.tsx';

describe('the notices (040/FR-027)', () => {
  it('never loses an action that waits, however many results come after it', () => {
    const list = ['soon', 'busy', 'good', 'bad', 'calm', 'good', 'good'].map((state, id) => (
      { id, state: state as 'soon' | 'busy' | 'good' | 'bad' | 'calm' }));
    expect(inSight(list).map(({ id }) => id)).toEqual([0, 1, 3, 4, 5, 6]);
  });
});
