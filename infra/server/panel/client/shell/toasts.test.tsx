import { describe, expect, it } from 'bun:test';
import { changed, inSight } from './toasts.tsx';

describe('the notices (040/FR-027)', () => {
  it('never loses an action that waits, however many results come after it', () => {
    const list = ['soon', 'busy', 'good', 'bad', 'calm', 'good', 'good'].map((state, id) => (
      { id, state: state as 'soon' | 'busy' | 'good' | 'bad' | 'calm' }));
    expect(inSight(list).map(({ id }) => id)).toEqual([0, 1, 3, 4, 5, 6]);
  });

  it('keeps four results when actions end together, and the last one to end is there', () => {
    const list = [0, 1, 2, 3, 4, 5].map((id) => ({ id, state: 'busy' as 'busy' | 'good' | 'bad' }));
    const ended = [1, 2, 3, 4, 5, 0].reduce((former, id) => (
      inSight(changed(former, id, { state: id === 0 ? 'bad' : 'good' }))), list);
    expect(ended.map(({ id }) => id)).toEqual([3, 4, 5, 0]);
  });
});
